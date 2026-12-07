"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, FileArchive, FileText, Image as ImageIcon, Link2, Maximize2, Type, Video, X } from "lucide-react";
import { CopyTextButton } from "@/components/CopyTextButton";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { fmtSize } from "@/lib/manual-files";
import {
  CANAIS,
  CANAL_ROTULO,
  TIPOS,
  TIPO_ROTULO,
  dominio,
  ehNovo,
  linkHttps,
  tipoDeArquivo,
  tipoDeLink,
  type Acao,
  type MaterialView,
  type Tipo,
} from "@/lib/divulgacao/regras";

const ICONE: Record<Tipo, typeof FileText> = {
  imagem: ImageIcon,
  pdf: FileText,
  video_link: Video,
  link: Link2,
  arquivo: FileArchive,
  texto: Type,
};

export const urlArquivo = (id: string, modo?: "previa" | "miniatura") => `/api/divulgacao/materiais/${id}/arquivo${modo ? `?modo=${modo}` : ""}`;

export function Miniatura({ material, className }: { material: MaterialView; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  const Icone = ICONE[material.tipo];
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-black text-muted ${className ?? ""}`}>
      {material.tem_thumb && !falhou ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={urlArquivo(material.id, "miniatura")}
          alt=""
          loading="lazy"
          onError={() => setFalhou(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <Icone size={32} aria-hidden />
      )}
    </div>
  );
}

function Chips({ rotulo, opcoes, valor, onChange }: { rotulo: string; opcoes: [string, string][]; valor: string; onChange: (v: string) => void }) {
  if (opcoes.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={rotulo}>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">{rotulo}</span>
      {[["", "Todos"], ...opcoes].map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={valor === v}
          onClick={() => onChange(v)}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
            valor === v ? "border-brand bg-brand text-white" : "border-border text-muted hover:border-white/30 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Materiais para usar: baixar, abrir, copiar. `registrar` só é verdadeiro para o vendedor; o registro de uso
 * nunca trava a ação (dispara e esquece).
 */
export function GradeMateriais({ materiais, registrar }: { materiais: MaterialView[]; registrar: boolean }) {
  const [canal, setCanal] = useState("");
  const [tipo, setTipo] = useState("");
  const [grupo, setGrupo] = useState<"" | "canal" | "formato">("");
  const [ampliada, setAmpliada] = useState<MaterialView | null>(null);

  useEffect(() => {
    if (!ampliada) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && setAmpliada(null);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [ampliada]);

  function evento(id: string, acao: Acao) {
    if (!registrar) return;
    void fetch(`/api/divulgacao/materiais/${id}/evento`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao }),
      keepalive: true,
    }).catch(() => undefined);
  }

  const filtrados = materiais.filter((m) => (!canal || m.canal === canal) && (!tipo || m.tipo === tipo));
  const chave = (m: MaterialView) =>
    grupo === "canal" ? (m.canal ? CANAL_ROTULO[m.canal] : "Sem canal") : grupo === "formato" ? m.formato || "Sem formato" : "";
  const grupos = Array.from(new Set(filtrados.map(chave))).sort();

  if (materiais.length === 0) return <EmptyState>Nenhum material disponível por aqui ainda.</EmptyState>;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3">
        <Chips rotulo="Canal" valor={canal} onChange={setCanal} opcoes={CANAIS.filter((c) => materiais.some((m) => m.canal === c)).map((c) => [c, CANAL_ROTULO[c]])} />
        <Chips rotulo="Tipo" valor={tipo} onChange={setTipo} opcoes={TIPOS.filter((t) => materiais.some((m) => m.tipo === t)).map((t) => [t, TIPO_ROTULO[t]])} />
        <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Agrupar
          <Select value={grupo} onChange={(e) => setGrupo(e.target.value as typeof grupo)} className="h-8 w-40 text-xs normal-case">
            <option value="">Não agrupar</option>
            <option value="canal">Por canal</option>
            <option value="formato">Por formato</option>
          </Select>
        </label>
      </div>

      {filtrados.length === 0 && <EmptyState>Nenhum material com esses filtros.</EmptyState>}

      {grupos.map((g) => (
        <section key={g}>
          {g && <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-brand">{g}</h2>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados
              .filter((m) => chave(m) === g)
              .map((m) => {
                const link = tipoDeLink(m.tipo) ? linkHttps(m.url) : null;
                return (
                  <Card key={m.id} className="flex flex-col overflow-hidden">
                    <Miniatura material={m} className="aspect-[4/3]" />
                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div>
                        <h3 className="break-words font-bold">
                          {m.titulo}
                          {ehNovo(m.publicado_em) && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase">Novo</span>}
                        </h3>
                        <p className="text-xs text-muted">
                          {[TIPO_ROTULO[m.tipo], m.canal && CANAL_ROTULO[m.canal], m.formato, m.tamanho_bytes && fmtSize(m.tamanho_bytes)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {link && <p className="mt-1 break-all text-xs text-muted">Abre em: {dominio(link)}</p>}
                        {m.descricao && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{m.descricao}</p>}
                      </div>
                      {m.texto_sugerido && (
                        <p
                          className={`whitespace-pre-wrap break-words rounded-md border border-border bg-background p-3 text-sm ${
                            m.tipo === "texto" ? "" : "max-h-28 overflow-y-auto"
                          }`}
                        >
                          {m.texto_sugerido}
                        </p>
                      )}
                      <div className="mt-auto flex flex-wrap gap-2">
                        {tipoDeArquivo(m.tipo) && (
                          <a
                            href={urlArquivo(m.id)}
                            onClick={() => evento(m.id, "baixou")}
                            className="inline-flex h-8 items-center gap-2 rounded-md bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark"
                          >
                            <Download size={14} /> Baixar
                          </a>
                        )}
                        {m.tipo === "imagem" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setAmpliada(m);
                              evento(m.id, "abriu");
                            }}
                          >
                            <Maximize2 size={14} /> Ampliar
                          </Button>
                        )}
                        {link && (
                          <>
                            <a
                              href={link}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => evento(m.id, "abriu")}
                              className="inline-flex h-8 items-center gap-2 rounded-md bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark"
                            >
                              <ExternalLink size={14} /> Abrir
                            </a>
                            <CopyTextButton text={link} label="Copiar link" onCopied={() => evento(m.id, "copiou_link")} />
                          </>
                        )}
                        {m.texto_sugerido && <CopyTextButton text={m.texto_sugerido} onCopied={() => evento(m.id, "copiou_texto")} />}
                      </div>
                    </div>
                  </Card>
                );
              })}
          </div>
        </section>
      ))}

      {ampliada && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={ampliada.titulo}
          onClick={() => setAmpliada(null)}
        >
          <button type="button" autoFocus aria-label="Fechar" className="absolute right-4 top-4 rounded-md border border-border bg-card p-2">
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urlArquivo(ampliada.id, "previa")} alt={ampliada.titulo} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
