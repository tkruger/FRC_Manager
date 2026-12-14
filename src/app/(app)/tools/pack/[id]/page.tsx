import { redirect } from "next/navigation";

/** Packing moved to its own tab — old links and bookmarks land there */
export default async function OldPackSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/packing/${encodeURIComponent(id)}`);
}
