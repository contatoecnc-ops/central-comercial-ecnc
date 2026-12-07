import { NextResponse } from "next/server";
import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { Capa, UUID_RE } from "@/lib/divulgacao/esquemas";
import { definirCapa } from "@/lib/divulgacao/operacoes";
import { campanhaVisivel, URL_PREVIA_SEGUNDOS } from "@/lib/divulgacao/regras";
import { hojeBrasilia } from "@/lib/divulgacao/queries";
import { autorizar, bucket, executar, naoEncontrado, revalidar } from "@/lib/divulgacao/servidor";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

/** Imagem da capa (URL assinada de 1 h), só depois de conferir que o usuário vê a campanha. */
export async function GET(_req: Request, { params }: Ctx) {
  const auth = await autorizar("leitor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  return executar("capa", params.id, async () => {
    const { data: c } = await createClient()
      .from("divulgacao_campanhas")
      .select("status, inicio, fim, capa_path")
      .eq("id", params.id)
      .maybeSingle();
    if (!c?.capa_path || (!auth.ctx.gestor && !campanhaVisivel(c, hojeBrasilia()))) return naoEncontrado();
    const { data } = await bucket().createSignedUrl(c.capa_path, URL_PREVIA_SEGUNDOS);
    if (!data?.signedUrl) return naoEncontrado();
    return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  });
}

/** Troca (ou remove, com null) a capa já enviada por /api/divulgacao/uploads. */
export async function POST(req: Request, { params }: Ctx) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  const corpo = await lerCorpoJson(req, Capa);
  if (!corpo.ok) return corpo.res;
  return executar("trocar capa", params.id, async () => {
    await definirCapa(params.id, corpo.dados.capa_path);
    revalidar();
    return resposta({ ok: true });
  });
}
