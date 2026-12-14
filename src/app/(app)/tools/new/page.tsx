import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isViewOnly } from "@/lib/access/read-only";
import { loadGroupOptions } from "@/lib/tools/groups";
import { PageHeader } from "@/components/PageHeader";
import { NewToolForm } from "./NewToolForm";

// Add tools. ?group=<id> starts with that tool group picked (from its page).

export default async function NewToolPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const { group } = await searchParams;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  if (isViewOnly(session.user.roles)) redirect("/tools");

  // An archived group can be picked from its own page (adding tools brings it back)
  const { groups, subcategories } = await loadGroupOptions(prisma, session.user.teamId, { includeArchived: !!group });
  const preset = group ? groups.find((g) => g.id === group) : undefined;
  const options = groups.filter((g) => !g.archived || g.id === preset?.id);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Add tool"
        help="tools"
        breadcrumb={<>
          <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link>
          {preset && <><span className="mx-2">›</span><Link href={`/tools/groups/${preset.id}`} className="hover:text-(--color-primary)">{preset.name}</Link></>}
          <span className="mx-2">›</span><span className="text-(--color-text-primary)">Add tool</span>
        </>}
      />
      <div className="card">
        <NewToolForm groups={options} subcategories={subcategories} defaultGroupId={preset?.id} />
      </div>
    </div>
  );
}
