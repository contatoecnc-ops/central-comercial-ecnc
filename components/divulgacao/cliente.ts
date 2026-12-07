"use client";

/** Chamadas do navegador às rotas da Divulgação, envio assinado e miniaturas. */
import { enviarAoStorage } from "@/lib/upload-content-file";
import { DIVULGACAO_BUCKET, checarArquivo, type Finalidade } from "@/lib/divulgacao/regras";

export async function api<T = { ok: true; id?: string }>(
  caminho: string,
  method: "POST" | "PATCH" | "DELETE",
  corpo?: unknown,
): Promise<{ dados: T; error?: undefined } | { dados?: undefined; error: string }> {
  try {
    const res = await fetch(`/api/divulgacao/${caminho}`, {
      method,
      headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { error: (json as { erro?: string }).erro ?? "Não foi possível concluir." };
    return { dados: json as T };
  } catch {
    return { error: "Falha de conexão." };
  }
}

/** Pede a autorização ao servidor e envia o arquivo (TUS acima de 6 MB). Devolve o caminho criado pelo servidor. */
export async function enviarArquivo(
  arquivo: Blob,
  nome: string,
  finalidade: Finalidade,
  onProgress: (pct: number) => void = () => {},
): Promise<{ path: string; error?: undefined } | { path?: undefined; error: string }> {
  const regra = checarArquivo({ nome, tamanho: arquivo.size }, finalidade);
  if ("erro" in regra) return { error: regra.erro };
  const auth = await api<{ path: string; token: string; mime: string }>("uploads", "POST", { finalidade, nome, tamanho: arquivo.size });
  if (auth.error !== undefined) return { error: auth.error };
  const { path, token, mime } = auth.dados;
  const envio = await enviarAoStorage({ bucket: DIVULGACAO_BUCKET, path, mime, assinatura: token }, arquivo, onProgress);
  return envio.error ? { error: envio.error } : { path };
}

/** Reduz a imagem no navegador (lado maior até `lado` px). null se não der: a tela usa o ícone do tipo. */
export async function reduzirImagem(arquivo: Blob, lado: number): Promise<{ blob: Blob; nome: string } | null> {
  try {
    const img = await createImageBitmap(arquivo);
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * escala));
    canvas.height = Math.max(1, Math.round(img.height * escala));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82));
    if (!blob) return null;
    // navegador sem WEBP devolve PNG
    return { blob, nome: blob.type === "image/webp" ? "mini.webp" : "mini.png" };
  } catch {
    return null;
  }
}
