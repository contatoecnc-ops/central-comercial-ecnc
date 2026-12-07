import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { StatusDaCampanha, UUID_RE } from "@/lib/divulgacao/esquemas";
import { mudarStatusCampanha } from "@/lib/divulgacao/operacoes";
import { autorizar, executar, naoEncontrado, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

/** Publicar (com ou sem os materiais em rascunho), voltar a rascunho ou arquivar. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  if (!UUID_RE.test(params.id)) return naoEncontrado();
  const corpo = await lerCorpoJson(req, StatusDaCampanha);
  if (!corpo.ok) return corpo.res;
  return executar("status da campanha", params.id, async () => {
    await mudarStatusCampanha(params.id, corpo.dados.status, corpo.dados.publicar_materiais === true);
    revalidar();
    return resposta({ ok: true });
  });
}
