import Link from "next/link";
import { redirect } from "next/navigation";
import { headMentor } from "@/lib/data-transfer/access";
import { prisma } from "@/lib/prisma";
import { isTwoFactorOn } from "@/lib/security/two-factor";
import { PageHeader } from "@/components/PageHeader";
import { DownloadTeamData } from "./DownloadTeamData";

export const dynamic = "force-dynamic";

/** Head Mentors: a copy of everything the team has, to keep */
export default async function ExportTeamDataPage() {
  const hm = await headMentor();
  if (!hm) redirect("/dashboard");
  const [photos, receipts, twoFactor] = await Promise.all([
    prisma.storedPhoto.aggregate({ where: { teamId: hm.teamId }, _count: { _all: true }, _sum: { size: true } }),
    prisma.expenseReceipt.aggregate({ where: { teamId: hm.teamId, claimId: { not: null } }, _count: { _all: true }, _sum: { size: true } }),
    isTwoFactorOn(hm.userId),
  ]);
  const mb = ((photos._sum.size ?? 0) + (receipts._sum.size ?? 0)) / 1_048_576;
  const count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader title="Download team data" subtitle="A copy of everything your team has in FRC Manager, as one zip file. Nothing here changes." />
      <section className="card space-y-4">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-(--color-text-primary)">
          <li><b>Spreadsheets</b> (CSV) of every season&apos;s tasks, projects, meetings, orders, budget, expense claims, inventory, tools and checkouts, packing, robots, safety reports, certifications, members and change history</li>
          <li><b>Photos and receipts</b>: {count(photos._count._all, "photo")} and {count(receipts._count._all, "receipt")}{mb >= 1 ? `, about ${Math.round(mb).toLocaleString("en-US")} MB` : ""}</li>
        </ul>
        <p className="rounded-md bg-(--color-warning)/10 px-3 py-2.5 text-small text-(--color-text-primary)">
          The file has names, email addresses, phone numbers, safety reports and expense claims in it, many about students. Keep it
          somewhere only the people who need it can open. Passwords and integration keys aren&apos;t included.
        </p>
        <DownloadTeamData twoFactor={twoFactor} />
        {!twoFactor && (
          <p className="text-small text-(--color-text-secondary)">
            Anyone who gets into your account could download this. <Link href="/settings/profile#two-factor" className="text-(--color-secondary) hover:underline">Turn on two-factor authentication</Link> and it asks for a code first.
          </p>
        )}
        <p className="text-small text-(--color-text-secondary)">Best on a computer. With lots of photos it can take a minute or two. Your team can download it once a day.</p>
      </section>
    </div>
  );
}
