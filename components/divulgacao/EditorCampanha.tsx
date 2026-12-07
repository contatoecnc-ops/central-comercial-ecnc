"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Copy, Eye, ImagePlus, Plus, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteButton } from "@/components/DeleteButton";
import { api, enviarArquivo, reduzirImagem } from "@/components/divulgacao/cliente";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import type { CampanhaView, StatusCampanha } from "@/lib/divulgacao/regras";

type Dados = { titulo: string; descricao: string; inicio: string; fim: string; destaque: boolean };

function Campos({ dados, set }: { dados: Dados; set: (d: Dados) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Título" className="sm:col-span-2">
        <Input value={dados.titulo} maxLength={160} required onChange={(e) => set({ ...dados, titulo: e.target.value })} aria-label="Título" />
      </Field>
      <Field label="Descrição" className="sm:col-span-2">
        <Textarea value={dados.descricao} maxLength={2000} onChange={(e) => set({ ...dados, descricao: e.target.value })} aria-label="Descrição" />
      </Field>
      <Field label="Início" hint="Antes dessa data os vendedores não veem.">
        <Input type="date" value={dados.inicio} onChange={(e) => set({ ...dados, inicio: e.target.value })} aria-label="Início" />
      </Field>
      <Field label="Fim" hint="Depois dessa data vai para Encerradas.">
        <Input type="date" value={dados.fim} onChange={(e) => set({ ...dados, fim: e.target.value })} aria-label="Fim" />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={dados.destaque} onChange={(e) => set({ ...dados, destaque: e.target.checked })} className="h-4 w-4 accent-brand" />
        Destaque (aparece primeiro)
      </label>
    </div>
  );
}

const corpo = (d: Dados) => ({
  titulo: d.titulo,
  descricao: d.descricao || null,
  inicio: d.inicio || null,
  fim: d.fim || null,
  destaque: d.destaque,
});

export function NovaCampanha({ base }: { base: string }) {
  const router = useRouter();
  const vazio: Dados = { titulo: "", descricao: "", inicio: "", fim: "", destaque: false };
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState(vazio);
  const [busy, setBusy] = useState(false);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api("campanhas", "POST", corpo(dados));
    setBusy(false);
    if (res.error !== undefined) return void toast.error(res.error);
    toast.success("Campanha criada em rascunho");
    router.push(`${base}/${res.dados.id}`);
  }

  if (!aberto) {
    return (
      <Button type="button" onClick={() => setAberto(true)} className="mb-6">
        <Plus size={16} /> Nova campanha
      </Button>
    );
  }
  return (
    <Card className="mb-8 p-5">
      <form onSubmit={criar} className="space-y-4">
        <Campos dados={dados} set={setDados} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Criando..." : "Criar campanha"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function BotaoDuplicar({ id, base }: { id: string; base: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function duplicar() {
    setBusy(true);
    const res = await api(`campanhas/${id}/duplicar`, "POST");
    setBusy(false);
    if (res.error !== undefined) return void toast.error(res.error);
    toast.success("Cópia criada em rascunho");
    router.push(`${base}/${res.dados.id}`);
    router.refresh();
  }
  return (
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={duplicar}>
      <Copy size={14} /> Duplicar
    </Button>
  );
}

export function EditorCampanha({ campanha, base, rascunhos, capaUrl }: { campanha: CampanhaView; base: string; rascunhos: number; capaUrl: string | null }) {
  const router = useRouter();
  const [dados, setDados] = useState<Dados>({
    titulo: campanha.titulo,
    descricao: campanha.descricao ?? "",
    inicio: campanha.inicio ?? "",
    fim: campanha.fim ?? "",
    destaque: campanha.destaque,
  });
  const [busy, setBusy] = useState(false);
  const inputCapa = useRef<HTMLInputElement>(null);

  async function rodar(fn: () => Promise<{ error?: string }>, sucesso: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.error) return void toast.error(res.error);
    toast.success(sucesso);
    router.refresh();
  }

  const status = (s: StatusCampanha, publicarMateriais = false) =>
    api(`campanhas/${campanha.id}/status`, "POST", { status: s, publicar_materiais: publicarMateriais });

  function publicar() {
    const junto = rascunhos > 0 && window.confirm(`Publicar também os ${rascunhos} material(is) em rascunho?\n\nOK = publica tudo. Cancelar = publica só a campanha.`);
    void rodar(() => status("publicada", junto), "Campanha publicada");
  }

  async function trocarCapa(arquivo: File) {
    await rodar(async () => {
      const menor = await reduzirImagem(arquivo, 1280);
      const envio = menor ? await enviarArquivo(menor.blob, menor.nome, "capa") : await enviarArquivo(arquivo, arquivo.name, "capa");
      if (envio.error !== undefined) return { error: envio.error };
      return api(`campanhas/${campanha.id}/capa`, "POST", { capa_path: envio.path });
    }, "Capa atualizada");
  }

  return (
    <Card className="p-5">
      <div className="mb-5 flex flex-wrap gap-2">
        {campanha.status !== "publicada" ? (
          <Button type="button" size="sm" disabled={busy} onClick={publicar}>
            <Send size={14} /> Publicar
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => rodar(() => status("rascunho"), "Campanha despublicada")}>
            <Undo2 size={14} /> Despublicar
          </Button>
        )}
        {campanha.status === "publicada" && rascunhos > 0 && (
          <Button type="button" size="sm" disabled={busy} onClick={() => rodar(() => status("publicada", true), "Materiais publicados")}>
            <Send size={14} /> Publicar {rascunhos} em rascunho
          </Button>
        )}
        <ButtonLink href={`${base}/${campanha.id}/previa`} variant="outline" size="sm">
          <Eye size={14} /> Ver como vendedor
        </ButtonLink>
        <BotaoDuplicar id={campanha.id} base={base} />
        {campanha.status !== "arquivada" ? (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => rodar(() => status("arquivada"), "Campanha arquivada")}>
            <Archive size={14} /> Arquivar
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => rodar(() => status("rascunho"), "Campanha desarquivada")}>
            <Undo2 size={14} /> Desarquivar
          </Button>
        )}
        <DeleteButton
          action={async () => ({ error: (await api(`campanhas/${campanha.id}`, "DELETE")).error })}
          confirmText={`Excluir "${campanha.titulo}" com todos os materiais e o histórico de uso?`}
          redirectTo={base}
          label="Excluir"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void rodar(() => api(`campanhas/${campanha.id}`, "PATCH", corpo(dados)), "Campanha salva");
          }}
          className="space-y-4"
        >
          <Campos dados={dados} set={setDados} />
          <Button type="submit" variant="outline" disabled={busy}>
            Salvar dados
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Capa</p>
          <div className="flex aspect-[16/9] items-center justify-center overflow-hidden rounded-md border border-border bg-black text-xs text-muted">
            {capaUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={capaUrl} alt="Capa da campanha" className="h-full w-full object-cover" />
            ) : (
              "Sem capa"
            )}
          </div>
          <input
            ref={inputCapa}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void trocarCapa(f);
            }}
          />
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputCapa.current?.click()}>
              <ImagePlus size={14} /> {campanha.tem_capa ? "Trocar" : "Enviar capa"}
            </Button>
            {campanha.tem_capa && (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => rodar(() => api(`campanhas/${campanha.id}/capa`, "POST", { capa_path: null }), "Capa removida")}>
                Remover
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
