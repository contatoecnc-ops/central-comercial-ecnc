import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { Reordenar } from "@/lib/divulgacao/esquemas";
import { reordenarMateriais } from "@/lib/divulgacao/operacoes";
import { autorizar, executar, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  const corpo = await lerCorpoJson(req, Reordenar);
  if (!corpo.ok) return corpo.res;
  return executar("reordenar materiais", undefined, async () => {
    await reordenarMateriais(corpo.dados.campanha_id, corpo.dados.ids);
    revalidar();
    return resposta({ ok: true });
  });
}
