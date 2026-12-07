import { GestaoCampanha } from "@/components/divulgacao/Gestao";
import { requireProfile } from "@/lib/auth";

export default async function AdminCampanhaPage({ params, searchParams }: { params: { id: string }; searchParams: { aba?: string } }) {
  await requireProfile("admin");
  return <GestaoCampanha id={params.id} base="/admin/divulgacao" papel="Admin" aba={searchParams.aba} />;
}
