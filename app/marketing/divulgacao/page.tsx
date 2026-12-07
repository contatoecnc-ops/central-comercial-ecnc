import { GestaoLista } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function MarketingDivulgacaoPage() {
  await requireProfile("marketing");
  return <GestaoLista base="/marketing/divulgacao" papel="Marketing" />;
}
