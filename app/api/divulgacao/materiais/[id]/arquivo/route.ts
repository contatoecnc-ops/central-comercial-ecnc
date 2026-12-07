import { NextResponse, type NextRequest } from "next/server";
import { UUID_RE } from "@/lib/divulgacao/esquemas";
import { materialVisivel, URL_DOWNLOAD_SEGUNDOS, URL_PREVIA_SEGUNDOS } from "@/lib/divulgacao/regras";
import { hojeBrasilia } from "@/lib/divulgacao/queries";
import { autorizar, bucket, executar, naoEncontrado } from "@/lib/divulgacao/servidor";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Confere a permissão e só então redireciona para a URL assinada (que nunca é guardada nem registrada).
 * Padrão: download (5 min). ?modo=previa (imagem ampliada) e ?modo=miniatura: 1 h.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await autorizar("leitor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();

  return executar("arquivo do material", params.id, async () => {
    const supabase = createClient(); // sessão do usuário: o RLS vale
    const { data: m } = await supabase
      .from("divulgacao_materiais")
      .select("tipo, status, campanha_id, arquivo_path, arquivo_nome, thumb_path")
      .eq("id", params.id)
      .maybeSingle();
    if (!m) return naoEncontrado();
    if (!auth.ctx.gestor) {
      const { data: c } = m.campanha_id
        ? await supabase.from("divulgacao_campanhas").select("status, inicio, fim").eq("id", m.campanha_id).maybeSingle()
        : { data: null };
      if (!materialVisivel(m, c, hojeBrasilia())) return naoEncontrado();
    }

    const modo = req.nextUrl.searchParams.get("modo");
    const path = modo === "miniatura" ? m.thumb_path : modo === "previa" && m.tipo !== "imagem" ? null : m.arquivo_path;
    if (!path) return naoEncontrado();
    const previa = modo === "previa" || modo === "miniatura";
    const { data } = await bucket().createSignedUrl(
      path,
      previa ? URL_PREVIA_SEGUNDOS : URL_DOWNLOAD_SEGUNDOS,
      previa ? undefined : { download: m.arquivo_nome || "material" },
    );
    if (!data?.signedUrl) return naoEncontrado();
    return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  });
}
