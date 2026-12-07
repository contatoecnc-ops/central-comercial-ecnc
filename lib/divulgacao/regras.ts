/** Divulgação — constantes e regras puras (seguras no cliente e no servidor; testadas em regras.test.ts). */

export const DIVULGACAO_BUCKET = "divulgacao";
export const URL_DOWNLOAD_SEGUNDOS = 5 * 60;
export const URL_PREVIA_SEGUNDOS = 60 * 60;
export const EVENTOS_POR_HORA = 120;
export const NOVO_DIAS = 7;

export const TIPOS = ["imagem", "pdf", "video_link", "link", "arquivo", "texto"] as const;
export type Tipo = (typeof TIPOS)[number];
export const TIPO_ROTULO: Record<Tipo, string> = {
  imagem: "Imagem",
  pdf: "PDF",
  video_link: "Vídeo",
  link: "Link",
  arquivo: "Arquivo",
  texto: "Texto",
};
export const tipoDeArquivo = (t: Tipo) => t === "imagem" || t === "pdf" || t === "arquivo";
export const tipoDeLink = (t: Tipo) => t === "video_link" || t === "link";

export const CANAIS = ["whatsapp", "instagram", "facebook", "email", "impresso", "site", "outro"] as const;
export type Canal = (typeof CANAIS)[number];
export const CANAL_ROTULO: Record<Canal, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  email: "E-mail",
  impresso: "Impresso",
  site: "Site",
  outro: "Outro",
};
export const FORMATOS_SUGERIDOS = ["feed", "story", "reels", "A4", "banner"];

export const STATUS_CAMPANHA = ["rascunho", "publicada", "arquivada"] as const;
export type StatusCampanha = (typeof STATUS_CAMPANHA)[number];
export const STATUS_MATERIAL = ["rascunho", "publicado"] as const;
export type StatusMaterial = (typeof STATUS_MATERIAL)[number];

export const ACOES = ["baixou", "abriu", "copiou_link", "copiou_texto"] as const;
export type Acao = (typeof ACOES)[number];

// ── Visibilidade para vendedor e analista (espelha o RLS da migração 014) ──

type CampanhaDatas = { status: string; inicio: string | null; fim: string | null };

/** `hoje` no formato AAAA-MM-DD (fuso de São Paulo). Encerrada continua visível. */
export const campanhaVisivel = (c: CampanhaDatas, hoje: string) => c.status === "publicada" && (!c.inicio || c.inicio <= hoje);
export const campanhaEncerrada = (c: { fim: string | null }, hoje: string) => !!c.fim && c.fim < hoje;

export function materialVisivel(m: { status: string; campanha_id: string | null }, campanha: CampanhaDatas | null, hoje: string) {
  if (m.status !== "publicado") return false;
  return m.campanha_id === null || (!!campanha && campanhaVisivel(campanha, hoje));
}

export function ehNovo(publicadoEm: string | null, agora = Date.now()) {
  if (!publicadoEm) return false;
  return agora - new Date(publicadoEm).getTime() < NOVO_DIAS * 86_400_000;
}

const br = (iso: string) => iso.split("-").reverse().join("/");
const diaMes = (iso: string) => br(iso).slice(0, 5);

export function periodo(inicio: string | null, fim: string | null, hoje: string) {
  if (fim) return fim < hoje ? `encerrada em ${br(fim)}` : inicio && inicio > hoje ? `de ${diaMes(inicio)} até ${diaMes(fim)}` : `até ${diaMes(fim)}`;
  return inicio && inicio > hoje ? `a partir de ${diaMes(inicio)}` : "sem data para terminar";
}

// ── Links externos: só https ──

/** URL normalizada quando é um https válido (sem espaços nem usuário/senha); senão null. */
export function linkHttps(valor: string | null | undefined): string | null {
  const s = (valor ?? "").trim();
  if (!s || s.length > 2000 || /\s/.test(s) || !/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !u.hostname || u.username || u.password || u.href.length > 2000) return null;
    return u.href;
  } catch {
    return null;
  }
}

export function dominio(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// ── Arquivos ──

const MB = 1024 * 1024;
export type Finalidade = "material" | "thumb" | "capa";
export const FINALIDADE_PASTA: Record<Finalidade, string> = { material: "materiais", thumb: "thumbs", capa: "capas" };

type Regra = { mime: string; tipo: "imagem" | "pdf" | "arquivo"; max: number };
const IMAGEM = (mime: string): Regra => ({ mime, tipo: "imagem", max: 20 * MB });
export const EXTENSOES: Record<string, Regra> = {
  jpg: IMAGEM("image/jpeg"),
  jpeg: IMAGEM("image/jpeg"),
  png: IMAGEM("image/png"),
  webp: IMAGEM("image/webp"),
  gif: IMAGEM("image/gif"),
  pdf: { mime: "application/pdf", tipo: "pdf", max: 50 * MB },
  mp4: { mime: "video/mp4", tipo: "arquivo", max: 50 * MB },
  mov: { mime: "video/quicktime", tipo: "arquivo", max: 50 * MB },
  webm: { mime: "video/webm", tipo: "arquivo", max: 50 * MB },
  zip: { mime: "application/zip", tipo: "arquivo", max: 50 * MB },
};
export const ACEITA_MATERIAL = Object.keys(EXTENSOES).map((e) => `.${e}`).join(",");

export function extensao(nome: string) {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i + 1).toLowerCase();
}

