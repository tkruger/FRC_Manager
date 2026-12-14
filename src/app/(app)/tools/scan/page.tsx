import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { locationPath } from "@/lib/locations";
import { loadLocationTree } from "@/lib/locations-server";
import { ScanClient } from "./ScanClient";

export default async function ToolScanPage() {
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");

  // Places A–Z, each followed by its drawers or sections, by full name (Red toolbox › Drawer 2)
  const tree = await loadLocationTree(prisma, session.user.teamId);
  const locations = tree.flatMap((top) => [
    { id: top.id, name: top.name, code: top.code },
    ...top.children.map((c) => ({ id: c.id, name: locationPath({ name: c.name, parent: top }), code: c.code })),
  ]);

  return (
    <div className="max-w-md mx-auto px-4 py-8 space-y-6">
      <div>
        <nav className="text-small text-(--color-text-secondary) mb-1">
          <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link>
          <span className="mx-2">›</span>Scan
        </nav>
        <h1 className="text-h1 text-(--color-text-primary)">Scan</h1>
        <p className="text-body text-(--color-text-secondary) mt-1">
          Point your camera at a tool&apos;s barcode to check it out, return it or move it, or at a location&apos;s
          (a shelf, toolbox, drawer or tote) to see what lives there and put tools away. An inventory label (INV-0001)
          opens that stock.
        </p>
      </div>
      <ScanClient locations={locations} />
    </div>
  );
}
