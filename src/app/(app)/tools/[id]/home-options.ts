"use server";

// The team's locations as full names (Red toolbox, Red toolbox › Drawer 1, …), for the home
// location suggestions on Add tool and Edit tool.

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { locationPath } from "@/lib/locations";
import { loadLocationTree } from "@/lib/locations-server";

export async function homeLocationOptionsAction(): Promise<string[]> {
  const session = await auth();
  if (!session?.user?.teamId) return [];
  const tree = await loadLocationTree(prisma, session.user.teamId);
  return tree.flatMap((top) => [top.name, ...top.children.map((c) => locationPath({ name: c.name, parent: top }))]);
}
