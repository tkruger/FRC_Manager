"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { Actor } from "@/lib/workflow/engine";
import { createOrder } from "@/lib/orders/create";
import { editOrder } from "@/lib/orders/edit";
import { addTracking, setItemStatus, markArrived, toOrderCsv } from "@/lib/orders/items";
import { lookupProduct, type ProductInfo } from "@/lib/orders/lookup";
import { applyOrderPrices, checkOrderPrices, type PriceCheck } from "@/lib/orders/prices";
import { DESTINATIONS, ORDER_ADMIN_ROLES, STATUS_OVERRIDE_ROLES } from "@/lib/orders/constants";
import { createExportToken } from "@/lib/orders/export-token";
import { syncOrderSpend, canSetOrderBudget } from "@/lib/orders/spend";
import { definitionFor, canEditOrder } from "@/lib/workflow/engine";
import { BUDGET_CATEGORY_LABELS } from "@/lib/budget-categories";
import { ORDER_BUDGET_CATEGORIES } from "@/lib/budget-categories";
import type { BudgetCategoryType } from "@/generated/prisma";
import { issueMessage, optionalWebUrl } from "@/lib/validation";
import { editableDrafts } from "@/lib/orders/drafts";
import { notifyUsers } from "@/lib/notify/deliver";
import { rateLimit, rateLimitAll } from "@/lib/security/rate-limit";
import { isViewOnly } from "@/lib/access/read-only";
import { plainArgs, plainObject, plainObjects } from "@/lib/action-args";

const CATEGORIES = ORDER_BUDGET_CATEGORIES as [BudgetCategoryType, ...BudgetCategoryType[]];
/** An order's budget category (required) */
const OrderBudgetCategory = z.enum(CATEGORIES, { error: "Choose a budget category for the order." });
/** An item's own budget category (optional) */
const BudgetCategory = z.enum(CATEGORIES);

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function actor(): Promise<Actor | null> {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return { id: session.user.id, name: session.user.name, roles: session.user.roles, teamId: session.user.teamId };
}

function refresh(requestIds: string[] = []) {
  revalidatePath("/procurement", "layout");
  revalidatePath("/inventory");
  revalidatePath("/tools");
  revalidatePath("/budget");
  for (const id of requestIds) revalidatePath(`/procurement/requests/${id}`);
}

// ── New order ────────────────────────────────────────────────────────────────

const ItemSchema = z.object({
  name:       z.string().trim().max(300).min(1, "Every item needs a name.").max(200),
  vendorName: z.string().trim().max(300).max(120).optional(),
  partNumber: z.string().trim().max(300).max(120).optional(),
  link:       optionalWebUrl("Item links need to be web addresses (https://…)."),
  unitCost:   z.number().min(0).max(1_000_000).nullable().optional(),
  quantity:   z.number().positive("Quantity must be more than 0.").max(100_000),
  subTeam:    z.enum(["MECHANICAL", "ELECTRICAL", "PROGRAMMING", "DRIVE_TEAM", "STRATEGY", "DESIGN", "OUTREACH", "OPERATIONS"]).nullable().optional(),
  importance: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]).default("ROUTINE"),
  reasoning:  z.string().trim().max(5000).max(2000).optional(),
  notes:      z.string().trim().max(5000).max(2000).optional(),
  /** Charge this item to another budget category than the order's */
  budgetCategory: BudgetCategory.nullable().optional(),
  /** Where it goes when it arrives */
  destination: z.enum(DESTINATIONS).optional(),
  /** Tools: the tool group its units join (none: found by name, or a new group) */
  toolGroupId: z.string().max(300).nullable().optional(),
});

const OrderSchema = z.object({
  name:    z.string().trim().max(300).min(1, "Give the order a name.").max(120),
  budgetCategory: OrderBudgetCategory,
  items:   z.array(ItemSchema).min(1, "Add at least one item.").max(100),
  /** Submitting a saved draft removes it */
  draftId: z.string().max(300).nullable().optional(),
});

