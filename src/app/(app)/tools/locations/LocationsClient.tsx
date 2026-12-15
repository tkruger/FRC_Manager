"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { firePageAction } from "@/components/page-actions";
import { LocationQrButton } from "@/components/packing/LocationQr";
import { NewLocationDialog } from "@/components/packing/NewLocationDialog";
import { LOCATIONS_ACTIONS } from "@/components/packing/container-actions";
import { PATH_SEP, childKindFor, locationHref, locationKindLabel } from "@/lib/locations";
import { unitCount } from "@/lib/tools/folders";

/** A drawer or section in the list */
export interface LocationChildRow {
  id: string;
  name: string;
  code: string;
  kind: string;
  /** Tools that live there */
  tools: number;
  /** Pack list lines planned there */
  lines: number;
}

/** A top-level place (shelf, toolbox, tote…) and its drawers or sections */
export interface LocationRow extends LocationChildRow {
  travels: boolean;
  children: LocationChildRow[];
}

/** "5 tools · 2 more to pack", or "Empty" */
function contents(tools: number, lines: number) {
  const parts = [tools ? unitCount(tools) : "", lines ? `${lines} more to pack` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Empty";
}

/** The team's places A–Z with their drawers indented; each opens its own page */
export function LocationsClient({ locations, canEdit }: { locations: LocationRow[]; canEdit: boolean }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const shown = useMemo(() => {
    if (!q) return locations;
    const hit = (s: { name: string; code: string }) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
    return locations.flatMap((l) => {
      if (hit(l) || locationKindLabel(l.kind).toLowerCase().includes(q)) return [l];
      const children = l.children.filter(hit);
      return children.length ? [{ ...l, children }] : [];
    });
  }, [locations, q]);

  return (
    <div className="space-y-4">
      {canEdit && <NewLocationDialog action={LOCATIONS_ACTIONS.add} defaultKind="SHELF" />}

      {locations.length === 0 ? (
        <div className="card space-y-3 py-10 text-center">
          <p className="text-body text-(--color-text-secondary)">
            No locations yet.{canEdit ? " Add the places your tools live and the toolboxes and totes they travel in." : ""}
          </p>
          {canEdit && <Button type="button" onClick={() => firePageAction(LOCATIONS_ACTIONS.add)}>Add a location</Button>}
        </div>
      ) : (
        <>
          {locations.length > 6 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-text-secondary)" aria-hidden />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a location or code"
                aria-label="Find a location or code"
                className="h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) pl-9 pr-3 text-sm text-(--color-text-primary) placeholder:text-(--color-text-disabled) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20" />
            </div>
          )}

          {shown.length === 0 ? (
            <p className="card py-8 text-center text-body text-(--color-text-secondary)">No locations match &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <ul className="card divide-y divide-(--color-border) p-0">
              {shown.map((l) => <LocationItem key={l.id} location={l} />)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function LocationItem({ location: l }: { location: LocationRow }) {
  const tools = l.tools + l.children.reduce((n, c) => n + c.tools, 0);
  const lines = l.lines + l.children.reduce((n, c) => n + c.lines, 0);
  const childWord = childKindFor(l.kind) === "DRAWER" ? "drawer" : "section";
  const href = locationHref(l);

  return (
    <li>
      <div className="flex items-center gap-3 px-4 py-3">
        <LocationQrButton code={l.code} name={l.name} />
        <Link href={href} className="group flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-(--color-text-primary) break-words group-hover:text-(--color-primary) group-hover:underline">{l.name}</span>
            <span className="block text-small text-(--color-text-secondary)">
              {locationKindLabel(l.kind)} · <span className="font-mono">{l.code}</span> · {contents(tools, lines)}
              {l.children.length > 0 && ` · ${l.children.length} ${childWord}${l.children.length === 1 ? "" : "s"}`}
            </span>
          </span>
          {/* The wrapper hides it on phones: .badge sets display itself, which beats Tailwind's `hidden` */}
          {l.travels && <span className="hidden shrink-0 sm:inline-flex"><Badge variant="info">Goes to competitions</Badge></span>}
          <ChevronRight className="h-4 w-4 shrink-0 text-(--color-text-secondary)" aria-hidden />
        </Link>
      </div>
      {l.travels && <p className="-mt-2 px-4 pb-2 pl-[4.75rem] sm:hidden"><Badge variant="info">Goes to competitions</Badge></p>}
      {l.children.length > 0 && (
        <ul className="mb-2 ml-10 mr-4 border-l-2 border-(--color-border)" aria-label={`${l.name}'s ${childWord}s`}>
          {l.children.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-1.5 pl-3">
              <LocationQrButton code={c.code} name={`${l.name}${PATH_SEP}${c.name}`} size={28} />
              <Link href={locationHref(l, c.id)} className="min-w-0 flex-1">
                <span className="block text-sm text-(--color-text-primary) break-words hover:text-(--color-primary) hover:underline">{c.name}</span>
                <span className="block text-small text-(--color-text-secondary)">
                  <span className="font-mono">{c.code}</span> · {contents(c.tools, c.lines)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
