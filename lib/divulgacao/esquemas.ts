import { z } from "zod";
import { ACOES, CANAIS, STATUS_CAMPANHA, STATUS_MATERIAL, TIPOS } from "@/lib/divulgacao/regras";

/** Todos os corpos são strictObject: campo extra é recusado. */

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = z.string().regex(UUID_RE, "Identificador inválido.");
const titulo = z.string().trim().min(1, "Informe o título.").max(160, "Título muito longo.");
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .nullable()
    .transform((v) => v || null);
const data = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
  }, "Data inválida.")
  .nullable();

const camposCampanha = {
  titulo,
  descricao: opcional(2000),
  inicio: data,
  fim: data,
  destaque: z.boolean(),
};

export const CriarCampanha = z.strictObject({
  titulo,
  descricao: camposCampanha.descricao.optional(),
  inicio: data.optional(),
  fim: data.optional(),
  destaque: z.boolean().optional(),
});
export const EditarCampanha = z.strictObject(camposCampanha).partial();
export const StatusDaCampanha = z.strictObject({
  status: z.enum(STATUS_CAMPANHA),
  publicar_materiais: z.boolean().optional(),
});
export const Capa = z.strictObject({ capa_path: z.string().max(200).nullable() });

const camposMaterial = {
  titulo,
  descricao: opcional(2000),
  url: opcional(2000),
  canal: z.enum(CANAIS).nullable(),
  formato: opcional(40),
  texto_sugerido: opcional(5000),
  status: z.enum(STATUS_MATERIAL),
};

export const CriarMaterial = z.strictObject({
  campanha_id: uuid.nullable(),
  tipo: z.enum(TIPOS).optional(), // em arquivos, quem decide o tipo é o servidor
  titulo,
  descricao: camposMaterial.descricao.optional(),
  url: camposMaterial.url.optional(),
  canal: camposMaterial.canal.optional(),
  formato: camposMaterial.formato.optional(),
  texto_sugerido: camposMaterial.texto_sugerido.optional(),
  arquivo_path: z.string().max(200).optional(),
  arquivo_nome: z.string().max(255).optional(),
  thumb_path: z.string().max(200).optional(),
});
export const EditarMaterial = z.strictObject({ ...camposMaterial, tipo: z.enum(TIPOS) }).partial();
export const Reordenar = z.strictObject({ campanha_id: uuid.nullable(), ids: z.array(uuid).min(1).max(500) });
export const PedirUpload = z.strictObject({
  finalidade: z.enum(["material", "thumb", "capa"]),
  nome: z.string().min(1).max(255),
  tamanho: z.number().int().positive(),
});
export const RegistrarEvento = z.strictObject({ acao: z.enum(ACOES) });
