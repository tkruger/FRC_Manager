import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadChecklistDoc } from "@/lib/packing-checklist-server";
import { CHECKLIST_LINK } from "@/lib/packing-checklist-link";
import { verifySignedToken } from "@/lib/signed-link";
import { ChecklistPdf } from "@/components/packing/ChecklistPdf";

// The packing checklist as a PDF: blank, or ticked for a packing session. The home-screen app on
// an iPhone can't print a page, so Print checklist opens this there instead.
//   ?session=<id>      a packing session's checklist (left out: the blank one)
//   ?token=<signed>    either, without a login — the Safari window the iPhone app opens it in
//                      isn't signed in (createChecklistLinkAction)

async function caller(params: URLSearchParams): Promise<{ teamId: string; sessionId: string | null } | null> {
  const token = params.get("token");
  if (token) {
    const data = verifySignedToken(CHECKLIST_LINK, token);
    if (!data || typeof data.userId !== "string" || typeof data.teamId !== "string") return null;
    // The token says who asked; make sure they're still an active member of that team
    const user = await prisma.user.findFirst({
      where:  { id: data.userId, teamId: data.teamId, status: "ACTIVE", team: { status: "ACTIVE" } },
      select: { id: true },
    });
    if (!user) return null;
    return { teamId: data.teamId, sessionId: typeof data.session === "string" ? data.session : null };
  }
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return { teamId: session.user.teamId, sessionId: params.get("session") };
}

export async function GET(req: NextRequest) {
  const c = await caller(req.nextUrl.searchParams);
  if (!c) {
    return new NextResponse("This checklist link has expired or isn't valid. Go back to FRC Manager and tap Print checklist again.", {
      status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const doc = await loadChecklistDoc(prisma, c.teamId, c.sessionId);
  if (!doc) return new NextResponse("Not found", { status: 404 });

  const pdf = await renderToBuffer(
    <ChecklistPdf title={doc.title} subtitle={doc.subtitle} checklist={doc.checklist} showState={doc.showState} extras={doc.extras} />,
  );
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type":        "application/pdf",
      "Content-Disposition": `inline; filename="${doc.slug}.pdf"`,
      "Cache-Control":       "private, no-store",
    },
  });
}
