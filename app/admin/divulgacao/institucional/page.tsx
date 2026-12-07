import { GestaoInstitucional } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function AdminInstitucionalPage({ searchParams }: { searchParams: { aba?: string } }) {
  await requireProfile("admin");
  return <GestaoInstitucional base="/admin/divulgacao" papel="Admin" aba={searchParams.aba} />;
}
