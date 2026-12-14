import Link from "next/link";
import { Luggage } from "lucide-react";

/** An open packing session, as openPackingSessions() returns it */
export interface OpenPacking {
  id: string;
  competitionName: string;
  packed: number;
  needed: number;
  done: boolean;
}

/**
 * "Packing for Week 2 — 31 of 34 packed · Help pack →", one per open packing session. Shown on
 * Tools, Home and the event's page while packing is going; anyone can help.
 */
export function PackingBanner({ sessions, className = "" }: { sessions: OpenPacking[]; className?: string }) {
  if (!sessions.length) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {sessions.map((p) => (
        <Link key={p.id} href={`/packing/${p.id}`}
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border border-(--color-info)/25 bg-(--color-info)/10 px-4 py-3 hover:bg-(--color-info)/15">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-(--color-text-primary)">
            <Luggage className="h-4 w-4 shrink-0 text-(--color-info)" aria-hidden />
            <span className="min-w-0 break-words">
              Packing for {p.competitionName} — {p.done ? "everything's packed" : `${p.packed} of ${p.needed} packed`}
            </span>
          </span>
          <span className="text-sm font-medium text-(--color-info)">{p.done ? "See packing →" : "Help pack →"}</span>
        </Link>
      ))}
    </div>
  );
}
