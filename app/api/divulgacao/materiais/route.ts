import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { CriarMaterial } from "@/lib/divulgacao/esquemas";
import { criarMaterial } from "@/lib/divulgacao/operacoes";
import { listarInstitucionais } from "@/lib/divulgacao/queries";
import { autorizar, executar, revalidar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

/** Materiais permanentes/institucionais (sem campanha). */
export async function GET() {
  const auth = await autorizar("leitor");
  if (!auth.ok) return auth.res;
  return executar("listar institucionais", undefined, async () =>
    resposta({ materiais: await listarInstitucionais({ comoLeitor: !auth.ctx.gestor }) }),
  );
}

export async function POST(req: Request) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  const corpo = await lerCorpoJson(req, CriarMaterial);
  if (!corpo.ok) return corpo.res;
  return executar("criar material", undefined, async () => {
    const id = await criarMaterial(corpo.dados, auth.ctx.userId);
    revalidar();
    return resposta({ ok: true, id }, 201);
  });
}