/** Field names in order errors: "Item 2 (“Swerve module”): Link" */
const ITEM_FIELDS: Record<string, string> = {
  name: "Name", vendorName: "Vendor", partNumber: "Part number", link: "Link", unitCost: "Unit cost",
  quantity: "Quantity", subTeam: "Sub-team", importance: "Importance", reasoning: "Reasoning", notes: "Notes",
  budgetCategory: "Budget category", destination: "When it arrives", toolGroupId: "Tool group",
};
function orderLabel(input: unknown) {
  return (path: PropertyKey[]): string | null => {
    if (path[0] === "items" && typeof path[1] === "number") {
      const item = (input as { items?: { name?: unknown }[] } | null)?.items?.[path[1]];
      const itemName = typeof item?.name === "string" && item.name.trim() ? ` (“${item.name.trim().slice(0, 40)}”)` : "";
      return `Item ${path[1] + 1}${itemName}: ${ITEM_FIELDS[String(path[2])] ?? "This field"}`;
    }
    if (path[0] === "name") return "Order name";
    if (path[0] === "budgetCategory") return "Budget category";
    return null;
  };
}

export async function createOrderAction(input: unknown): Promise<Result<{ requestId: string; stage: string }>> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };

  const parsed = OrderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error, orderLabel(input)) };

  const season = await prisma.season.findFirst({ where: { teamId: who.teamId, isActive: true }, select: { id: true } });
  if (!season) return { success: false, error: "No active season. Set up a season first." };

  const res = await createOrder({ actor: who, seasonId: season.id, name: parsed.data.name, items: parsed.data.items, budgetCategory: parsed.data.budgetCategory });
  if (res.success) {
    // Submitting a draft (by its maker or a collaborator) uses it up
    if (parsed.data.draftId) await prisma.orderDraft.deleteMany({ where: { id: parsed.data.draftId, teamId: who.teamId, ...editableDrafts(who.id) } });
    refresh([res.requestId]);
  }
  return res;
}

// ── Drafts ──────────────────────────────────────────────────────────────────

// Drafts hold the form as typed, so fields are loose strings; they're checked on submit
const DraftSchema = z.object({
  draftId: z.string().max(300).nullable().optional(),
  name:    z.string().max(120),
  budgetCategory: BudgetCategory.nullable().optional(),
  items:   z.array(z.object({
    link: z.string().max(2000), vendorName: z.string().max(120), name: z.string().max(200), partNumber: z.string().max(120),
    unitCost: z.string().max(20), quantity: z.string().max(20), subTeam: z.string().max(40), importance: z.string().max(20),
    reasoning: z.string().max(2000), notes: z.string().max(2000),
    budgetCategory: z.string().max(40).optional(),
    destination: z.string().max(20).optional(),
    /** Older drafts don't have it */
    toolGroupId: z.string().max(300).optional(),
  })).max(100),
});

/** Save an in-progress order. Creates it the first time; after that its maker and collaborators save it. */
export async function saveOrderDraftAction(input: unknown): Promise<Result<{ draftId: string }>> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  const parsed = DraftSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Couldn't save this draft." };

  const { draftId, items } = parsed.data;
  const budgetCategory = parsed.data.budgetCategory ?? null;
  const name = parsed.data.name.trim() || "Untitled order";
  if (draftId) {
    const updated = await prisma.orderDraft.updateMany({ where: { id: draftId, teamId: who.teamId, ...editableDrafts(who.id) }, data: { name, items, budgetCategory, lastEditedById: who.id } });
    if (updated.count === 1) { revalidatePath("/procurement"); return { success: true, draftId }; }
    // Deleted meanwhile (or not one this person may edit) — save as a new draft instead
  }
  const created = await prisma.orderDraft.create({ data: { teamId: who.teamId, userId: who.id, name, items, budgetCategory, lastEditedById: who.id } });
  revalidatePath("/procurement");
  return { success: true, draftId: created.id };
}

const SplitSchema = DraftSchema.extend({
  /** The items being split off into a new draft (the rest stay in `items`) */
  moved:   DraftSchema.shape.items,
  newName: z.string().max(120),
});

