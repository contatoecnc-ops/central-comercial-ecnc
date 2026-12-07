import { GestaoPrevia } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function AdminPreviaPage({ params }: { params: { id: string } }) {
  await requireProfile("admin");
  return <GestaoPrevia id={params.id} base="/admin/divulgacao" papel="Admin" />;
}
