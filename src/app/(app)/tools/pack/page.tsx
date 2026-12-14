import { redirect } from "next/navigation";

/** Packing moved to its own tab — old links and bookmarks land there */
export default function OldPackListPage() {
  redirect("/packing");
}
