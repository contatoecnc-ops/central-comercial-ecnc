import { lerCorpoJson, resposta } from "@/lib/contratos/rota";
import { PedirUpload } from "@/lib/divulgacao/esquemas";
import { autorizar, criarUpload, executar } from "@/lib/divulgacao/servidor";

export const dynamic = "force-dynamic";

/**
 * Autoriza UM envio (material, miniatura ou capa): o servidor monta o caminho e devolve o token assinado.
 * O arquivo vai direto do navegador ao Storage (a Vercel limita o corpo das rotas); o conteúdo é conferido
 * quando o material ou a capa é gravado.
 */
export async function POST(req: Request) {
  const auth = await autorizar("gestor");
  if (!auth.ok) return auth.res;
  const corpo = await lerCorpoJson(req, PedirUpload);
  if (!corpo.ok) return corpo.res;
  return executar("autorizar upload", undefined, async () => {
    const { finalidade, nome, tamanho } = corpo.dados;
    return resposta(await criarUpload(finalidade, nome, tamanho), 201);
  });
}
