import { resposta } from "@/lib/contratos/rota";
import { UUID_RE } from "@/lib/divulgacao/esquemas";
import { duplicarCampanha } from "@/lib/divulgacao/operacoes";
import { autorizar, executar, naoEncontrado, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  return executar("duplicar campanha", params.id, async () => {
    const id = await duplicarCampanha(params.id, auth.ctx.userId);
    revalidar();
    return resposta({ ok: true, id }, 201);
  });
}
