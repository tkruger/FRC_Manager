"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { plainArgs } from "@/lib/action-args";

/** The app tour was finished or skipped — don't offer it again (on any device) */
export async function markTourSeenAction(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;
  await prisma.user.update({ where: { id: session.user.id }, data: { tourSeenAt: new Date() } });
}

/** Hide (or bring back) the Getting started banner on Home, for the signed-in person on every device */
export async function setSetupHiddenAction(hidden: boolean): Promise<void> {
  plainArgs(hidden);
  const session = await auth();
  if (!session?.user?.id) return;
  await prisma.user.update({ where: { id: session.user.id }, data: { setupHiddenAt: hidden === true ? new Date() : null } });
  revalidatePath("/dashboard");
}
