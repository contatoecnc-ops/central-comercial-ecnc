"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Link2, Pencil, Type, Video } from "lucide-react";
import { toast } from "sonner";
import { DeleteButton } from "@/components/DeleteButton";
import { Dropzone } from "@/components/Dropzone";
import { Miniatura, urlArquivo } from "@/components/divulgacao/GradeMateriais";
import { api, enviarArquivo, reduzirImagem } from "@/components/divulgacao/cliente";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import {
  ACEITA_MATERIAL,
  CANAIS,
  CANAL_ROTULO,
  FORMATOS_SUGERIDOS,
  TIPO_ROTULO,
  checarArquivo,
  dominio,
  tipoDeArquivo,
  tipoDeLink,
  type MaterialView,
  type Tipo,
} from "@/lib/divulgacao/regras";

type Form = {
  tipo: Tipo;
  titulo: string;
  url: string;
  canal: string;
  formato: string;
  descricao: string;
  texto_sugerido: string;
  status: "rascunho" | "publicado";
};

const corpoComum = (f: Form) => ({
  titulo: f.titulo,
  canal: f.canal || null,
  formato: f.formato || null,
  descricao: f.descricao || null,
  texto_sugerido: f.texto_sugerido || null,
});

function CamposMaterial({ form, set, comStatus }: { form: Form; set: (f: Form) => void; comStatus: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Título" className="sm:col-span-2">
        <Input value={form.titulo} maxLength={160} required onChange={(e) => set({ ...form, titulo: e.target.value })} aria-label="Título do material" />
      </Field>
      <Field label="Tipo">
        {tipoDeLink(form.tipo) ? (
          <Select value={form.tipo} onChange={(e) => set({ ...form, tipo: e.target.value as Tipo })} aria-label="Tipo">
            <option value="video_link">Vídeo (link)</option>
            <option value="link">Link</option>
          </Select>
        ) : (
          <Input value={TIPO_ROTULO[form.tipo]} disabled aria-label="Tipo" />
        )}
      </Field>
      <Field label="Canal">
        <Select value={form.canal} onChange={(e) => set({ ...form, canal: e.target.value })} aria-label="Canal">
          <option value="">Sem canal</option>
          {CANAIS.map((c) => (
            <option key={c} value={c}>
              {CANAL_ROTULO[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Formato">
        <Input value={form.formato} maxLength={40} list="formatos-divulgacao" placeholder="feed, story, A4..." onChange={(e) => set({ ...form, formato: e.target.value })} aria-label="Formato" />
        <datalist id="formatos-divulgacao">
          {FORMATOS_SUGERIDOS.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </Field>
      {comStatus && (
        <Field label="Status">
          <Select value={form.status} onChange={(e) => set({ ...form, status: e.target.value as Form["status"] })} aria-label="Status">
            <option value="rascunho">Rascunho</option>
            <option value="publicado">Publicado</option>
          </Select>
        </Field>
      )}
      {tipoDeLink(form.tipo) && (
        <Field label="Link (https://)" className="sm:col-span-2">
          <Input type="url" value={form.url} maxLength={2000} required placeholder="https://..." onChange={(e) => set({ ...form, url: e.target.value })} aria-label="Link" />
        </Field>
      )}
      <Field label="Descrição" className="sm:col-span-2">
        <Textarea value={form.descricao} maxLength={2000} className="min-h-[64px]" onChange={(e) => set({ ...form, descricao: e.target.value })} aria-label="Descrição do material" />
      </Field>
      <Field label={form.tipo === "texto" ? "Texto sugerido" : "Texto sugerido (opcional)"} hint="Legenda ou mensagem pronta para o vendedor copiar." className="sm:col-span-2">
        <Textarea value={form.texto_sugerido} maxLength={5000} required={form.tipo === "texto"} onChange={(e) => set({ ...form, texto_sugerido: e.target.value })} aria-label="Texto sugerido" />
      </Field>
    </div>
  );
}

const vazio = (tipo: Tipo): Form => ({ tipo, titulo: "", url: "", canal: "", formato: "", descricao: "", texto_sugerido: "", status: "rascunho" });

type Envio = { chave: string; nome: string; pct: number; erro?: string };

export function EditorMateriais({ campanhaId, materiais }: { campanhaId: string | null; materiais: MaterialView[] }) {
  const router = useRouter();
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [novo, setNovo] = useState<Form | null>(null);
  const [editando, setEditando] = useState<{ id: string; form: Form } | null>(null);
  const [busy, setBusy] = useState(false);

  async function enviarVarios(arquivos: File[]) {
    const fila = arquivos.map((file) => ({ chave: crypto.randomUUID(), file }));
    setEnvios(fila.map(({ chave, file }) => ({ chave, nome: file.name, pct: 0 })));
    setEnviando(true);
    const atualizar = (chave: string, patch: Partial<Envio>) => setEnvios((cur) => cur.map((e) => (e.chave === chave ? { ...e, ...patch } : e)));

    // um de cada vez: a ordem dos materiais segue a ordem escolhida
    for (const { chave, file } of fila) {
      const regra = checarArquivo({ nome: file.name, tamanho: file.size }, "material");
      if ("erro" in regra) {
        atualizar(chave, { erro: regra.erro });
        continue;
      }
      const envio = await enviarArquivo(file, file.name, "material", (pct) => atualizar(chave, { pct }));
      if (envio.error !== undefined) {
        atualizar(chave, { erro: envio.error });
        continue;
      }
      let thumb: string | undefined;
      if (regra.tipo === "imagem") {
        const mini = await reduzirImagem(file, 480);
        if (mini) thumb = (await enviarArquivo(mini.blob, mini.nome, "thumb")).path;
      }
      const res = await api("materiais", "POST", {
        campanha_id: campanhaId,
        titulo: file.name.replace(/\.[^.]+$/, "").slice(0, 160) || "Material",
        arquivo_path: envio.path,
        arquivo_nome: file.name.slice(-255),
        thumb_path: thumb,
      });
      if (res.error !== undefined) atualizar(chave, { erro: res.error });
      else setEnvios((cur) => cur.filter((e) => e.chave !== chave));
    }
    setEnviando(false);
    router.refresh();
  }

  async function rodar(fn: () => Promise<{ error?: string }>, sucesso: string, depois?: () => void) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.error) return void toast.error(res.error);
    toast.success(sucesso);
    depois?.();
    router.refresh();
  }

  function criar(e: React.FormEvent) {
    e.preventDefault();
    const f = novo!;
    void rodar(
      () => api("materiais", "POST", { campanha_id: campanhaId, tipo: f.tipo, ...(tipoDeLink(f.tipo) ? { url: f.url } : {}), ...corpoComum(f) }),
      "Material criado em rascunho",
      () => setNovo(null),
    );
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const { id, form } = editando!;
    void rodar(
      () =>
        api(`materiais/${id}`, "PATCH", {
          ...corpoComum(form),
          status: form.status,
          ...(tipoDeLink(form.tipo) ? { tipo: form.tipo, url: form.url } : {}),
        }),
      "Material salvo",
      () => setEditando(null),
    );
  }

  function mover(i: number, passo: -1 | 1) {
    const ids = materiais.map((m) => m.id);
    [ids[i], ids[i + passo]] = [ids[i + passo], ids[i]];
    void rodar(() => api("materiais/ordem", "POST", { campanha_id: campanhaId, ids }), "Ordem salva");
  }

  return (
    <div className="space-y-4">
      <Dropzone
        accept={ACEITA_MATERIAL}
        hint="Imagem (JPG, PNG, WEBP, GIF) até 20 MB · PDF, vídeo (MP4, MOV, WEBM) ou ZIP até 50 MB"
        disabled={enviando}
        onFiles={(f) => f.length && void enviarVarios(f)}
      />
      {envios.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {envios.map((e) => (
            <li key={e.chave} className="rounded-md border border-border p-2 text-sm">
              <p className="truncate font-medium">{e.nome}</p>
              {e.erro ? (
                <p className="text-xs text-red-400">{e.erro}</p>
              ) : (
                <div className="mt-1 h-1.5 overflow-hidden rounded bg-white/10">
                  <div className="h-full bg-brand transition-all" style={{ width: `${e.pct}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setNovo(vazio("video_link"))}>
          <Video size={14} /> Vídeo (link)
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setNovo(vazio("link"))}>
          <Link2 size={14} /> Link
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setNovo(vazio("texto"))}>
          <Type size={14} /> Texto pronto
        </Button>
      </div>

      {novo && (
        <Card className="p-4">
          <form onSubmit={criar} className="space-y-3">
            <CamposMaterial form={novo} set={setNovo} comStatus={false} />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                Adicionar
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setNovo(null)}>
                Cancelar
              </Button>
            </div>
          </form>
        </Card>
      )}

      {materiais.length === 0 ? (
        <EmptyState>Nenhum material ainda. Arraste os arquivos acima ou adicione um link ou texto.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {materiais.map((m, i) => (
            <li key={m.id}>
              <Card className="p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-col">
                    <button type="button" aria-label={`Subir ${m.titulo}`} disabled={busy || i === 0} onClick={() => mover(i, -1)} className="rounded p-1 text-muted hover:text-white disabled:opacity-20">
                      <ArrowUp size={16} />
                    </button>
                    <button type="button" aria-label={`Descer ${m.titulo}`} disabled={busy || i === materiais.length - 1} onClick={() => mover(i, 1)} className="rounded p-1 text-muted hover:text-white disabled:opacity-20">
                      <ArrowDown size={16} />
                    </button>
                  </div>
                  <Miniatura material={m} className="h-16 w-16 shrink-0 rounded" />
                  <div className="min-w-[160px] flex-1">
                    <p className="break-words font-semibold">{m.titulo}</p>
                    <p className="break-all text-xs text-muted">
                      {[TIPO_ROTULO[m.tipo], m.canal && CANAL_ROTULO[m.canal], m.formato, m.url && dominio(m.url), m.arquivo_nome].filter(Boolean).join(" · ")}
                    </p>
                    {tipoDeArquivo(m.tipo) && (
                      <a href={urlArquivo(m.id)} className="text-xs font-semibold text-muted underline hover:text-white">
                        Baixar para conferir
                      </a>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      m.status === "publicado" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : "border-white/20 bg-white/10 text-white/80"
                    }`}
                  >
                    {m.status === "publicado" ? "Publicado" : "Rascunho"}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={m.status === "publicado" ? "outline" : "primary"}
                      disabled={busy}
                      onClick={() =>
                        rodar(
                          () => api(`materiais/${m.id}`, "PATCH", { status: m.status === "publicado" ? "rascunho" : "publicado" }),
                          m.status === "publicado" ? "Material despublicado" : "Material publicado",
                        )
                      }
                    >
                      {m.status === "publicado" ? "Despublicar" : "Publicar"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Editar ${m.titulo}`}
                      aria-expanded={editando?.id === m.id}
                      onClick={() =>
                        setEditando(
                          editando?.id === m.id
                            ? null
                            : {
                                id: m.id,
                                form: {
                                  tipo: m.tipo,
                                  titulo: m.titulo,
                                  url: m.url ?? "",
                                  canal: m.canal ?? "",
                                  formato: m.formato ?? "",
                                  descricao: m.descricao ?? "",
                                  texto_sugerido: m.texto_sugerido ?? "",
                                  status: m.status,
                                },
                              },
                        )
                      }
                    >
                      <Pencil size={14} /> Editar
                    </Button>
                    <DeleteButton action={async () => ({ error: (await api(`materiais/${m.id}`, "DELETE")).error })} confirmText={`Excluir "${m.titulo}"?`} />
                  </div>
                </div>
                {editando?.id === m.id && (
                  <form onSubmit={salvar} className="mt-4 space-y-3 border-t border-border pt-4">
                    <CamposMaterial form={editando.form} set={(form) => setEditando({ id: m.id, form })} comStatus />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" disabled={busy}>
                        Salvar
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditando(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