/**
 * Split some items off an in-progress order into a draft of their own. Saves what's left
 * (creating the draft if it wasn't saved yet) and the new draft together. The new draft is
 * the splitter's, shared with the same people as the one it came from.
 */
export async function splitOrderDraftAction(input: unknown): Promise<Result<{ draftId: string; newDraftId: string; newName: string }>> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (isViewOnly(who.roles)) return { success: false, error: "You can't change orders." };
  const parsed = SplitSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Couldn't split this order." };

  const { draftId, items, moved } = parsed.data;
  const hasContent = (i: { name: string; link: string }) => !!(i.name.trim() || i.link.trim());
  if (!moved.some(hasContent)) return { success: false, error: "Pick the items to split off." };
  if (!items.some(hasContent)) return { success: false, error: "Leave at least one item on this order." };

  const budgetCategory = parsed.data.budgetCategory ?? null;
  const name = parsed.data.name.trim() || "Untitled order";
  const newName = parsed.data.newName.trim() || `${name} (split)`;

  const existing = draftId
    ? await prisma.orderDraft.findFirst({
        where:  { id: draftId, teamId: who.teamId, ...editableDrafts(who.id) },
        select: { id: true, userId: true, collaborators: { select: { userId: true } } },
      })
    : null;
  if (draftId && !existing) return { success: false, error: "That draft is gone, or you can't change it. Save it as a new draft first." };

  // Everyone who could work on the original can work on the split-off part
  const sharedWith = existing
    ? [...new Set([existing.userId, ...existing.collaborators.map((c) => c.userId)])].filter((id) => id !== who.id)
    : [];

  const [kept, created] = await prisma.$transaction([
    existing
      ? prisma.orderDraft.update({ where: { id: existing.id }, data: { name, items, budgetCategory, lastEditedById: who.id }, select: { id: true } })
      : prisma.orderDraft.create({ data: { teamId: who.teamId, userId: who.id, name, items, budgetCategory, lastEditedById: who.id }, select: { id: true } }),
    prisma.orderDraft.create({
      data: {
        teamId: who.teamId, userId: who.id, name: newName, items: moved, budgetCategory, lastEditedById: who.id,
        collaborators: sharedWith.length ? { create: sharedWith.map((userId) => ({ userId })) } : undefined,
      },
      select: { id: true },
    }),
  ]);
  revalidatePath("/procurement");
  return { success: true, draftId: kept.id, newDraftId: created.id, newName };
}

/** Invite a teammate to work on your draft (its maker only) */
export async function inviteDraftCollaboratorAction(draftId: string, userId: string): Promise<Result> {
  plainArgs(draftId, userId);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  const draft = await prisma.orderDraft.findFirst({ where: { id: draftId, teamId: who.teamId }, select: { id: true, name: true, userId: true } });
  if (!draft) return { success: false, error: "That draft is gone." };
  if (draft.userId !== who.id) return { success: false, error: "Only the person who started the draft can invite people." };
  if (userId === who.id) return { success: false, error: "That's you." };
  const person = await prisma.user.findFirst({ where: { id: userId, teamId: who.teamId, status: "ACTIVE" }, select: { id: true, name: true } });
  if (!person) return { success: false, error: "That person isn't on the team." };
  await prisma.orderDraftCollaborator.upsert({ where: { draftId_userId: { draftId, userId } }, create: { draftId, userId }, update: {} });
  await notifyUsers([userId], {
    topic: "purchase.draft_invites",
    type:  "ORDER_DRAFT_INVITE",
    title: `${who.name ?? "Someone"} invited you to the order draft "${draft.name}"`,
    body:  "Add items, edit it and submit it when it's ready.",
    url:   `/procurement/requests/new?draft=${draftId}`,
    tag:   `draft-invite-${draftId}`,
  }).catch((e) => console.error("[orders] draft invite notification:", e));
  revalidatePath("/procurement");
  revalidatePath("/procurement/requests/new");
  return { success: true };
}

