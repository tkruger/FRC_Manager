import { ContainerPage } from "@/components/packing/ContainerPage";

// A place in the shop (Shelf A, the hand tool cabinet): its drawers or sections and the tools that
// live there. The same page as /packing/c/[id], under Tools › Locations.

export default async function ToolLocationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContainerPage id={id} from="tools" />;
}
