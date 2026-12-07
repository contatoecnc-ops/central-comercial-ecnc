import { ListaDivulgacao } from "@/components/divulgacao/Leitor";
import { requireProfile } from "@/lib/auth";

export default async function AnalistaDivulgacaoPage({ searchParams }: { searchParams: { aba?: string; q?: string } }) {
  await requireProfile("analista");
  return <ListaDivulgacao base="/analista/divulgacao" searchParams={searchParams} papel="Analista" registrar={false} />;
}
