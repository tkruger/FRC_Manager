"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useViewOnly } from "@/components/access/ViewOnly";
import { thumbUrl } from "@/lib/photo-url";
import { CheckinButton } from "../../CheckinButton";
import { CheckoutForm } from "../../[id]/CheckoutForm";
import { ToolQrButton } from "../../[id]/BarcodePanel";
import { RetireToolButton } from "../../[id]/RetireToolButton";
import { conditionLabel, shortDate, spaceLabel } from "../../[id]/unit-labels";
import { CONDITION_BADGE, isAvailable, type ToolRow } from "../../tool-helpers";
import { HomeLink } from "../../[id]/HomeLink";

interface Shared {
  groupName: string;
  currentUserId: string;
  canEdit: boolean;
  /** You hold the group's certification (or it needs none) */
  hasCert: boolean;
  certificationName: string | null;
  /** Server time (ms), so overdue is the same on the server and in the browser */
  now: number;
}

/** The group's tools in use, as cards: tag and QR code, condition, where it is, who has it */
export function UnitCards({ tools, ...shared }: Shared & { tools: ToolRow[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((t) => <UnitCard key={t.id} tool={t} {...shared} />)}
    </ul>
  );
}

function UnitCard({ tool, groupName, currentUserId, canEdit, hasCert, certificationName, now }: Shared & { tool: ToolRow }) {
  const viewOnly = useViewOnly();
  const c = tool.checkout;
  const available = isAvailable(tool);
  const overdue = c ? new Date(c.expectedReturn).getTime() < now : false;
  const tag = tool.assetTag ?? "No tag";
  const label = `${groupName} ${tool.assetTag ?? ""}`.trim();
  const makeModel = [tool.manufacturer, tool.model].filter(Boolean).join(" ");

  return (
    <li className="card flex min-w-0 flex-col gap-3 p-3">
      <div className="flex items-start gap-3">
        {tool.ownImage && tool.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(tool.image)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-md border border-(--color-border) object-cover" />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <Link href={`/tools/${tool.id}`} className="block break-all font-mono text-sm font-semibold text-(--color-text-primary) hover:text-(--color-primary) hover:underline">
            {tag}
          </Link>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={CONDITION_BADGE[tool.condition] ?? "neutral"}>{conditionLabel(tool.condition)}</Badge>
            <Badge variant={available ? "success" : c ? "info" : "danger"}>{available ? "Available" : c ? "Checked out" : "Unavailable"}</Badge>
          </div>
        </div>
        <ToolQrButton toolId={tool.id} toolName={groupName} assetTag={tool.assetTag} size={48} />
      </div>

      <dl className="space-y-0.5 text-small">
        <div className="flex gap-1.5">
          <dt className="sr-only">Home location</dt>
          <dd className="min-w-0 break-words text-(--color-text-primary)"><HomeLink tool={tool} className="hover:text-(--color-primary) hover:underline" empty={<span className="text-(--color-text-secondary)">No home location</span>} /></dd>
        </div>
        <div className="flex gap-1.5 text-(--color-text-secondary)">
          <dt className="sr-only">Space</dt>
          <dd className="min-w-0 break-words">{spaceLabel(tool.space)}{makeModel ? ` · ${makeModel}` : ""}{tool.serialNumber ? ` · S/N ${tool.serialNumber}` : ""}</dd>
        </div>
      </dl>

      {c && (
        <p className={`rounded-md px-2.5 py-1.5 text-small ${overdue ? "bg-(--color-danger)/10 text-(--color-danger)" : "bg-(--color-surface-overlay) text-(--color-text-primary)"}`}>
          {c.userId === currentUserId ? "You have it" : <>With <b>{c.userName}</b></>}, due {shortDate(c.expectedReturn)}{overdue ? " — overdue" : ""}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2">
        <div>
          {!viewOnly && c && (c.userId === currentUserId || canEdit) && <CheckinButton checkoutId={c.id} toolName={label} />}
          {!viewOnly && available && <CheckoutButton toolId={tool.id} label={label} hasCert={hasCert} certificationName={certificationName} />}
        </div>
        <Link href={`/tools/${tool.id}`} className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-small font-medium text-(--color-secondary) hover:underline"
          aria-label={`${tag} details`}>
          Details <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

function CheckoutButton({ toolId, label, hasCert, certificationName }: { toolId: string; label: string; hasCert: boolean; certificationName: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>Check out</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Check out ${label}`}>
          {hasCert ? (
            <CheckoutForm toolId={toolId} onDone={() => setOpen(false)} />
          ) : (
            <p className="rounded-md border border-(--color-warning)/20 bg-(--color-warning)/10 px-4 py-3 text-sm text-(--color-warning)">
              You need <b>{certificationName}</b> certification to check out this tool. Ask a Safety Captain, Inventory Admin or Head Mentor.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Retired tools of the group, folded away; editors can restore each */
export function RetiredUnits({ tools, groupName, canEdit }: {
  tools: { id: string; assetTag: string | null; condition: string; notes: string | null }[];
  groupName: string;
  canEdit: boolean;
}) {
  const viewOnly = useViewOnly();
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-h3 text-(--color-text-primary) [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
        Retired <span className="text-small font-normal text-(--color-text-secondary)">({tools.length})</span>
      </summary>
      <ul className="mt-3 divide-y divide-(--color-border)">
        {tools.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <Link href={`/tools/${t.id}`} className="break-all font-mono text-sm text-(--color-text-primary) hover:text-(--color-primary) hover:underline">
                {t.assetTag ?? "No tag"}
              </Link>
              <span className="ml-2 text-small text-(--color-text-secondary)">{conditionLabel(t.condition)}</span>
              {t.notes && <p className="truncate text-small text-(--color-text-secondary)">{t.notes}</p>}
            </div>
            {canEdit && !viewOnly && <RetireToolButton toolId={t.id} label={`${groupName} ${t.assetTag ?? ""}`.trim()} retired size="xs" />}
          </li>
        ))}
      </ul>
    </details>
  );
}
