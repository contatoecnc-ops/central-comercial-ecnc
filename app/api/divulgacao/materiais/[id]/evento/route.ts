import { erro, lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { RegistrarEvento, UUID_RE } from "@/lib/divulgacao/esquemas";
import { EVENTOS_POR_HORA, materialVisivel } from "@/lib/divulgacao/regras";
import { hojeBrasilia } from "@/lib/divulgacao/queries";
import { autorizar, db, executar, naoEncontrado, ok } from "@/lib/divulgacao/servidor";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Só vendedor: registra o uso de um material que ele enxerga. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const auth = await autorizar("vendedor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  const corpo = await lerCorpoJson(req, RegistrarEvento, 1024);
  if (!corpo.ok) return corpo.res;

  return executar("registrar evento", params.id, async () => {
    const supabase = createClient();
    const { data: m } = await supabase.from("divulgacao_materiais").select("status, campanha_id").eq("id", params.id).maybeSingle();
    if (!m) return naoEncontrado();
    const { data: c } = m.campanha_id
      ? await supabase.from("divulgacao_campanhas").select("status, inicio, fim").eq("id", m.campanha_id).maybeSingle()
      : { data: null };
    if (!materialVisivel(m, c, hojeBrasilia())) return naoEncontrado();

    const registrado = ok(
      await db().rpc("divulgacao_registrar_evento", {
        p_material: params.id,
        p_user: auth.ctx.userId,
        p_acao: corpo.dados.acao,
        p_limite: EVENTOS_POR_HORA,
      }),
    );
    return registrado ? resposta({ ok: true }, 201) : erro(429, "Limite de registros por hora atingido.");
  });
}
