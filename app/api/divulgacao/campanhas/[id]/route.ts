import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { EditarCampanha, UUID_RE } from "@/lib/divulgacao/esquemas";
import { editarCampanha, excluirCampanha } from "@/lib/divulgacao/operacoes";
import { obterCampanha } from "@/lib/divulgacao/queries";
import { autorizar, executar, naoEncontrado, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export async function GET(_req: Request, { params }: Ctx) {
  const auth = await autorizar("leitor");
  if (!auth.ok) return auth.res;
  return executar("ler campanha", undefined, async () => {
    const dados = await obterCampanha(params.id, { comoLeitor: !auth.ctx.gestor });
    return dados ? resposta(dados) : naoEncontrado();
  });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  const corpo = await lerCorpoJson(req, EditarCampanha);
  if (!corpo.ok) return corpo.res;
  return executar("editar campanha", params.id, async () => {
    await editarCampanha(params.id, corpo.dados);
    revalidar();
    return resposta({ ok: true });
  });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  return executar("excluir campanha", params.id, async () => {
    await excluirCampanha(params.id);
    revalidar();
    return resposta({ ok: true });
  });
}
