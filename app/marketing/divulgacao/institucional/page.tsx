import { GestaoInstitucional } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function MarketingInstitucionalPage({ searchParams }: { searchParams: { aba?: string } }) {
  await requireProfile("marketing");
  return <GestaoInstitucional base="/marketing/divulgacao" papel="Marketing" aba={searchParams.aba} />;
}
