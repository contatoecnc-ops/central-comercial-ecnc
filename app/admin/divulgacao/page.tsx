import { GestaoLista } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function AdminDivulgacaoPage() {
  await requireProfile("admin");
  return <GestaoLista base="/admin/divulgacao" papel="Admin" />;
}
