import Link from "next/link";
import { Box, Briefcase, Package, ShoppingCart, Toolbox, type LucideIcon } from "lucide-react";
import { locationHref, locationKindLabel } from "@/lib/locations";
import type { LocationTree } from "@/lib/locations-server";

const KIND_ICONS: Record<string, LucideIcon> = { TOOLBOX: Toolbox, CABINET: Toolbox, TOTE: Package, CASE: Briefcase, CART: ShoppingCart };

/** A container's icon by its kind */
export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = KIND_ICONS[kind] ?? Box;
  return <Icon className={className} aria-hidden strokeWidth={1.75} />;
}

/** "6 things", "1 thing", "Empty" */
export const thingCount = (n: number) => (n ? `${n} thing${n === 1 ? "" : "s"}` : "Empty");

/**
 * The travelling containers: a toolbox as a stack of its drawers, a tote or case as a card. Each
 * one (and each drawer) opens its page. `needs` is how many things are planned in each location
 * (computePacking's byLocation `need`, a container's including its drawers).
 */
export function ContainerBoard({ containers, needs }: { containers: LocationTree; needs: Record<string, number> }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {containers.map((c) => {
        const total = needs[c.id] ?? 0;
        const inChildren = c.children.reduce((sum, d) => sum + (needs[d.id] ?? 0), 0);
        const own = total - inChildren;
        const drawers = c.children.length > 0;
        return (
          <li key={c.id} className="card p-0 overflow-hidden flex flex-col">
            <Link href={locationHref(c)} className="flex items-start gap-3 px-4 py-3 hover:bg-(--color-row-hover-link)">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-(--color-primary)/10 text-(--color-primary)">
                <KindIcon kind={c.kind} className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-(--color-text-primary) break-words">{c.name}</span>
                <span className="block text-small text-(--color-text-secondary)">
                  {locationKindLabel(c.kind)} · <span className="font-mono">{c.code}</span>
                  {drawers && ` · ${c.children.length} ${c.kind === "TOOLBOX" || c.kind === "CABINET" ? "drawer" : "section"}${c.children.length === 1 ? "" : "s"}`}
                </span>
              </span>
              <span className="shrink-0 text-small font-medium text-(--color-text-secondary)">{thingCount(total)}</span>
            </Link>
            {drawers && (
              <ul className="border-t border-(--color-border) bg-(--color-surface-overlay)/40 p-2 space-y-1.5">
                {own > 0 && (
                  <li>
                    <Link href={locationHref(c)} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-(--color-surface)">
                      <span className="min-w-0 flex-1 italic text-(--color-text-secondary)">In the {locationKindLabel(c.kind).toLowerCase()} itself</span>
                      <span className="shrink-0 text-small text-(--color-text-secondary)">{thingCount(own)}</span>
                    </Link>
                  </li>
                )}
                {c.children.map((d) => {
                  const n = needs[d.id] ?? 0;
                  return (
                    <li key={d.id}>
                      {/* Reads like a drawer: a row with a handle */}
                      <Link href={locationHref(c, d.id)}
                        className="flex items-center gap-3 rounded-md border border-(--color-border) bg-(--color-surface) px-3 py-2 text-sm hover:border-(--color-primary)/50">
                        <span aria-hidden className="h-1.5 w-6 shrink-0 rounded-full bg-(--color-border)" />
                        <span className="min-w-0 flex-1 truncate font-medium text-(--color-text-primary)">{d.name}</span>
                        <span className="hidden shrink-0 font-mono text-xs text-(--color-text-secondary) min-[400px]:inline">{d.code}</span>
                        <span className={`shrink-0 text-small ${n ? "text-(--color-text-primary)" : "text-(--color-text-secondary)"}`}>{thingCount(n)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {c.notes && <p className="border-t border-(--color-border) px-4 py-2 text-small text-(--color-text-secondary) break-words">{c.notes}</p>}
          </li>
        );
      })}
    </ul>
  );
}