/** Take someone off a draft — its maker can remove anyone; a collaborator can leave */
export async function removeDraftCollaboratorAction(draftId: string, userId: string): Promise<Result> {
  plainArgs(draftId, userId);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  const draft = await prisma.orderDraft.findFirst({ where: { id: draftId, teamId: who.teamId }, select: { userId: true } });
  if (!draft) return { success: false, error: "That draft is gone." };
  if (draft.userId !== who.id && userId !== who.id) return { success: false, error: "Only the person who started the draft can remove people." };
  await prisma.orderDraftCollaborator.deleteMany({ where: { draftId, userId } });
  revalidatePath("/procurement");
  revalidatePath("/procurement/requests/new");
  return { success: true };
}

export async function deleteOrderDraftAction(draftId: string): Promise<Result> {
  plainArgs(draftId);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  await prisma.orderDraft.deleteMany({ where: { id: draftId, userId: who.id } });
  revalidatePath("/procurement");
  return { success: true };
}

// ── Edit order ──────────────────────────────────────────────────────────────

const EditOrderSchema = z.object({
  requestId: z.string().max(300).min(1),
  budgetCategory: OrderBudgetCategory,
  name:      z.string().trim().max(300).min(1, "Give the order a name.").max(120),
  // Arrived items aren't sent (they're locked), so an order may come back with none here
  items:     z.array(ItemSchema.extend({ id: z.string().optional() })).max(100),
  /** A denied or canceled order: save the fixes and send it for approval again */
  resubmit:  z.boolean().optional(),
});

/** Anyone who can approve or order this order (and Head Mentors) — checked in editOrder. With
 *  `resubmit`, a denied or canceled order is fixed and sent for approval again (its requester too). */
export async function editOrderAction(input: unknown): Promise<Result> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };

  const parsed = EditOrderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error, orderLabel(input)) };

  const res = await editOrder({ actor: who, ...parsed.data });
  if (res.success) refresh([parsed.data.requestId]);
  return res;
}

export async function lookupProductAction(url: string): Promise<Result<{ product: ProductInfo }>> {
  plainArgs(url);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (typeof url !== "string" || url.length > 2000) return { success: false, error: "That doesn't look like a link." };
  try {
    new URL(url);
  } catch {
    return { success: false, error: "That doesn't look like a link." };
  }
  // Each Fill makes the server fetch another site's pages: keep it to what a person filling in
  // an order needs, so nobody can use the app to hammer a store (or get the app blocked by one)
  if (!await rateLimitAll([[`lookup:user:${who.id}`, 60, 10 * 60], [`lookup:team:${who.teamId}`, 300, 60 * 60]])) {
    return { success: false, error: "That's a lot of Fills in a short time. Wait a few minutes, then try again." };
  }
  try {
    return { success: true, product: await lookupProduct(url, { teamId: who.teamId }) };
  } catch {
    return { success: false, error: "Couldn't read that page — fill the details in by hand." };
  }
}

// ── Prices ─────────────────────────────────────────────────────────────────

/** Buyer and captains: look up the current price of each item still to be ordered */
export async function checkOrderPricesAction(requestId: string): Promise<Result<{ items: PriceCheck[] }>> {
  plainArgs(requestId);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => ORDER_ADMIN_ROLES.includes(r))) return { success: false, error: "Only the Buyer or captains can check prices." };
  // Up to 50 store pages each time
  if (!await rateLimit(`pricecheck:team:${who.teamId}`, 10, 60 * 60)) return { success: false, error: "Prices were checked a lot in the last hour. Try again later." };
  return checkOrderPrices(who.teamId, requestId);
}

/** Save the prices the Buyer accepted (history + everyone on the order is told) */
export async function applyOrderPricesAction(requestId: string, prices: { id: string; unitCost: number }[]): Promise<Result<{ count: number }>> {
  plainObjects(prices);
  plainArgs(requestId);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => ORDER_ADMIN_ROLES.includes(r))) return { success: false, error: "Only the Buyer or captains can change prices." };
  const parsed = z.array(z.object({ id: z.string().min(1), unitCost: z.number().min(0).max(1_000_000) })).min(1).max(100).safeParse(prices);
  if (!parsed.success) return { success: false, error: "Nothing to update." };
  const res = await applyOrderPrices(who, requestId, parsed.data);
  if (res.success) refresh([requestId]);
  return res;
}

