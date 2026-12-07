import { GestaoCampanha } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function MarketingCampanhaPage({ params, searchParams }: { params: { id: string }; searchParams: { aba?: string } }) {
  await requireProfile("marketing");
  return <GestaoCampanha id={params.id} base="/marketing/divulgacao" papel="Marketing" aba={searchParams.aba} />;
}
