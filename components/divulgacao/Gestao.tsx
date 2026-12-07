/** Telas de gestão (marketing e admin). As páginas chamam requireProfile antes de renderizar estas. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { BotaoDuplicar, EditorCampanha, NovaCampanha } from "@/components/divulgacao/EditorCampanha";
import { EditorMateriais } from "@/components/divulgacao/EditorMateriais";
import { GradeMateriais } from "@/components/divulgacao/GradeMateriais";
import { urlCapa } from "@/components/divulgacao/Leitor";
import { Uso } from "@/components/divulgacao/Uso";
import { hojeBrasilia, listarCampanhas, listarInstitucionais, obterCampanha } from "@/lib/divulgacao/queries";
import { campanhaEncerrada, campanhaVisivel, periodo, type StatusCampanha } from "@/lib/divulgacao/regras";
import { cn } from "@/lib/utils";

const STATUS: Record<StatusCampanha, [string, string]> = {
  rascunho: ["Rascunho", "border-white/20 bg-white/10 text-white/80"],
  publicada: ["Publicada", "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"],
  arquivada: ["Arquivada", "border-white/10 bg-white/5 text-white/40"],
};

function Selo({ status }: { status: StatusCampanha }) {
  return <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", STATUS[status][1])}>{STATUS[status][0]}</span>;
}

function Abas({ base, ativa }: { base: string; ativa: "materiais" | "uso" }) {
  const aba = (id: "materiais" | "uso", label: string, href: string) => (
    <Link
      href={href}
      aria-current={ativa === id ? "page" : undefined}
      className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold", ativa === id ? "border-brand text-white" : "border-transparent text-muted hover:text-white")}
    >
      {label}
    </Link>
  );
  return (
    <nav className="mb-5 mt-8 flex gap-1 border-b border-border">
      {aba("materiais", "Materiais", base)}
      {aba("uso", "Uso", `${base}?aba=uso`)}
    </nav>
  );
}

export async function GestaoLista({ base, papel }: { base: string; papel: string }) {
  const campanhas = await listarCampanhas({ comoLeitor: false });
  const hoje = hojeBrasilia();
  return (
    <>
      <PageHeader
        title="Divulgação"
        breadcrumb={[{ label: papel }, { label: "Divulgação" }]}
        actions={
          <ButtonLink href={`${base}/institucional`} variant="outline">
            Materiais institucionais
          </ButtonLink>
        }
      />
      <NovaCampanha base={base} />
      {campanhas.length === 0 ? (
        <EmptyState>Nenhuma campanha criada. Comece por “Nova campanha”.</EmptyState>
      ) : (
        <Card className="divide-y divide-border">
          {campanhas.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <Link href={`${base}/${c.id}`} className="break-words font-semibold hover:text-brand">
                  {c.titulo}
                </Link>
                <p className="text-xs text-muted">
                  {periodo(c.inicio, c.fim, hoje)} · {c.materiais} {c.materiais === 1 ? "material" : "materiais"}
                  {c.destaque && " · destaque"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Selo status={c.status} />
                {c.status === "publicada" && campanhaEncerrada(c, hoje) && <span className="text-xs text-muted">encerrada</span>}
                <ButtonLink href={`${base}/${c.id}`} variant="outline" size="sm">
                  Editar
                </ButtonLink>
                <BotaoDuplicar id={c.id} base={base} />
              </div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

export async function GestaoCampanha({ id, base, papel, aba }: { id: string; base: string; papel: string; aba?: string }) {
  const dados = await obterCampanha(id, { comoLeitor: false });
  if (!dados) notFound();
  const { campanha, materiais } = dados;
  const ativa = aba === "uso" ? "uso" : "materiais";
  return (
    <>
      <PageHeader
        back={base}
        title={campanha.titulo}
        breadcrumb={[{ label: papel }, { label: "Divulgação", href: base }, { label: "Campanha" }]}
        actions={<Selo status={campanha.status} />}
      />
      <EditorCampanha
        key={campanha.versao}
        campanha={campanha}
        base={base}
        rascunhos={materiais.filter((m) => m.status === "rascunho").length}
        capaUrl={campanha.tem_capa ? urlCapa(campanha) : null}
      />
      <Abas base={`${base}/${id}`} ativa={ativa} />
      {ativa === "uso" ? <Uso campanhaId={id} materiais={materiais} /> : <EditorMateriais campanhaId={id} materiais={materiais} />}
    </>
  );
}

export async function GestaoInstitucional({ base, papel, aba }: { base: string; papel: string; aba?: string }) {
  const materiais = await listarInstitucionais({ comoLeitor: false });
  const ativa = aba === "uso" ? "uso" : "materiais";
  return (
    <>
      <PageHeader
        back={base}
        title="Materiais institucionais"
        breadcrumb={[{ label: papel }, { label: "Divulgação", href: base }, { label: "Institucional" }]}
      />
      <p className="-mt-4 text-sm text-muted">Material permanente (logos, apresentação da empresa). Não pertence a nenhuma campanha.</p>
      <Abas base={`${base}/institucional`} ativa={ativa} />
      {ativa === "uso" ? <Uso campanhaId={null} materiais={materiais} /> : <EditorMateriais campanhaId={null} materiais={materiais} />}
    </>
  );
}

/** "Ver como vendedor": mesmas regras de visibilidade, sem registrar uso. */
export async function GestaoPrevia({ id, base, papel }: { id: string; base: string; papel: string }) {
  const dados = await obterCampanha(id, { comoLeitor: false });
  if (!dados) notFound();
  const { campanha, materiais } = dados;
  const visivel = campanhaVisivel(campanha, hojeBrasilia());
  return (
    <>
      <PageHeader
        back={`${base}/${id}`}
        title={campanha.titulo}
        breadcrumb={[{ label: papel }, { label: "Divulgação", href: base }, { label: "Como o vendedor vê" }]}
      />
      <p role="status" className="mb-6 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        Prévia: só aparecem os materiais publicados.
        {!visivel && " Os vendedores ainda NÃO veem esta campanha (não está publicada ou o período não começou)."}
      </p>
      {campanha.descricao && <p className="mb-6 max-w-3xl whitespace-pre-wrap break-words text-sm">{campanha.descricao}</p>}
      <GradeMateriais materiais={materiais.filter((m) => m.status === "publicado")} registrar={false} />
    </>
  );
}