// ── Item updates ─────────────────────────────────────────────────────────────

const Ids = z.array(z.string().min(1)).min(1).max(500);

async function requestIdsFor(itemIds: string[]) {
  return [...new Set((await prisma.purchaseLineItem.findMany({ where: { id: { in: itemIds } }, select: { requestId: true } })).map((i) => i.requestId))];
}

/** A tracking link or number for items that shipped together (they become Ordered) */
export async function addTrackingAction(itemIds: string[], url: string, label?: string): Promise<Result<{ count: number; number: string | null }>> {
  plainArgs(itemIds, url, label);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => ORDER_ADMIN_ROLES.includes(r))) return { success: false, error: "Only the Buyer or captains can add tracking." };
  if (!Ids.safeParse(itemIds).success) return { success: false, error: "Choose at least one item." };
  if (typeof url !== "string" || url.length > 2000 || (label != null && (typeof label !== "string" || label.length > 100))) {
    return { success: false, error: "That tracking link or label is too long." };
  }

  const res = await addTracking(who.teamId, who, itemIds, url, label);
  if (res.success) refresh(await requestIdsFor(itemIds));
  return res;
}

export async function setItemStatusAction(itemIds: string[], status: string): Promise<Result<{ count: number }>> {
  plainArgs(itemIds, status);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => STATUS_OVERRIDE_ROLES.includes(r))) return { success: false, error: "Only the Buyer or captains can change an item's status." };
  if (!Ids.safeParse(itemIds).success) return { success: false, error: "Choose at least one item." };
  const s = z.enum(["QUEUED", "TO_ORDER", "ORDERED", "ARRIVED"]).safeParse(status);
  if (!s.success) return { success: false, error: "Unknown status." };

  const res = await setItemStatus(who.teamId, who, itemIds, s.data);
  if (res.success) refresh(await requestIdsFor(itemIds));
  return res;
}

/** Anyone on the team can mark items arrived when the box shows up. */
export async function markArrivedAction(itemIds: string[]): Promise<Result<{ count: number }>> {
  plainArgs(itemIds);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!Ids.safeParse(itemIds).success) return { success: false, error: "Choose at least one item." };

  const res = await markArrived(who.teamId, who, itemIds);
  if (res.success) refresh(await requestIdsFor(itemIds));
  return res;
}

export async function exportToOrderCsvAction(opts: { itemIds?: string[]; onlyNew?: boolean }): Promise<Result<{ csv: string; count: number }>> {
  plainObject(opts);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => ORDER_ADMIN_ROLES.includes(r))) return { success: false, error: "Only the Buyer or captains can export orders." };

  const res = await toOrderCsv(who.teamId, { itemIds: opts.itemIds, onlyNew: opts.onlyNew, markExported: true });
  refresh();
  return { success: true, ...res };
}

/**
 * A short-lived link to a CSV export that works without a login — the iPhone
 * home-screen app opens it in Safari, which can download files.
 */
export async function createOrderExportLinkAction(scope: { order?: string; view?: string }): Promise<Result<{ path: string }>> {
  plainObject(scope);
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  // Orders aren't shown to view-only accounts (parents), so neither are their exports
  if (isViewOnly(who.roles)) return { success: false, error: "Your account can't export orders." };

  const view = z.enum(["open", "mine", "all"]).catch("open").parse(scope.view);
  if (scope.order) {
    const owned = await prisma.purchaseRequest.findFirst({
      where: { id: scope.order, season: { teamId: who.teamId } }, select: { id: true },
    });
    if (!owned) return { success: false, error: "Order not found." };
  }
  const token = createExportToken({ userId: who.id, teamId: who.teamId, ...(scope.order ? { order: scope.order } : { view }) });
  return { success: true, path: `/api/orders/csv?token=${encodeURIComponent(token)}` };
}

// ── Budget categories ──────────────────────────────────────────────────────

