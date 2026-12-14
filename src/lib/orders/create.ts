// Creating orders. Server-only — used by the order form, inventory "Order" buttons
// and Discord /order request, so every path assigns item IDs and queue entries the same way.

import { prisma } from "@/lib/prisma";
import type { BudgetCategoryType, ItemDestination, RequestPriority, SubTeam } from "@/generated/prisma";
import { budgetCategoryForItem } from "@/lib/budget-categories";
import { startWorkflow, describeRequestState, type Actor } from "@/lib/workflow/engine";
import { highestImportance, type Importance } from "./constants";

export interface NewItem {
  name:        string;
  vendorName?: string | null;
  partNumber?: string | null;   // vendor part number
  link?:       string | null;
  unitCost?:   number | null;
  quantity:    number;
  subTeam?:    SubTeam | null;
  importance?: Importance;
  reasoning?:  string | null;
  notes?:      string | null;
  /** Restocks this inventory item when it arrives */
  baseItemId?: string | null;
  /** Charge this item to a different budget category than the order's */
  budgetCategory?: BudgetCategoryType | null;
  /** Where it goes when it arrives. Unset: inventory when it restocks an inventory item, tools when
   *  it names a tool group, else nowhere */
  destination?: ItemDestination | null;
  /** Tools: the tool group its units join when it arrives (unset: found by name, or a new group) */
  toolGroupId?: string | null;
}

/** The team's tool groups among these ids (items can only point at their own team's groups) */
export async function teamToolGroups(teamId: string, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (wanted.length === 0) return new Map();
  const groups = await prisma.toolGroup.findMany({ where: { id: { in: wanted }, teamId }, select: { id: true, name: true } });
  return new Map(groups.map((g) => [g.id, g.name]));
}

export type CreateOrderResult =
  | { success: true; requestId: string; stage: string }
  | { success: false; error: string };

export async function createOrder(input: {
  actor:    Actor;
  seasonId: string;
  name:     string;
  items:    NewItem[];
  /**
   * The order's budget category (items without their own count toward it). The order form
   * always sends one; other paths (inventory buttons, Discord) leave it to be worked out
   * from the linked inventory items, falling back to Other.
   */
  budgetCategory?: BudgetCategoryType | null;
}): Promise<CreateOrderResult> {
  const { actor, seasonId, name } = input;
  const items = input.items.filter((i) => i.name.trim() && i.quantity > 0);
  if (items.length === 0) return { success: false, error: "Add at least one item." };

  // Only link items to inventory items that belong to this season
  const requestedItemIds = [...new Set(items.map((i) => i.baseItemId).filter((id): id is string => !!id))];
  const validItemIds = new Set(
    requestedItemIds.length === 0 ? [] : (await prisma.baseInventoryItem.findMany({
      where:  { id: { in: requestedItemIds }, seasonId, archived: false },
      select: { id: true },
    })).map((b) => b.id)
  );

  // Don't raise a second order for an inventory item that's already on its way
  if (validItemIds.size > 0) {
    const onOrder = await prisma.reorderRequest.findFirst({
      where: {
        baseItemId:      { in: [...validItemIds] },
        purchaseRequest: { status: { in: ["SUBMITTED", "APPROVED", "ORDERED", "PARTIAL_RECEIVED"] } },
      },
      select: { baseItem: { select: { name: true } }, purchaseRequest: { select: { title: true } } },
    });
    if (onOrder) {
      return {
        success: false,
        error: `${onOrder.baseItem.name} is already on an open order ("${onOrder.purchaseRequest?.title}"). Find it in the order queue.`,
      };
    }
  }

  // Budget category: as given, else what the linked inventory items suggest, else Other
  let budgetCategory = input.budgetCategory ?? null;
  if (!budgetCategory && validItemIds.size > 0) {
    const linked = await prisma.baseInventoryItem.findMany({ where: { id: { in: [...validItemIds] } }, select: { category: true } });
    budgetCategory = linked.map((b) => budgetCategoryForItem(b.category)).find(Boolean) ?? null;
  }
  budgetCategory ??= "OTHER";

  // Tool groups picked for tools items (one that's gone since is left to be found by name)
  const toolGroups = await teamToolGroups(actor.teamId, items.map((i) => i.toolGroupId));
  const destinationOf = (i: NewItem): ItemDestination =>
    i.destination ?? (i.baseItemId && validItemIds.has(i.baseItemId) ? "INVENTORY" : i.toolGroupId && toolGroups.has(i.toolGroupId) ? "TOOLS" : "NONE");

  const importance = items.map((i) => i.importance ?? "ROUTINE");
  const subTeams   = [...new Set(items.map((i) => i.subTeam ?? null))];
  const total      = items.reduce((sum, i) => sum + (i.unitCost ?? 0) * i.quantity, 0);

  const request = await prisma.purchaseRequest.create({
    data: {
      seasonId,
      title:          name.trim(),
      requestedById:  actor.id,
      // Order-level fields drive workflow conditions and reminders
      priority:       highestImportance(importance) as RequestPriority,
      subTeam:        subTeams.length === 1 ? subTeams[0] : null,
      justification:  items.length === 1 ? items[0].reasoning ?? null : null,
      estimatedTotal: total,
      budgetCategory,
      status:         "SUBMITTED",
      lineItems: {
        // No item IDs yet — they're drafts until the order is approved (see numbers.ts)
        create: items.map((i) => ({
          destination:      destinationOf(i),
          toolGroupId:      destinationOf(i) === "TOOLS" && i.toolGroupId && toolGroups.has(i.toolGroupId) ? i.toolGroupId : null,
          name:             i.name.trim(),
          vendorName:       i.vendorName?.trim() || null,
          partNumber:       i.partNumber?.trim() || null,
          vendorProductUrl: i.link?.trim() || null,
          unitCost:         i.unitCost ?? null,
          quantity:         i.quantity,
          lineTotal:        i.unitCost != null ? i.unitCost * i.quantity : null,
          subTeam:          i.subTeam ?? null,
          importance:       (i.importance ?? "ROUTINE") as RequestPriority,
          reasoning:        i.reasoning?.trim() || null,
          notes:            i.notes?.trim() || null,
          baseItemId:       i.baseItemId && validItemIds.has(i.baseItemId) ? i.baseItemId : null,
          // Only stored when it differs from the order's
          budgetCategory:   i.budgetCategory && i.budgetCategory !== budgetCategory ? i.budgetCategory : null,
        })),
      },
    },
  });

  // Every linked inventory item shows in the order queue until it arrives
  for (const itemId of validItemIds) {
    const qty = items.filter((i) => i.baseItemId === itemId).reduce((n, i) => n + i.quantity, 0);
    const open = await prisma.reorderRequest.findFirst({
      where:   { baseItemId: itemId, status: "PENDING", purchaseRequestId: null },
      orderBy: { createdAt: "asc" },
      select:  { id: true },
    });
    if (open) {
      await prisma.reorderRequest.update({ where: { id: open.id }, data: { purchaseRequestId: request.id, requestedQty: qty } });
    } else {
      await prisma.reorderRequest.create({ data: { baseItemId: itemId, requestedQty: qty, purchaseRequestId: request.id } });
    }
  }

  // Approval steps, notifications; once approved, items move to "To order"
  await startWorkflow(request.id, actor);

  return { success: true, requestId: request.id, stage: await describeRequestState(request.id) };
}
