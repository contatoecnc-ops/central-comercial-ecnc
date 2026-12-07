import { CampanhaLeitor } from "@/components/divulgacao/Leitor";
import { requireProfile } from "@/lib/auth";

export default async function AnalistaCampanhaPage({ params }: { params: { id: string } }) {
  await requireProfile("analista");
  return <CampanhaLeitor id={params.id} base="/analista/divulgacao" papel="Analista" registrar={false} />;
}