const OrderBudgetSchema = z.object({
  requestId:      z.string().min(1).max(64),
  budgetCategory: OrderBudgetCategory,
  /** Each item's own category, or null to use the order's */
  items: z.array(z.object({ id: z.string().min(1).max(64), budgetCategory: BudgetCategory.nullable() })).max(200),
});

/**
 * Change what an order (and each of its items) is charged to in the budget — at any stage,
 * so orders placed before categories existed can be fixed. Spend already in the budget is
 * re-split to match.
 */
export async function setOrderBudgetAction(input: unknown): Promise<Result> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  const parsed = OrderBudgetSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error, orderLabel(input)) };
  const { requestId, budgetCategory, items } = parsed.data;

  const order = await prisma.purchaseRequest.findFirst({
    where:  { id: requestId, season: { teamId: who.teamId } },
    select: {
      id: true, status: true, currentStepKey: true, workflowDefinitionId: true, requestedById: true, budgetCategory: true,
      lineItems: { select: { id: true, budgetCategory: true } },
    },
  });
  if (!order) return { success: false, error: "Order not found." };
  const def = await definitionFor(order.workflowDefinitionId);
  if (!canSetOrderBudget(who.roles, who.id, order, canEditOrder(def, order, who.roles))) {
    return { success: false, error: "Only whoever placed the order, its approvers, the Buyer, Team Leadership and Head Mentors can change its budget category." };
  }

  const own = new Set(order.lineItems.map((l) => l.id));
  if (items.some((i) => !own.has(i.id))) return { success: false, error: "An item no longer belongs to this order. Refresh and try again." };

  await prisma.$transaction(async (tx) => {
    await tx.purchaseRequest.update({ where: { id: order.id }, data: { budgetCategory } });
    for (const i of items) {
      // Only stored when it differs from the order's
      const value = i.budgetCategory && i.budgetCategory !== budgetCategory ? i.budgetCategory : null;
      await tx.purchaseLineItem.update({ where: { id: i.id }, data: { budgetCategory: value } });
    }
    await syncOrderSpend(tx, order.id);
    await tx.purchaseRequestEvent.create({
      data: { requestId: order.id, action: "effect", actorId: who.id, note: `${who.name} set the budget category to ${BUDGET_CATEGORY_LABELS[budgetCategory]}${items.some((i) => i.budgetCategory && i.budgetCategory !== budgetCategory) ? " (some items charged elsewhere)" : ""}.` },
    });
  });
  refresh([order.id]);
  return { success: true };
}

// ── Vendor orders: order numbers, tax & shipping (the Buyer, when placing the order) ──

const VendorOrderSchema = z.object({
  /** An existing vendor order (blank: a new one) */
  id:                z.string().max(100).optional(),
  vendorOrderNumber: z.string().trim().max(100, "That order number is too long.").optional(),
  tax:               z.number().min(0, "Tax can't be negative.").max(1_000_000),
  shipping:          z.number().min(0, "Shipping can't be negative.").max(1_000_000),
  /** The vendor's items on this order */
  itemIds:           z.array(z.string().max(100)).max(500),
});
const ChargesSchema = z.object({
  requestId: z.string().max(100),
  vendors:   z.array(z.object({
    vendorName: z.string().trim().max(120),
    orders:     z.array(VendorOrderSchema).min(1).max(10, "Up to 10 orders per vendor."),
  })).max(50),
});

/**
 * Each vendor's orders on an order (Buyer, Team Leadership, Head Mentors): usually one, more when some
 * items had to be ordered separately (out of stock). Each has the vendor's order number, tax and shipping
 * and its items. Tax counts toward its items' categories, shipping toward Shipping; spend already in the
 * budget is updated to match.
 */
