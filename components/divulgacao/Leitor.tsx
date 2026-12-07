/** Telas de leitura (vendedor, analista e "Ver como vendedor"). */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Megaphone } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { CategoryFilter } from "@/components/CategoryFilter";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { GradeMateriais } from "@/components/divulgacao/GradeMateriais";
import { hojeBrasilia, listarCampanhas, listarInstitucionais, obterCampanha, type CampanhaComResumo } from "@/lib/divulgacao/queries";
import { CANAL_ROTULO, campanhaEncerrada, ehNovo, periodo, type MaterialView } from "@/lib/divulgacao/regras";

export const urlCapa = (c: { id: string; versao: string }) => `/api/divulgacao/campanhas/${c.id}/capa?v=${encodeURIComponent(c.versao)}`;

export function CartaoCampanha({ campanha, href, hoje }: { campanha: CampanhaComResumo; href: string; hoje: string }) {
  return (
    <Link href={href} className="group block">
      <Card className="h-full overflow-hidden transition-colors group-hover:border-brand/60">
        <div className="relative flex aspect-[16/9] items-center justify-center bg-black text-border">
          {campanha.tem_capa ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlCapa(campanha)} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <Megaphone size={48} aria-hidden />
          )}
          <div className="absolute left-3 top-3 flex gap-2">
            {campanha.nova && <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white">Novo</span>}
            {campanha.destaque && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-black">Destaque</span>}
          </div>
        </div>
        <div className="space-y-1 p-4">
          <h3 className="break-words text-lg font-bold">{campanha.titulo}</h3>
          <p className="text-sm text-muted">
            {periodo(campanha.inicio, campanha.fim, hoje)} · {campanha.materiais} {campanha.materiais === 1 ? "material" : "materiais"}
          </p>
        </div>
      </Card>
    </Link>
  );
}

const textoDe = (m: MaterialView) => [m.titulo, m.canal ? CANAL_ROTULO[m.canal] : "", m.formato ?? ""].join(" ").toLowerCase();

export async function ListaDivulgacao({
  base,
  searchParams,
  papel,
  registrar,
}: {
  base: string;
  searchParams: { aba?: string; q?: string };
  papel: string;
  registrar: boolean;
}) {
  const aba = searchParams.aba === "encerradas" || searchParams.aba === "institucional" ? searchParams.aba : "ativas";
  const q = searchParams.q?.trim().toLowerCase() ?? "";
  const hoje = hojeBrasilia();

  const institucionais = aba === "institucional" ? (await listarInstitucionais({ comoLeitor: true })).filter((m) => !q || textoDe(m).includes(q)) : [];
  const campanhas =
    aba === "institucional"
      ? []
      : (await listarCampanhas({ comoLeitor: true }))
          .filter((c) => campanhaEncerrada(c, hoje) === (aba === "encerradas"))
          .filter((c) => !q || c.busca.includes(q));

  const rotulo = { ativas: "Ativas", encerradas: "Encerradas", institucional: "Institucional" } as const;

  return (
    <>
      <PageHeader title="Divulgação" breadcrumb={[{ label: papel }, { label: "Divulgação" }]} />
      <form className="mb-4 flex gap-2">
        {aba !== "ativas" && <input type="hidden" name="aba" value={aba} />}
        <Input name="q" defaultValue={searchParams.q ?? ""} placeholder="Buscar por título, canal ou formato..." className="max-w-sm" aria-label="Buscar" />
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>
      <div className="mb-8">
        <CategoryFilter
          allLabel="Ativas"
          categories={["Encerradas", "Institucional"]}
          valueMap={{ Encerradas: "encerradas", Institucional: "institucional" }}
          active={aba === "ativas" ? undefined : rotulo[aba]}
          basePath={base}
          param="aba"
          extraParams={{ q: searchParams.q }}
        />
      </div>

      {aba === "institucional" ? (
        institucionais.length === 0 ? (
          <EmptyState>{q ? "Nada encontrado." : "Nenhum material institucional publicado ainda."}</EmptyState>
        ) : (
          <GradeMateriais materiais={institucionais} registrar={registrar} />
        )
      ) : campanhas.length === 0 ? (
        <EmptyState>
          {q ? "Nenhuma campanha encontrada." : aba === "encerradas" ? "Nenhuma campanha encerrada." : "Nenhuma campanha ativa no momento."}
        </EmptyState>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {campanhas.map((c) => (
            <CartaoCampanha key={c.id} campanha={c} href={`${base}/${c.id}`} hoje={hoje} />
          ))}
        </div>
      )}
    </>
  );
}

export async function CampanhaLeitor({ id, base, papel, registrar }: { id: string; base: string; papel: string; registrar: boolean }) {
  const dados = await obterCampanha(id, { comoLeitor: true });
  if (!dados) notFound();
  const { campanha, materiais } = dados;
  return (
    <>
      <PageHeader
        back={base}
        title={campanha.titulo}
        breadcrumb={[{ label: papel }, { label: "Divulgação", href: base }, { label: "Campanha" }]}
      />
      <p className="-mt-4 mb-2 text-sm text-muted">{periodo(campanha.inicio, campanha.fim, hojeBrasilia())}</p>
      {campanha.descricao && <p className="mb-6 max-w-3xl whitespace-pre-wrap break-words text-sm">{campanha.descricao}</p>}
      <div className="mt-6">
        <GradeMateriais materiais={materiais} registrar={registrar} />
      </div>
    </>
  );
}

/** Cartão do dashboard do vendedor: campanhas ativas e quantos itens são novos. */
export async function CartaoDivulgacao() {
  const hoje = hojeBrasilia();
  const [campanhas, institucionais] = await Promise.all([listarCampanhas({ comoLeitor: true }), listarInstitucionais({ comoLeitor: true })]);
  const ativas = campanhas.filter((c) => !campanhaEncerrada(c, hoje));
  const novos = ativas.reduce((n, c) => n + c.novidades, 0) + institucionais.filter((m) => ehNovo(m.publicado_em)).length;
  return (
    <Card className="mt-10 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Megaphone size={16} className="text-brand" /> Divulgação
          {novos > 0 && (
            <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold">
              {novos} {novos === 1 ? "item novo" : "itens novos"}
            </span>
          )}
        </h2>
        <Link href="/vendedor/divulgacao" className="text-sm font-semibold text-muted hover:text-brand">
          Ver tudo →
        </Link>
      </div>
      {ativas.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma campanha ativa no momento.</p>
      ) : (
        <ul className="divide-y divide-border">
          {ativas.slice(0, 4).map((c) => (
            <li key={c.id}>
              <Link href={`/vendedor/divulgacao/${c.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand">
                <span className="min-w-0 truncate font-semibold">
                  {c.titulo}
                  {c.nova && <span className="ml-2 text-[10px] font-bold uppercase text-brand">Novo</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">{periodo(c.inicio, c.fim, hoje)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
