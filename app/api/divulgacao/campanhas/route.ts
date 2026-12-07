import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { CriarCampanha } from "@/lib/divulgacao/esquemas";
import { criarCampanha } from "@/lib/divulgacao/operacoes";
import { listarCampanhas } from "@/lib/divulgacao/queries";
import { autorizar, executar, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

/** Gestores: todas. Vendedor e analista: só as publicadas, com a contagem de materiais publicados. */
export async function GET() {
  const auth = await autorizar("leitor");
  if (!auth.ok) return auth.res;
  return executar("listar campanhas", undefined, async () => {
    const campanhas = await listarCampanhas({ comoLeitor: !auth.ctx.gestor });
    return resposta({ campanhas: campanhas.map((c) => ({ ...c, busca: undefined })) });
  });
}

export async function POST(req: Request) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  const corpo = await lerCorpoJson(req, CriarCampanha);
  if (!corpo.ok) return corpo.res;
  return executar("criar campanha", undefined, async () => {
    const id = await criarCampanha(corpo.dados, auth.ctx.userId);
    revalidar();
    return resposta({ ok: true, id }, 201);
  });
}
