/**
 * Divulgação — SOMENTE servidor. A escrita usa a service role (ignora RLS): toda rota confere o papel ANTES (autorizar).
 * Regra de log: nunca títulos, links, textos sugeridos, nomes de arquivo nem URL assinada. Só contexto, id e código.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { erro } from "@/lib/contratos/rota";
import {
  DIVULGACAO_BUCKET,
  EXTENSOES,
  FINALIDADE_PASTA,
  checarArquivo,
  conteudoConfere,
  extensao,
  type Finalidade,
} from "@/lib/divulgacao/regras";

export type PapelDivulgacao = "admin" | "marketing" | "vendedor" | "analista";
export interface CtxDivulgacao {
  userId: string;
  papel: PapelDivulgacao;
  gestor: boolean;
}

/** Erro de regra cuja mensagem pode ir para o usuário. */
export class ErroDivulgacao extends Error {
  constructor(
    mensagem: string,
    public status = 400,
  ) {
    super(mensagem);
  }
}
export const naoEncontrado = () => erro(404, "Não encontrado.");

export function logDivulgacao(contexto: string, id: string | undefined, e: unknown) {
  // só o código/classe do erro: a mensagem do Postgres pode repetir a linha (títulos, links, textos)
  const codigo = (e as { code?: string; statusCode?: string; name?: string } | null) ?? {};
  console.error(`divulgacao: ${contexto}${id ? ` id=${id}` : ""} — ${codigo.code ?? codigo.statusCode ?? codigo.name ?? "erro"}`);
}

/**
 * Sessão e papel. `gestor`: só admin e marketing (vendedor e analista: 403). `leitor`: os quatro papéis.
 * `vendedor`: só vendedor. Financeiro: sempre 403.
 */
export async function autorizar(quem: "gestor" | "leitor" | "vendedor"): Promise<{ ok: true; ctx: CtxDivulgacao } | { ok: false; res: Response }> {
  const negar = (status: 401 | 403) => ({ ok: false as const, res: erro(status, status === 401 ? "Não autenticado." : "Acesso negado.") });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return negar(401);
  const { data: p } = await supabase.from("profiles").select("role, active").eq("id", user.id).single();
  if (!p || !p.active) return negar(401);
  const papel = p.role as string;
  if (papel !== "admin" && papel !== "marketing" && papel !== "vendedor" && papel !== "analista") return negar(403);
  const gestor = papel === "admin" || papel === "marketing";
  if ((quem === "gestor" && !gestor) || (quem === "vendedor" && papel !== "vendedor")) return negar(403);
  return { ok: true, ctx: { userId: user.id, papel, gestor } };
}

/** Executa a operação e traduz erros: regra → mensagem; interno → genérico (sem detalhe no log). */
export async function executar(contexto: string, id: string | undefined, fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErroDivulgacao) return erro(e.status, e.message);
    logDivulgacao(contexto, id, e);
    return erro(500, "Não foi possível concluir a operação. Tente de novo.");
  }
}

export function revalidar() {
  for (const area of ["admin", "marketing", "vendedor", "analista"]) {
    revalidatePath(`/${area}/divulgacao`, "layout");
    revalidatePath(`/${area}/dashboard`);
  }
}

export const db = () => createAdminClient();
export const bucket = () => createAdminClient().storage.from(DIVULGACAO_BUCKET);

/** Lança o erro do supabase-js (para cair no `executar`). */
export function ok<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data;
}

// ── Upload ──

const CAMINHO = /^(materiais|thumbs|capas)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.([a-z0-9]{2,4})$/;

/** O caminho é montado aqui: o nome enviado pelo navegador só decide a extensão. */
export async function criarUpload(finalidade: Finalidade, nome: string, tamanho: number) {
  const regra = checarArquivo({ nome, tamanho }, finalidade);
  if ("erro" in regra) throw new ErroDivulgacao(regra.erro);
  const path = `${FINALIDADE_PASTA[finalidade]}/${randomUUID()}.${extensao(nome)}`;
  const data = ok(await bucket().createSignedUploadUrl(path));
  return { path, token: data!.token, mime: regra.mime };
}

/**
 * Lê só o começo do objeto. Encerra com abort(): o `signal` também tira o fetch da deduplicação do Next, que duplica
 * o stream e faria um `await reader.cancel()` ficar pendurado.
 */
async function primeirosBytes(url: string, n: number) {
  const controle = new AbortController();
  try {
    const res = await fetch(url, { headers: { Range: `bytes=0-${n - 1}` }, cache: "no-store", signal: controle.signal });
    if (!res.ok || !res.body) throw new Error("leitura");
    const leitor = res.body.getReader();
    const partes: number[] = [];
    while (partes.length < n) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(...Array.from(value.slice(0, n - partes.length)));
    }
    return Uint8Array.from(partes);
  } finally {
    controle.abort();
  }
}

export async function caminhoEmUso(path: string) {
  const [a, b, c] = await Promise.all([
    db().from("divulgacao_materiais").select("id", { count: "exact", head: true }).eq("arquivo_path", path),
    db().from("divulgacao_materiais").select("id", { count: "exact", head: true }).eq("thumb_path", path),
    db().from("divulgacao_campanhas").select("id", { count: "exact", head: true }).eq("capa_path", path),
  ]);
  for (const r of [a, b, c]) if (r.error) throw r.error;
  return (a.count ?? 0) + (b.count ?? 0) + (c.count ?? 0) > 0;
}

/** Apaga só o que nenhuma linha referencia (campanhas duplicadas compartilham os mesmos objetos). Melhor esforço. */
export async function removerSeOrfaos(paths: (string | null | undefined)[]) {
  try {
    const orfaos: string[] = [];
    for (const p of Array.from(new Set(paths.filter((x): x is string => !!x)))) {
      if (!(await caminhoEmUso(p))) orfaos.push(p);
    }
    if (orfaos.length) await bucket().remove(orfaos);
  } catch (e) {
    logDivulgacao("limpeza do storage", undefined, e);
  }
}

/**
 * Depois do envio: o objeto existe, é novo, respeita o limite e o CONTEÚDO bate com a extensão.
 * Reprovado é apagado na hora.
 */
export async function conferirUpload(path: string, finalidade: Finalidade) {
  const m = CAMINHO.exec(path);
  if (!m || m[1] !== FINALIDADE_PASTA[finalidade] || !EXTENSOES[m[2]]) throw new ErroDivulgacao("Arquivo inválido.");
  if (await caminhoEmUso(path)) throw new ErroDivulgacao("Arquivo inválido.");

  const info = await bucket().info(path);
  if (info.error || !info.data) throw new ErroDivulgacao("O arquivo não chegou ao servidor. Envie de novo.");
  const tamanho = Number(info.data.size ?? 0);

  const recusar = async (mensagem: string) => {
    await bucket().remove([path]);
    return new ErroDivulgacao(mensagem);
  };
  const regra = checarArquivo({ nome: path, tamanho }, finalidade);
  if ("erro" in regra) throw await recusar(regra.erro);

  const assinada = ok(await bucket().createSignedUrl(path, 60));
  const bytes = await primeirosBytes(assinada!.signedUrl, 32);
  if (info.data.contentType !== regra.mime || !conteudoConfere(regra.mime, bytes)) {
    throw await recusar("O conteúdo do arquivo não corresponde à extensão. Envio recusado.");
  }
  return { mime: regra.mime, tipo: regra.tipo, tamanho };
}
