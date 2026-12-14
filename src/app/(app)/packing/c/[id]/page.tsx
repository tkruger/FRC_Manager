import { ContainerPage } from "@/components/packing/ContainerPage";

// A container that goes to competitions (Red toolbox, Tote 2): its drawers, what lives in each,
// and what's packed there. The same page as /tools/locations/[id], under Packing.

export default async function PackingContainerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContainerPage id={id} from="packing" />;
}
