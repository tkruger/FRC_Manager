"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { plainArgs } from "@/lib/action-args";
import { canEditTools, SUGGESTED_TOOL_SUBCATEGORIES, TOOL_TYPE_VALUES, type ToolTypeValue } from "@/lib/tools/folders";

// Tools → Sub-categories: the team's sub-categories of each tool folder (Hex keys, Wrenches, …
// under Hand tools). Tool managers set them up.

type Result = { success: boolean; error?: string };

const Name = z.string().trim().min(1, "Give it a name.").max(60, "Keep the name under 60 characters.");
const DENIED: Result = { success: false, error: "Only tool managers can change sub-categories." };

async function manager() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  if (!canEditTools(session.user.roles)) return null;
  return session.user.teamId;
}

const done = (): Result => {
  revalidatePath("/tools", "layout");
  return { success: true };
};

/** Same name in the same folder, ignoring case */
async function taken(teamId: string, toolType: ToolTypeValue, name: string, except?: string) {
  return !!(await prisma.toolSubcategory.findFirst({
    where: { teamId, toolType, name: { equals: name, mode: "insensitive" }, ...(except ? { id: { not: except } } : {}) },
    select: { id: true },
  }));
}

export async function addToolSubcategoryAction(toolType: string, name: string): Promise<Result & { id?: string }> {
  plainArgs(toolType, name);
  const teamId = await manager();
  if (!teamId) return DENIED;
  const type = z.enum(TOOL_TYPE_VALUES).safeParse(toolType);
  const n = Name.safeParse(name);
  if (!type.success) return { success: false, error: "That isn't a tool folder." };
  if (!n.success) return { success: false, error: n.error.issues[0].message };
  if (await taken(teamId, type.data, n.data)) return { success: false, error: `There's already a ${n.data} sub-category there.` };
  const sub = await prisma.toolSubcategory.create({ data: { teamId, toolType: type.data, name: n.data }, select: { id: true } });
  return { ...done(), id: sub.id };
}

export async function renameToolSubcategoryAction(id: string, name: string): Promise<Result> {
  plainArgs(id, name);
  const teamId = await manager();
  if (!teamId) return DENIED;
  const n = Name.safeParse(name);
  if (!n.success) return { success: false, error: n.error.issues[0].message };
  const sub = await prisma.toolSubcategory.findFirst({ where: { id, teamId }, select: { toolType: true } });
  if (!sub) return { success: false, error: "That sub-category is gone." };
  if (await taken(teamId, sub.toolType as ToolTypeValue, n.data, id)) return { success: false, error: `There's already a ${n.data} sub-category there.` };
  await prisma.toolSubcategory.update({ where: { id }, data: { name: n.data } });
  return done();
}

/** Remove a sub-category. Its tools stay in the folder, without a sub-category. */
export async function deleteToolSubcategoryAction(id: string): Promise<Result> {
  plainArgs(id);
  const teamId = await manager();
  if (!teamId) return DENIED;
  const res = await prisma.toolSubcategory.deleteMany({ where: { id, teamId } });
  if (!res.count) return { success: false, error: "That sub-category is gone." };
  return done();
}

/** Add the suggested sub-categories a folder doesn't have yet */
export async function addSuggestedToolSubcategoriesAction(toolType: string): Promise<Result & { added?: number }> {
  plainArgs(toolType);
  const teamId = await manager();
  if (!teamId) return DENIED;
  const type = z.enum(TOOL_TYPE_VALUES).safeParse(toolType);
  if (!type.success) return { success: false, error: "That isn't a tool folder." };
  const have = new Set((await prisma.toolSubcategory.findMany({ where: { teamId, toolType: type.data }, select: { name: true } })).map((s) => s.name.toLowerCase()));
  const add = (SUGGESTED_TOOL_SUBCATEGORIES[type.data] ?? []).filter((n) => !have.has(n.toLowerCase()));
  if (add.length) await prisma.toolSubcategory.createMany({ data: add.map((name) => ({ teamId, toolType: type.data, name })), skipDuplicates: true });
  return { ...done(), added: add.length };
}
