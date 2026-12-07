import { CampanhaLeitor } from "@/components/divulgacao/Leitor";
import { requireProfile } from "@/lib/auth";

export default async function VendedorCampanhaPage({ params }: { params: { id: string } }) {
  await requireProfile("vendedor");
  return <CampanhaLeitor id={params.id} base="/vendedor/divulgacao" papel="Vendedor" registrar />;
}
