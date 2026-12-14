"use client";

import { useState } from "react";
import Link from "next/link";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency } from "@/lib/utils";
import { toolTypeLabel } from "@/lib/tools/folders";
import { CheckoutForm } from "./[id]/CheckoutForm";
import { EditToolForm } from "./[id]/EditToolForm";
import { BarcodePanel } from "./[id]/BarcodePanel";
import { ToolImageUploadPanel } from "./[id]/ToolImageUploadPanel";
import { RetireToolButton } from "./[id]/RetireToolButton";
import { HomeLink } from "./[id]/HomeLink";
import { conditionLabel, groupSettingLines, shortDate, spaceLabel } from "./[id]/unit-labels";
import { CheckinButton } from "./CheckinButton";
import { CONDITION_BADGE, isAvailable, type GroupOption, type ToolRow } from "./tool-helpers";
import { useViewOnly } from "@/components/access/ViewOnly";
import { ZoomablePhoto } from "@/components/ui/PhotoViewer";

export type ToolTab = "details" | "checkout" | "edit";

interface Props {
  tool:          ToolRow;
  initialTab:    ToolTab;
  canEdit:       boolean;
  currentUserId: string;
  hasCert:       boolean;
  onClose:       () => void;
  /** The team's tool groups (loadGroupOptions), for moving the tool to another in Edit */
  groups?:       GroupOption[];
  /** A retired tool: shown with Restore (editors) instead of Check out */
  retired?:      boolean;
}

