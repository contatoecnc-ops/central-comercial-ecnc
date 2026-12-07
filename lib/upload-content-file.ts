"use client";

import { Upload } from "tus-js-client";
import { createClient } from "@/lib/supabase/client";
import { CONTENT_BUCKET, TUS_THRESHOLD } from "@/lib/marketing-config";

const base = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

async function token() {
  const {
    data: { session },
  } = await createClient().auth.getSession();
  return session?.access_token ?? null;
}

/** Destino no Storage. Com `assinatura` (token de createSignedUploadUrl) o envio é autorizado pelo servidor, sem RLS. */
export type Destino = { bucket: string; path: string; mime: string; assinatura?: string };

/**
 * Envia direto do navegador ao Storage.
 * Até 6 MB: envio simples (XHR, com progresso). Acima: upload resumável (TUS) em blocos de 6 MB,
 * com novas tentativas se a conexão cair. Nada passa por server action nem rota da Vercel.
 */
export async function enviarAoStorage(destino: Destino, file: Blob, onProgress: (pct: number) => void): Promise<{ error?: string }> {
  if (!destino.assinatura && !(await token())) return { error: "Sessão expirada. Entre novamente." };
  return file.size <= TUS_THRESHOLD ? simpleUpload(destino, file, onProgress) : resumableUpload(destino, file, onProgress);
}

/** Bucket privado "marketing" (central de conteúdo), com a sessão do usuário. */
export async function uploadContentFile(
  path: string,
  file: File,
  mime: string,
  onProgress: (pct: number) => void
): Promise<{ error?: string }> {
  return enviarAoStorage({ bucket: CONTENT_BUCKET, path, mime }, file, onProgress);
}

async function simpleUpload({ bucket, path, mime, assinatura }: Destino, file: Blob, onProgress: (pct: number) => void) {
  const jwt = assinatura ? null : await token();
  return new Promise<{ error?: string }>((resolve) => {
    const xhr = new XMLHttpRequest();
    if (assinatura) {
      xhr.open("PUT", `${base()}/storage/v1/object/upload/sign/${bucket}/${path}?token=${encodeURIComponent(assinatura)}`);
    } else {
      xhr.open("POST", `${base()}/storage/v1/object/${bucket}/${path}`);
      xhr.setRequestHeader("Authorization", `Bearer ${jwt}`);
    }
    xhr.setRequestHeader("apikey", anon());
    xhr.setRequestHeader("Content-Type", mime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve({});
      } else {
        resolve({ error: "Falha ao enviar o arquivo." });
      }
    };
    xhr.onerror = () => resolve({ error: "Falha de conexão ao enviar o arquivo." });
    xhr.send(file);
  });
}

async function resumableUpload({ bucket, path, mime, assinatura }: Destino, file: Blob, onProgress: (pct: number) => void) {
  return new Promise<{ error?: string }>((resolve) => {
    const upload = new Upload(file, {
      endpoint: `${base()}/storage/v1/upload/resumable${assinatura ? "/sign" : ""}`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: TUS_THRESHOLD,
      removeFingerprintOnSuccess: true,
      // cada autorização assinada vale para um caminho novo: não há envio anterior para retomar
      storeFingerprintForResuming: !assinatura,
      uploadDataDuringCreation: true,
      headers: { apikey: anon(), "x-upsert": "false", ...(assinatura ? { "x-signature": assinatura } : {}) },
      metadata: {
        bucketName: bucket,
        objectName: path,
        contentType: mime,
        cacheControl: "3600",
      },
      // o token é relido a cada requisição: uma retomada longa não usa JWT vencido
      onBeforeRequest: async (req) => {
        if (assinatura) return;
        const jwt = await token();
        if (jwt) req.setHeader("Authorization", `Bearer ${jwt}`);
      },
      onProgress: (sent, total) => onProgress(Math.round((sent / total) * 100)),
      onError: () => resolve({ error: "Falha ao enviar o arquivo. Tente novamente." }),
      onSuccess: () => {
        onProgress(100);
        resolve({});
      },
    });
    upload.start();
  });
}

export async function removeContentObjects(paths: string[]) {
  if (paths.length === 0) return;
  try {
    await createClient().storage.from(CONTENT_BUCKET).remove(paths);
  } catch {
    // melhor esforço
  }
}
