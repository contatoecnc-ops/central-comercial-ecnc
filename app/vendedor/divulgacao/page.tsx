import { ListaDivulgacao } from "@/components/divulgacao/Leitor";
import { requireProfile } from "@/lib/auth";

export default async function VendedorDivulgacaoPage({ searchParams }: { searchParams: { aba?: string; q?: string } }) {
  await requireProfile("vendedor");
  return <ListaDivulgacao base="/vendedor/divulgacao" searchParams={searchParams} papel="Vendedor" registrar />;
}