export async function setOrderChargesAction(input: unknown): Promise<Result> {
  const who = await actor();
  if (!who) return { success: false, error: "Not authenticated." };
  if (!who.roles.some((r) => ORDER_ADMIN_ROLES.includes(r))) {
    return { success: false, error: "Only the Buyer, Team Leadership and Head Mentors can change the vendor orders." };
  }
  const parsed = ChargesSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error) };
  const { requestId } = parsed.data;

  const order = await prisma.purchaseRequest.findFirst({
    where:  { id: requestId, season: { teamId: who.teamId } },
    select: {
      id: true, status: true,
      lineItems: { select: { id: true, vendorName: true } },
      vendorCharges: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, vendorName: true, vendorOrderNumber: true, tax: true, shipping: true } },
    },
  });
  if (!order) return { success: false, error: "Order not found." };
  if (order.status === "DENIED" || order.status === "CANCELLED") return { success: false, error: "This order is closed." };
  if (order.status === "DRAFT" || order.status === "SUBMITTED") return { success: false, error: "Vendor order details are added once the order is approved." };

  // Only the vendors on the order (matched like the budget does: trimmed, any case)
  const key = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const vendors = new Map<string, string>();
  for (const l of order.lineItems) if (!vendors.has(key(l.vendorName))) vendors.set(key(l.vendorName), (l.vendorName ?? "").trim());
  const money = (n: number) => Math.round(n * 100) / 100;
  const parts: string[] = [];

  await prisma.$transaction(async (tx) => {
    for (const v of parsed.data.vendors) {
      const vendorName = vendors.get(key(v.vendorName));
      if (vendorName === undefined) continue;
      const itemsOfVendor = new Set(order.lineItems.filter((l) => key(l.vendorName) === key(vendorName)).map((l) => l.id));
      const existing = order.vendorCharges.filter((x) => key(x.vendorName) === key(vendorName));
      const kept: string[] = [];
      const assigned = new Map<string, string>(); // item → vendor order
      const label = (no: string | null, i: number) => `${vendorName || "No vendor"}${v.orders.length > 1 ? ` order ${i + 1}` : ""}${no ? ` (#${no})` : ""}`;

      for (const [i, o] of v.orders.entries()) {
        const tax = money(o.tax), shipping = money(o.shipping);
        const orderNo = o.vendorOrderNumber?.trim() || null;
        const before = existing.find((x) => x.id === o.id);
        // A lone vendor order with nothing on it isn't kept
        if (v.orders.length === 1 && tax === 0 && shipping === 0 && !orderNo) {
          if (existing.length) parts.push(`${vendorName || "No vendor"}: no tax, shipping or order number`);
          continue;
        }
        let id: string;
        if (before) {
          await tx.orderVendorCharge.update({ where: { id: before.id }, data: { tax, shipping, vendorOrderNumber: orderNo, updatedById: who.id } });
          id = before.id;
        } else {
          id = (await tx.orderVendorCharge.create({ data: { requestId, vendorName, tax, shipping, vendorOrderNumber: orderNo, updatedById: who.id }, select: { id: true } })).id;
        }
        kept.push(id);
        for (const itemId of o.itemIds) if (itemsOfVendor.has(itemId)) assigned.set(itemId, id);
        if (!before || before.tax !== tax || before.shipping !== shipping || (before.vendorOrderNumber ?? null) !== orderNo) {
          parts.push(`${label(orderNo, i)}: ${tax > 0 || shipping > 0 ? `${tax.toFixed(2)} tax, ${shipping.toFixed(2)} shipping` : "no tax or shipping"}`);
        }
      }
      const gone = existing.filter((x) => !kept.includes(x.id));
      if (gone.length) await tx.orderVendorCharge.deleteMany({ where: { id: { in: gone.map((x) => x.id) } } });
      if (gone.length && kept.length) parts.push(`${vendorName || "No vendor"}: ${gone.length} order${gone.length === 1 ? "" : "s"} merged back`);
      // Items follow: each on the order it was put on (the vendor's first, when it wasn't)
      const first = kept[0] ?? null;
      for (const itemId of itemsOfVendor) {
        await tx.purchaseLineItem.update({ where: { id: itemId }, data: { vendorOrderId: assigned.get(itemId) ?? first } });
      }
    }
    // Spend already recorded follows (nothing recorded yet: it's included when it is)
    await syncOrderSpend(tx, requestId);
    if (parts.length) {
      await tx.purchaseRequestEvent.create({ data: { requestId, action: "charges", actorId: who.id, note: parts.join(" · ") } });
    }
  });
  refresh([requestId]);
  return { success: true };
}
