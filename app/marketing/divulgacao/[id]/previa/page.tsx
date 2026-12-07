import { GestaoPrevia } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function MarketingPreviaPage({ params }: { params: { id: string } }) {
  await requireProfile("marketing");
  return <GestaoPrevia id={params.id} base="/marketing/divulgacao" papel="Marketing" />;
}
