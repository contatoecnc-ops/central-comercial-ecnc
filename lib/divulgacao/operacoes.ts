/** Escritas da Divulgação (service role). Chamadas só pelas rotas, depois de autorizar("gestor"). */
import type { z } from "zod";
import { linkHttps, nomeSeguro, tipoDeLink, type StatusCampanha } from "@/lib/divulgacao/regras";
import type { CriarCampanha, CriarMaterial, EditarCampanha, EditarMaterial } from "@/lib/divulgacao/esquemas";
import { ErroDivulgacao, conferirUpload, db, ok, removerSeOrfaos } from "@/lib/divulgacao/servidor";

type Linha = Record<string, unknown>;

async function campanha(id: string) {
  const c = ok(await db().from("divulgacao_campanhas").select("*").eq("id", id).maybeSingle()) as Linha | null;
  if (!c) throw new ErroDivulgacao("Não encontrado.", 404);
  return c;
}

async function material(id: string) {
  const m = ok(await db().from("divulgacao_materiais").select("*").eq("id", id).maybeSingle()) as Linha | null;
  if (!m) throw new ErroDivulgacao("Não encontrado.", 404);
  return m;
}

function conferirDatas(inicio: unknown, fim: unknown) {
  if (inicio && fim && (fim as string) < (inicio as string)) throw new ErroDivulgacao("O fim não pode ser antes do início.");
}

// ── Campanhas ──

export async function criarCampanha(dados: z.infer<typeof CriarCampanha>, userId: string) {
  conferirDatas(dados.inicio, dados.fim);
  const c = ok(await db().from("divulgacao_campanhas").insert({ ...dados, created_by: userId }).select("id").single());
  return (c as { id: string }).id;
}

export async function editarCampanha(id: string, dados: z.infer<typeof EditarCampanha>) {
  const atual = await campanha(id);
  const novo = { ...atual, ...dados };
  conferirDatas(novo.inicio, novo.fim);
  if (Object.keys(dados).length) ok(await db().from("divulgacao_campanhas").update(dados).eq("id", id));
}

export async function mudarStatusCampanha(id: string, status: StatusCampanha, publicarMateriais: boolean) {
  const atual = await campanha(id);
  const agora = new Date().toISOString();
  ok(
    await db()
      .from("divulgacao_campanhas")
      .update({ status, ...(status === "publicada" && atual.status !== "publicada" ? { publicada_em: agora } : {}) })
      .eq("id", id),
  );
  if (status === "publicada" && publicarMateriais) {
    ok(await db().from("divulgacao_materiais").update({ status: "publicado", publicado_em: agora }).eq("campanha_id", id).eq("status", "rascunho"));
  }
}

export async function definirCapa(id: string, capaPath: string | null) {
  const atual = await campanha(id);
  if (capaPath) await conferirUpload(capaPath, "capa");
  ok(await db().from("divulgacao_campanhas").update({ capa_path: capaPath }).eq("id", id));
  await removerSeOrfaos([atual.capa_path as string | null]);
}

export async function excluirCampanha(id: string) {
  const c = await campanha(id);
  const ms = ok(await db().from("divulgacao_materiais").select("arquivo_path, thumb_path").eq("campanha_id", id)) as Linha[];
  ok(await db().from("divulgacao_campanhas").delete().eq("id", id)); // materiais e eventos saem em cascata
  await removerSeOrfaos([c.capa_path as string | null, ...ms.flatMap((m) => [m.arquivo_path as string | null, m.thumb_path as string | null])]);
}

/** Cópia em rascunho, sem datas, apontando para os mesmos objetos do Storage (a exclusão só apaga o que ficou órfão). */
export async function duplicarCampanha(id: string, userId: string) {
  const c = await campanha(id);
  const ms = ok(await db().from("divulgacao_materiais").select("*").eq("campanha_id", id).order("ordem").order("created_at")) as Linha[];
  const sufixo = " (cópia)";
  const nova = ok(
    await db()
      .from("divulgacao_campanhas")
      .insert({
        titulo: `${String(c.titulo).slice(0, 160 - sufixo.length)}${sufixo}`,
        descricao: c.descricao,
        capa_path: c.capa_path,
        ordem: c.ordem,
        created_by: userId,
      })
      .select("id")
      .single(),
  ) as { id: string };
  if (ms.length) {
    const proprios = new Set(["id", "created_at", "updated_at", "publicado_em"]); // cada cópia ganha os seus
    const copias = ms.map((m) => ({
      ...Object.fromEntries(Object.entries(m).filter(([coluna]) => !proprios.has(coluna))),
      campanha_id: nova.id,
      status: "rascunho",
      created_by: userId,
    }));
    const { error } = await db().from("divulgacao_materiais").insert(copias);
    if (error) {
      await db().from("divulgacao_campanhas").delete().eq("id", nova.id);
      throw error;
    }
  }
  return nova.id;
}