/** Everything about one physical tool, in a window over the tools list. */
export function ToolDialog({ tool, initialTab, canEdit, currentUserId, hasCert, onClose, groups, retired = false }: Props) {
  const viewOnly = useViewOnly();
  const available = isAvailable(tool) && !viewOnly && !retired;
  const tabs: { id: ToolTab; label: string }[] = [
    { id: "details", label: "Details" },
    ...(available ? [{ id: "checkout" as const, label: "Check out" }] : []),
    ...(canEdit && !retired ? [{ id: "edit" as const, label: "Edit" }] : []),
  ];
  const [tab, setTab] = useState<ToolTab>(tabs.some((t) => t.id === initialTab) ? initialTab : "details");

  const c = tool.checkout;
  const label = `${tool.name}${tool.assetTag ? ` ${tool.assetTag}` : ""}`;
  const own = [
    { label: "Asset tag",     value: tool.assetTag ?? "—" },
    { label: "Serial number", value: tool.serialNumber ?? "—" },
    { label: "Home location", value: <HomeLink tool={tool} /> },
    { label: "Space",         value: spaceLabel(tool.space) },
    { label: "Manufacturer",  value: tool.manufacturer ?? "—" },
    { label: "Model",         value: tool.model ?? "—" },
  ];
  const fromGroup = [
    { label: "Folder", value: `${toolTypeLabel(tool.toolType)}${tool.subcategoryName ? ` › ${tool.subcategoryName}` : ""}` },
    ...groupSettingLines(tool, formatCurrency),
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tool.assetTag ? `${tool.name} · ${tool.assetTag}` : tool.name} className="sm:max-w-xl">
        <div className="space-y-4">
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-small">
            <Link href={`/tools/groups/${tool.groupId}`} className="font-medium text-(--color-secondary) hover:underline">
              All {tool.name} tools →
            </Link>
            <Link href={`/tools/${tool.id}`} className="text-(--color-text-secondary) hover:text-(--color-text-primary) hover:underline">
              Open this tool&apos;s page
            </Link>
          </p>

          {tabs.length > 1 && (
            <div role="tablist" aria-label="Tool" className="flex gap-1 border-b border-(--color-border)">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
                    tab === t.id
                      ? "border-(--color-primary) text-(--color-primary)"
                      : "border-transparent text-(--color-text-secondary) hover:text-(--color-text-primary)"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-4">
            {tab === "details" && (
              <>
                {tool.image && (
                  <figure className="space-y-1">
                    <ZoomablePhoto src={tool.image} alt={tool.name}
                      className="w-full aspect-video rounded-lg bg-(--color-surface-overlay) max-h-48" imgClassName="w-full h-full object-cover" />
                    {!tool.ownImage && <figcaption className="text-small text-(--color-text-secondary)">The tool group&apos;s photo</figcaption>}
                  </figure>
                )}

                <div className="flex flex-wrap gap-2">
                  {retired && <Badge variant="neutral">Retired</Badge>}
                  <Badge variant={CONDITION_BADGE[tool.condition] ?? "neutral"}>{conditionLabel(tool.condition)}</Badge>
                  {!retired && <Badge variant={available ? "success" : "danger"}>{available ? "Available" : c ? "Checked out" : "Unavailable"}</Badge>}
                  {tool.requiresCertification && <Badge variant="warning">{tool.certificationName ?? "Certification needed"}</Badge>}
                </div>

                {c && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-(--color-border) px-3 py-2">
                    <p className="text-sm text-(--color-text-primary)">
                      Checked out by <b>{c.userId === currentUserId ? "you" : c.userName}</b>, due {shortDate(c.expectedReturn)}
                    </p>
                    {(c.userId === currentUserId || canEdit) && <CheckinButton checkoutId={c.id} toolName={label} />}
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-2">
                  {own.map((m) => (
                    <div key={m.label} className="min-w-0 rounded-md bg-(--color-surface-overlay) px-3 py-2">
                      <dt className="text-label text-(--color-text-secondary)">{m.label}</dt>
                      <dd className="mt-0.5 break-words text-sm font-medium text-(--color-text-primary)">{m.value}</dd>
                    </div>
                  ))}
                </dl>

                <section className="rounded-md border border-(--color-border) px-3 py-2" aria-labelledby={`group-settings-${tool.id}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 id={`group-settings-${tool.id}`} className="text-label font-semibold uppercase tracking-wide text-(--color-text-secondary)">Set on the tool group</h3>
                    {canEdit && (
                      <Link href={`/tools/groups/${tool.groupId}`} className="text-small font-medium text-(--color-secondary) hover:underline">Change</Link>
                    )}
                  </div>
                  <dl className="mt-1 divide-y divide-(--color-border)">
                    {fromGroup.map((m) => (
                      <div key={m.label} className="flex justify-between gap-3 py-1.5">
                        <dt className="text-small text-(--color-text-secondary)">{m.label}</dt>
                        <dd className="min-w-0 break-words text-right text-sm text-(--color-text-primary)">{m.value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                {tool.notes && (
                  <div>
                    <p className="text-label text-(--color-text-secondary) mb-1">Notes</p>
                    <p className="text-sm text-(--color-text-primary) whitespace-pre-wrap break-words">{tool.notes}</p>
                  </div>
                )}

                <BarcodePanel toolId={tool.id} toolName={tool.name} assetTag={tool.assetTag} />

                {retired && canEdit && !viewOnly && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-border) pt-4">
                    <p className="text-small text-(--color-text-secondary)">This tool is retired. Restore it to put it back in use.</p>
                    <RetireToolButton toolId={tool.id} label={label} retired onDone={onClose} />
                  </div>
                )}
              </>
            )}

            {tab === "checkout" && (
              hasCert ? (
                <CheckoutForm toolId={tool.id} onDone={onClose} />
              ) : (
                <p className="rounded-md bg-(--color-warning)/10 border border-(--color-warning)/20 px-4 py-3 text-sm text-(--color-warning)">
                  You need <b>{tool.certificationName}</b> certification to check out this tool. Ask a Safety Captain, Inventory Admin or Head Mentor.
                </p>
              )
            )}

            {tab === "edit" && canEdit && (
              <>
                <ToolImageUploadPanel toolId={tool.id} ownImageUrl={tool.ownImage ? tool.image : null} groupImageUrl={tool.ownImage ? undefined : tool.image} />
                <EditToolForm key={tool.groupId} groups={groups} tool={{
                  id: tool.id, groupId: tool.groupId, name: tool.name, assetTag: tool.assetTag, serialNumber: tool.serialNumber,
                  manufacturer: tool.manufacturer, model: tool.model, homeLocation: tool.homeLocation, space: tool.space,
                  condition: tool.condition, notes: tool.notes,
                }} />
                <div className="border-t border-(--color-border) pt-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-small text-(--color-text-secondary)">Lost, broken or sold? Retiring hides this tool but keeps its history.</p>
                  <RetireToolButton toolId={tool.id} label={label} retired={false} checkedOut={!!c} onDone={onClose} />
                </div>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
