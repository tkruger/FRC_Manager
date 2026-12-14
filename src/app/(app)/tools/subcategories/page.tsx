import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { isViewOnly } from "@/lib/access/read-only";
import { canEditTools } from "@/lib/tools/folders";
import { SubcategoryManager } from "./SubcategoryManager";

// Tools → Sub-categories: the team's sub-categories of each tool folder (sub-folders in the list).
// Tool managers only, like inventory's.

export default async function ToolSubcategoriesPage() {
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  if (!canEditTools(session.user.roles) || isViewOnly(session.user.roles)) redirect("/tools");

  const subs = await prisma.toolSubcategory.findMany({
    where:   { teamId: session.user.teamId },
    select:  { id: true, toolType: true, name: true, _count: { select: { groups: { where: { archived: false } } } } },
    orderBy: { name: "asc" },
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Sub-categories"
        help="tools"
        breadcrumb={<><Link href="/tools" className="hover:text-(--color-primary)">Tools</Link><span className="mx-2">›</span>Sub-categories</>}
        subtitle="Sub-folders inside each tool folder — e.g. Hex keys, Wrenches and Screwdrivers under Hand tools. A tool group doesn't need one."
      />
      <SubcategoryManager subcategories={subs.map((s) => ({ id: s.id, toolType: s.toolType, name: s.name, groups: s._count.groups }))} />
    </div>
  );
}
