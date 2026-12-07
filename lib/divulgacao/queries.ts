/**
 * Leituras da Divulgação. Usam a sessão do usuário (o RLS da 014 vale) e, com `comoLeitor`, aplicam de novo no código
 * a regra do vendedor/analista (também usada em "Ver como vendedor", quando quem olha é do marketing).
 */
import { createClient } from "@/lib/supabase/server";
import { hojeBrasilia } from "@/lib/analise-credito/regras";
import {
  CANAL_ROTULO,
  campanhaVisivel,
  ehNovo,
  type CampanhaView,
  type MaterialView,
} from "@/lib/divulgacao/regras";
import { UUID_RE } from "@/lib/divulgacao/esquemas";

export { hojeBrasilia };

type Linha = Record<string, unknown>;

export const paraMaterial = (m: Linha): MaterialView => ({
  id: m.id as string,
  campanha_id: (m.campanha_id as string) ?? null,
  tipo: m.tipo as MaterialView["tipo"],
  titulo: m.titulo as string,
  descricao: (m.descricao as string) ?? null,
  url: (m.url as string) ?? null,
  arquivo_nome: (m.arquivo_nome as string) ?? null,
  tamanho_bytes: m.tamanho_bytes == null ? null : Number(m.tamanho_bytes),
  tem_thumb: !!m.thumb_path,
  canal: (m.canal as MaterialView["canal"]) ?? null,
  formato: (m.formato as string) ?? null,
  texto_sugerido: (m.texto_sugerido as string) ?? null,
  status: m.status as MaterialView["status"],
  ordem: Number(m.ordem ?? 0),
  publicado_em: (m.publicado_em as string) ?? null,
});

export const paraCampanha = (c: Linha): CampanhaView => ({
  id: c.id as string,
  titulo: c.titulo as string,
  descricao: (c.descricao as string) ?? null,
  tem_capa: !!c.capa_path,
  versao: String(c.updated_at ?? ""),
  inicio: (c.inicio as string) ?? null,
  fim: (c.fim as string) ?? null,
  status: c.status as CampanhaView["status"],
  destaque: !!c.destaque,
  ordem: Number(c.ordem ?? 0),
  publicada_em: (c.publicada_em as string) ?? null,
});

const PAGINA = 1000;

/** Todos os materiais (a API devolve no máximo 1000 linhas por consulta). `campanha`: id, null (institucional) ou todas. */
async function lerMateriais(campanha: string | null | undefined, soPublicados: boolean) {
  const supabase = createClient();
  const todos: MaterialView[] = [];
  for (let de = 0; ; de += PAGINA) {
    let q = supabase.from("divulgacao_materiais").select("*");
    if (campanha === null) q = q.is("campanha_id", null);
    else if (campanha) q = q.eq("campanha_id", campanha);
    if (soPublicados) q = q.eq("status", "publicado");
    const { data } = await q.order("ordem").order("created_at").order("id").range(de, de + PAGINA - 1);
    todos.push(...(data ?? []).map(paraMaterial));
    if (!data || data.length < PAGINA) return todos;
  }
}

export interface CampanhaComResumo extends CampanhaView {
  materiais: number;
  novidades: number;
  nova: boolean;
  /** texto de busca: título, canais, formatos e títulos dos materiais */
  busca: string;
}

export async function listarCampanhas(opts: { comoLeitor: boolean }): Promise<CampanhaComResumo[]> {
  const supabase = createClient();
  let q = supabase.from("divulgacao_campanhas").select("*");
  if (opts.comoLeitor) q = q.eq("status", "publicada");
  const [{ data }, materiais] = await Promise.all([
    q.order("destaque", { ascending: false }).order("ordem").order("created_at", { ascending: false }).limit(PAGINA),
    lerMateriais(undefined, opts.comoLeitor),
  ]);
  const hoje = hojeBrasilia();
  return (data ?? [])
    .map(paraCampanha)
    .filter((c) => !opts.comoLeitor || campanhaVisivel(c, hoje))
    .map((c) => {
      const meus = materiais.filter((m) => m.campanha_id === c.id);
      const novidades = meus.filter((m) => ehNovo(m.publicado_em)).length;
      return {
        ...c,
        materiais: meus.length,
        novidades,
        nova: ehNovo(c.publicada_em) || novidades > 0,
        busca: [c.titulo, ...meus.flatMap((m) => [m.titulo, m.canal ?? "", m.canal ? CANAL_ROTULO[m.canal] : "", m.formato ?? ""])].join(" ").toLowerCase(),
      };
    });
}

export async function obterCampanha(id: string, opts: { comoLeitor: boolean }) {
  if (!UUID_RE.test(id)) return null;
  const { data } = await createClient().from("divulgacao_campanhas").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const campanha = paraCampanha(data);
  if (opts.comoLeitor && !campanhaVisivel(campanha, hojeBrasilia())) return null;
  return { campanha, materiais: await lerMateriais(id, opts.comoLeitor) };
}

export async function listarInstitucionais(opts: { comoLeitor: boolean }) {
  return lerMateriais(null, opts.comoLeitor);
}