// ── Materiais ──

function linkObrigatorio(valor: string | null | undefined) {
  const url = linkHttps(valor);
  if (!url) throw new ErroDivulgacao("Informe um link válido começando com https://");
  return url;
}

export async function criarMaterial(dados: z.infer<typeof CriarMaterial>, userId: string) {
  const { arquivo_path, arquivo_nome, thumb_path, tipo, url, ...campos } = dados;
  if (campos.campanha_id) await campanha(campos.campanha_id);

  let especifico: Linha;
  if (arquivo_path) {
    if (url) throw new ErroDivulgacao("Material com arquivo não tem link.");
    const f = await conferirUpload(arquivo_path, "material");
    let thumb: string | null = null;
    if (thumb_path && f.tipo === "imagem") {
      // miniatura recusada não impede o material: a tela usa o ícone do tipo
      thumb = await conferirUpload(thumb_path, "thumb").then(
        () => thumb_path,
        () => null,
      );
    }
    especifico = {
      tipo: f.tipo,
      arquivo_path,
      arquivo_nome: nomeSeguro(arquivo_nome ?? arquivo_path),
      mime: f.mime,
      tamanho_bytes: f.tamanho,
      thumb_path: thumb,
    };
  } else if (tipo && tipoDeLink(tipo)) {
    especifico = { tipo, url: linkObrigatorio(url) };
  } else if (tipo === "texto") {
    if (url) throw new ErroDivulgacao("Material de texto não tem link.");
    if (!campos.texto_sugerido) throw new ErroDivulgacao("Escreva o texto sugerido.");
    especifico = { tipo };
  } else {
    throw new ErroDivulgacao("Envie o arquivo, o link ou o texto do material.");
  }

  const ultimo = db().from("divulgacao_materiais").select("ordem").order("ordem", { ascending: false }).limit(1);
  const [max] = ok(await (campos.campanha_id ? ultimo.eq("campanha_id", campos.campanha_id) : ultimo.is("campanha_id", null))) as { ordem: number }[];

  const r = await db()
    .from("divulgacao_materiais")
    .insert({ ...campos, ...especifico, ordem: (max?.ordem ?? -1) + 1, created_by: userId })
    .select("id")
    .single();
  if (r.error) {
    await removerSeOrfaos([arquivo_path, thumb_path]);
    throw r.error;
  }
  return (r.data as { id: string }).id;
}

export async function editarMaterial(id: string, dados: z.infer<typeof EditarMaterial>) {
  const atual = await material(id);
  const patch: Linha = { ...dados };
  const tipo = (dados.tipo ?? atual.tipo) as Parameters<typeof tipoDeLink>[0];

  if (dados.tipo && dados.tipo !== atual.tipo) {
    const antigo = atual.tipo as typeof tipo;
    if (!(tipoDeLink(antigo) && tipoDeLink(dados.tipo))) throw new ErroDivulgacao("Só é possível trocar entre vídeo e link. Para o resto, crie outro material.");
  }
  if (tipoDeLink(tipo)) {
    if (dados.url !== undefined) patch.url = linkObrigatorio(dados.url);
  } else if (dados.url) {
    throw new ErroDivulgacao("Este tipo de material não tem link.");
  } else {
    delete patch.url;
  }
  if (tipo === "texto" && dados.texto_sugerido === null) throw new ErroDivulgacao("Escreva o texto sugerido.");
  if (dados.status === "publicado" && atual.status !== "publicado") patch.publicado_em = new Date().toISOString();

  if (Object.keys(patch).length) ok(await db().from("divulgacao_materiais").update(patch).eq("id", id));
}

export async function excluirMaterial(id: string) {
  const m = await material(id);
  ok(await db().from("divulgacao_materiais").delete().eq("id", id));
  await removerSeOrfaos([m.arquivo_path as string | null, m.thumb_path as string | null]);
}

/** `ids` na nova ordem; precisam ser exatamente materiais da mesma campanha (ou todos institucionais). */
export async function reordenarMateriais(campanhaId: string | null, ids: string[]) {
  const q = db().from("divulgacao_materiais").select("id").in("id", ids);
  const achados = ok(await (campanhaId ? q.eq("campanha_id", campanhaId) : q.is("campanha_id", null))) as unknown[];
  if (new Set(ids).size !== ids.length || achados.length !== ids.length) throw new ErroDivulgacao("A lista mudou. Recarregue a página.", 409);
  const resultados = await Promise.all(ids.map((id, ordem) => db().from("divulgacao_materiais").update({ ordem }).eq("id", id)));
  for (const r of resultados) ok(r);
}