/** Valida nome (extensão) e tamanho. O conteúdo é conferido no servidor depois do envio (conteudoConfere). */
export function checarArquivo(f: { nome: string; tamanho: number }, finalidade: Finalidade): { erro: string } | Regra {
  const ext = extensao(f.nome);
  const regra = Object.prototype.hasOwnProperty.call(EXTENSOES, ext) ? EXTENSOES[ext] : undefined;
  if (!regra) return { erro: "Tipo não permitido. Use JPG, PNG, WEBP, GIF, PDF, MP4, MOV, WEBM ou ZIP." };
  if (finalidade !== "material" && regra.tipo !== "imagem") return { erro: "A imagem precisa ser JPG, PNG, WEBP ou GIF." };
  if (!(f.tamanho > 0)) return { erro: "O arquivo está vazio." };
  const max = finalidade === "thumb" ? MB : regra.max;
  if (f.tamanho > max) return { erro: `Arquivo acima de ${max / MB} MB. Para arquivos maiores, use um link (Drive, YouTube etc.).` };
  return regra;
}

/** Confere os primeiros bytes (assinatura) contra o tipo declarado pela extensão. */
export function conteudoConfere(mime: string, b: Uint8Array): boolean {
  const em = (pos: number, assinatura: number[]) => b.length >= pos + assinatura.length && assinatura.every((v, i) => b[pos + i] === v);
  const texto = (pos: number, s: string) => em(pos, Array.from(s, (c) => c.charCodeAt(0)));
  const marca = String.fromCharCode(...Array.from(b.slice(8, 12)));
  const fotoIso = /^(heic|heix|hevc|mif1|msf1|avif|avis)$/.test(marca); // HEIC/AVIF usam o mesmo contêiner do MP4
  switch (mime) {
    case "image/jpeg":
      return em(0, [0xff, 0xd8, 0xff]);
    case "image/png":
      return em(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/gif":
      return texto(0, "GIF87a") || texto(0, "GIF89a");
    case "image/webp":
      return texto(0, "RIFF") && texto(8, "WEBP");
    case "application/pdf":
      return texto(0, "%PDF-");
    case "video/mp4":
      return texto(4, "ftyp") && !fotoIso;
    case "video/quicktime":
      return (texto(4, "ftyp") && !fotoIso) || ["moov", "mdat", "wide", "free"].some((a) => texto(4, a));
    case "video/webm":
      return em(0, [0x1a, 0x45, 0xdf, 0xa3]);
    case "application/zip":
      return em(0, [0x50, 0x4b, 0x03, 0x04]) || em(0, [0x50, 0x4b, 0x05, 0x06]);
    default:
      return false;
  }
}

/** Nome só para exibir e baixar: sem caminho nem caracteres estranhos. O caminho de armazenamento é do servidor. */
export function nomeSeguro(n: string) {
  const base = (n.split(/[\\/]/).pop() ?? "").replace(/[^\p{L}\p{N}.\-_ ()]/gu, "_").replace(/^\.+/, "").trim();
  if (!base) return "arquivo";
  if (base.length <= 120) return base;
  const ext = extensao(base);
  return ext ? `${base.slice(0, 119 - ext.length)}.${ext}` : base.slice(0, 120);
}

// ── Formato que sai do servidor para as telas (sem caminhos do Storage) ──

export interface MaterialView {
  id: string;
  campanha_id: string | null;
  tipo: Tipo;
  titulo: string;
  descricao: string | null;
  url: string | null;
  arquivo_nome: string | null;
  tamanho_bytes: number | null;
  tem_thumb: boolean;
  canal: Canal | null;
  formato: string | null;
  texto_sugerido: string | null;
  status: StatusMaterial;
  ordem: number;
  publicado_em: string | null;
}

export interface CampanhaView {
  id: string;
  titulo: string;
  descricao: string | null;
  tem_capa: boolean;
  /** muda quando a capa muda, para o navegador não repetir a imagem antiga */
  versao: string;
  inicio: string | null;
  fim: string | null;
  status: StatusCampanha;
  destaque: boolean;
  ordem: number;
  publicada_em: string | null;
}
