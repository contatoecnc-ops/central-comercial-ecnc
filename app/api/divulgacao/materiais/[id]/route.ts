import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { EditarMaterial, UUID_RE } from "@/lib/divulgacao/esquemas";
import { editarMaterial, excluirMaterial } from "@/lib/divulgacao/operacoes";
import { autorizar, executar, naoEncontrado, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

/** Editar, publicar ou despublicar (status). */
export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  const corpo = await lerCorpoJson(req, EditarMaterial);
  if (!corpo.ok) return corpo.res;
  return executar("editar material", params.id, async () => {
    await editarMaterial(params.id, corpo.dados);
    revalidar();
    return resposta({ ok: true });
  });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  return executar("excluir material", params.id, async () => {
    await excluirMaterial(params.id);
    revalidar();
    return resposta({ ok: true });
  });
}
