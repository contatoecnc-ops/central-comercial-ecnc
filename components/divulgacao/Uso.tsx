/** Aba "Uso": contagens e nomes dos vendedores por material. Só renderizada nas telas de gestão. */
import { Card, EmptyState } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { db, logDivulgacao } from "@/lib/divulgacao/servidor";
import { fmtDateTime } from "@/lib/dates";
import { TIPO_ROTULO, type Acao, type MaterialView } from "@/lib/divulgacao/regras";

type Linha = { material_id: string; user_id: string; acao: Acao; qtd: number; ultima: string };

const COLUNAS: [string, Acao[]][] = [
  ["Baixaram", ["baixou"]],
  ["Abriram", ["abriu"]],
  ["Copiaram", ["copiou_link", "copiou_texto"]],
];

export async function Uso({ campanhaId, materiais }: { campanhaId: string | null; materiais: MaterialView[] }) {
  if (materiais.length === 0) return <EmptyState>Sem materiais, ainda não há uso para mostrar.</EmptyState>;

  const { data, error } = await db().rpc("divulgacao_uso", { p_campanha: campanhaId });
  if (error) {
    logDivulgacao("uso", campanhaId ?? undefined, error);
    return <EmptyState>Não foi possível carregar o uso agora.</EmptyState>;
  }
  const linhas = (data ?? []) as Linha[];
  const ids = Array.from(new Set(linhas.map((l) => l.user_id)));
  const { data: perfis } = ids.length ? await createClient().from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nomes = new Map((perfis ?? []).map((p) => [p.id as string, p.full_name as string]));

  const usados = new Set(linhas.map((l) => l.material_id));
  const semUso = materiais.filter((m) => m.status === "publicado" && !usados.has(m.id));

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-brand">Publicados que ninguém usou ({semUso.length})</h2>
        {semUso.length === 0 ? (
          <p className="text-sm text-muted">Todos os materiais publicados já foram usados.</p>
        ) : (
          <Card className="divide-y divide-border">
            {semUso.map((m) => (
              <p key={m.id} className="break-words p-3 text-sm">
                {m.titulo} <span className="text-xs text-muted">· {TIPO_ROTULO[m.tipo]}</span>
              </p>
            ))}
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-brand">Uso por material</h2>
        <div className="space-y-3">
          {materiais.map((m) => {
            const minhas = linhas.filter((l) => l.material_id === m.id);
            const ultima = minhas.reduce((a, l) => (l.ultima > a ? l.ultima : a), "");
            const vendedores = Array.from(new Set(minhas.map((l) => l.user_id)))
              .map((id) => nomes.get(id) ?? "Usuário removido")
              .sort();
            return (
              <Card key={m.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="break-words font-semibold">
                    {m.titulo} <span className="text-xs font-normal text-muted">· {TIPO_ROTULO[m.tipo]}{m.status === "rascunho" ? " · rascunho" : ""}</span>
                  </p>
                  <p className="text-xs text-muted">{ultima ? `Último uso: ${fmtDateTime(ultima)}` : "Nunca usado"}</p>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {COLUNAS.map(([rotulo, acoes]) => (
                    <div key={rotulo} className="rounded-md border border-border p-2">
                      <dt className="text-xs text-muted">{rotulo}</dt>
                      <dd className="text-lg font-bold">{new Set(minhas.filter((l) => acoes.includes(l.acao)).map((l) => l.user_id)).size}</dd>
                    </div>
                  ))}
                </dl>
                {vendedores.length > 0 && <p className="mt-2 text-xs text-muted">Vendedores: {vendedores.join(", ")}</p>}
              </Card>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted">Os números são de vendedores diferentes, não de cliques.</p>
      </section>
    </div>
  );
}
