"use client";

// The folder scaffolding shared by the inventory and tools lists: folders with sub-folders inside,
// opened and closed (remembered in a cookie), and — for people who may sort — dragging a row onto a
// folder by mouse, or on phones by touch-and-hold (useTouchDrag). Phones get a card per row, computers
// one table with a section per folder and sub-folder. What a row looks like is up to the list.

import { Fragment, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Folder, FolderOpen } from "lucide-react";
import { Table, TableHead } from "@/components/ui/table";
import { ZoomablePhoto } from "@/components/ui/PhotoViewer";
import { cn } from "@/lib/utils";
import { useFinePointer, useTouchDrag } from "@/app/(app)/tasks/useTouchDrag";
import { writeClosedFolders } from "./closed-folders";

/** A drop target / folder key: the folder, or folder|sub-folder id for a sub-folder */
export const folderKey = (folder: string, subId?: string | null) => (subId ? `${folder}|${subId}` : folder);
export const parseFolderKey = (key: string) => { const [folder, subId] = key.split("|"); return { folder, subId: subId ?? null }; };

/** Search boxes and filter menus above a folder list */
export const filterControlCls = "rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-(--color-primary)/40 focus:border-(--color-primary)";

// ── The tree ────────────────────────────────────────────────────────────────

export interface SubFolder<G> { id: string; name: string; key: string; groups: G[] }
export interface FolderNode<G> { value: string; label: string; subs: SubFolder<G>[]; emptySubs: SubFolder<G>[]; loose: G[]; count: number }

/**
 * Sort `groups` (a list's rows) into folders and sub-folders. Returns the folders to show: those with
 * something in them, and — while dragging — the empty ones too (at the end, so nothing shifts), as
 * places to drop. A row whose sub-folder is gone sits loose in its folder.
 */
export function buildFolders<G>({ folders, subfolders, groups, folderOf, subOf, compare, dragging }: {
  folders:    readonly { value: string; label: string }[];
  subfolders: readonly { id: string; name: string; folder: string }[];
  groups:     G[];
  folderOf:   (g: G) => string;
  subOf:      (g: G) => string | null;
  compare:    (a: G, b: G) => number;
  dragging:   boolean;
}): FolderNode<G>[] {
  const nodes: FolderNode<G>[] = folders.map((c) => {
    const inFolder = groups.filter((g) => folderOf(g) === c.value);
    const known = subfolders.filter((s) => s.folder === c.value);
    const subs = known.map((s) => ({ id: s.id, name: s.name, key: folderKey(c.value, s.id), groups: inFolder.filter((g) => subOf(g) === s.id).sort(compare) }));
    const loose = inFolder.filter((g) => !known.some((s) => s.id === subOf(g))).sort(compare);
    // Empty sub-folders show while dragging, as places to drop — after the others, so nothing shifts
    return { value: c.value, label: c.label, subs: subs.filter((s) => s.groups.length > 0), emptySubs: dragging ? subs.filter((s) => s.groups.length === 0) : [], loose, count: inFolder.length };
  });
  // Empty folders show while dragging too, at the end
  return [...nodes.filter((f) => f.count > 0), ...(dragging ? nodes.filter((f) => f.count === 0) : [])];
}

// ── State: open folders and rows, dragging ──────────────────────────────────

export interface FolderTreeOptions {
  /** Cookie that remembers the closed folders, and the path it's kept for */
  cookie:        string;
  cookiePath:    string;
  /** Folders this person closed (from their cookie) */
  initialClosed: string[];
  /** May sort rows into folders (drag them between folders) */
  canSort:       boolean;
  /** A search or filter is on: every folder and row with a match is open */
  filtering:     boolean;
  /** Drop targets carry data-{target}="folder key" */
  target?:       string;
  /** Row `id` was dropped on a folder or sub-folder (mouse and touch dragging both end here) */
  onMove:        (id: string, folder: string, subId: string | null) => void;
}

export type FolderTreeState = ReturnType<typeof useFolderTree>;

export function useFolderTree({ cookie, cookiePath, initialClosed, canSort, filtering, target = "drop-folder", onMove }: FolderTreeOptions) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set(initialClosed));
  /** Rows opened to show what's inside (closed by default) */
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState<string | null>(null);
  // Phones get the cards, computers the table — only the one on screen is drawn (both until it's known)
  const wide = useSyncExternalStore(
    (onChange) => { const mq = window.matchMedia("(min-width: 640px)"); mq.addEventListener("change", onChange); return () => mq.removeEventListener("change", onChange); },
    () => window.matchMedia("(min-width: 640px)").matches,
    () => null,
  );

  // Closed folders are remembered in a cookie, so the page arrives with them closed
  function saveClosed(next: Set<string>) {
    writeClosedFolders(cookie, cookiePath, next);
    return next;
  }
  function toggleFolder(key: string) {
    const next = new Set(closed);
    if (!next.delete(key)) next.add(key);
    setClosed(saveClosed(next));
  }
  /** Close these folders (every folder and sub-folder key), or open them all (null) */
  function setAllFolders(close: string[] | null) {
    setClosed(saveClosed(new Set(close ?? [])));
  }
  function toggleGroup(key: string) {
    setOpenGroups((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next; });
  }
  const isOpen = (key: string) => filtering || !closed.has(key);
  const isGroupOpen = (key: string) => filtering || openGroups.has(key);

  function move(id: string, key: string) {
    if (!canSort) return;
    const { folder, subId } = parseFolderKey(key);
    onMove(id, folder, subId);
  }

  // Phones and tablets: touch and hold a row, then drag it to a folder
  const listRef = useRef<HTMLDivElement>(null);
  /** Mark the folder under the pointer (data-over — styled by FolderTree) */
  const overRef = useRef<string | null>(null);
  function setOver(key: string | null) {
    if (overRef.current === key) return;
    overRef.current = key;
    const root = listRef.current;
    if (!root) return;
    root.querySelectorAll("[data-over]").forEach((el) => el.removeAttribute("data-over"));
    if (key) root.querySelectorAll(`[data-${target}="${CSS.escape(key)}"]`).forEach((el) => el.setAttribute("data-over", ""));
  }
  const touch = useTouchDrag({
    onStart:  (id) => setDragging(id),
    onOver:   (key) => setOver(key),
    onDrop:   (id, key) => { setDragging(null); setOver(null); if (key) move(id, key); },
    onCancel: () => { setDragging(null); setOver(null); },
  }, listRef, target);
  const mouseDrag = useFinePointer() && canSort;

  // Mouse and trackpad: the browser's drag and drop
  const dragSource = (id: string) => mouseDrag ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
      setTimeout(() => setDragging(id), 0);
    },
    onDragEnd: () => { setDragging(null); setOver(null); },
  } : {};
  const touchSource = (id: string) => canSort ? {
    // Only touches on the row itself: React passes touches inside a dialog opened from the row
    // (a portal) up to it too, and holding a finger there mustn't pick the row up
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => { if (e.currentTarget.contains(e.target as Node)) touch.begin(id, e.currentTarget, e); },
    // No long-press menu — holding a row picks it up
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  } : {};
  // (A sub-folder sits inside its folder on phones: the innermost target takes the drop)
  const dropTarget = (key: string) => ({
    [`data-${target}`]: key,
    ...(mouseDrag ? {
      onDragOver: (e: React.DragEvent) => { if (!dragging) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; setOver(key); },
      onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node) && overRef.current === key) setOver(null); },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const id = e.dataTransfer.getData("text/plain") || dragging;
        setDragging(null); setOver(null);
        if (id) move(id, key);
      },
    } : {}),
  });

  /** Spread on the element around the folders (FolderTree does) */
  const listProps = {
    ref: listRef,
    // After a touch drag, the lifted finger isn't also a tap on the row
    onClickCapture: (e: React.MouseEvent) => { if (touch.justDragged.current) { e.preventDefault(); e.stopPropagation(); } },
  };

  return {
    canSort, filtering, dragging, wide, mouseDrag, listProps,
    isOpen, toggleFolder, setAllFolders, isGroupOpen, toggleGroup,
    dragSource, touchSource, dropTarget,
  };
}

// ── Pieces ──────────────────────────────────────────────────────────────────

/** A folder's (or sub-folder's) header: opens and closes it, and says how many rows it holds */
export function FolderHeader({ tree, folderKey: key, label, count, phone, sub, warn }: {
  tree: FolderTreeState; folderKey: string; label: string; count: number; phone: boolean; sub?: boolean; warn?: boolean;
}) {
  const open = tree.isOpen(key);
  const Icon = open && count ? FolderOpen : Folder;
  return (
    <button type="button" onClick={() => tree.toggleFolder(key)} disabled={tree.filtering} aria-expanded={open}
      className={cn("flex w-full items-center gap-2 text-left", phone ? "px-4 py-3" : "py-2.5", !phone && (sub ? "pl-10 pr-4" : "px-4"))}>
      <ChevronRight aria-hidden className={cn("h-4 w-4 shrink-0 text-(--color-text-secondary) transition-transform", open && count && "rotate-90", tree.filtering && "invisible")} />
      <Icon aria-hidden className={cn("shrink-0", sub ? "h-3.5 w-3.5" : "h-4 w-4", warn ? "text-(--color-warning)" : sub ? "text-(--color-secondary)" : "text-(--color-primary)")} />
      <span className={cn("text-(--color-text-primary)", sub ? "font-medium" : "font-semibold")}>{label}</span>
      <span className="text-small text-(--color-text-secondary)">{count || (tree.dragging ? "drop here" : 0)}</span>
    </button>
  );
}

/** The open / close toggle of a row with several entries inside */
export function ExpandToggle({ open, disabled, onToggle, label }: { open: boolean; disabled?: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" onClick={onToggle} disabled={disabled} aria-expanded={open} aria-label={label}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-surface-overlay) hover:text-(--color-text-primary) disabled:opacity-40">
      <ChevronRight aria-hidden className={cn("h-4 w-4 transition-transform", open && "rotate-90")} />
    </button>
  );
}

/** A small photo — tap it to see it full screen (a placeholder square when there's none) */
export function Thumb({ src, name }: { src: string | null; name: string }) {
  return src
    ? <ZoomablePhoto src={src} alt={name} thumb className="h-10 w-10 shrink-0 rounded-md border border-(--color-border)" imgClassName="h-full w-full object-cover" />
    : <span aria-hidden className="h-10 w-10 shrink-0 rounded-md border border-dashed border-(--color-border)" />;
}

/**
 * A phone card's tappable area: opens `href` like a link, but isn't one. Holding a real link makes
 * iPhones start their own long-press (link preview, dragging the link) and pause the page until the
 * finger moves — so touch-and-hold to sort took seconds to pick a card up. (Task cards work the same way.)
 */
export function CardLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <div role="link" tabIndex={0} className={cn("cursor-pointer", className)}
      onClick={() => router.push(href)}
      onKeyDown={(e) => { if (e.key === "Enter") router.push(href); }}
      onTouchStart={() => router.prefetch(href)}>
      {children}
    </div>
  );
}

/** Under the filters: how to sort (for people who may), and Open / Close all folders */
export function FolderBar({ tree, folders, allKeys, hint }: {
  tree: FolderTreeState; folders: FolderNode<unknown>[]; allKeys: () => string[]; hint?: React.ReactNode;
}) {
  // While filtering, every folder with a match is open
  const anyOpen = folders.some((f) => f.count > 0 && tree.isOpen(f.value));
  const Icon = anyOpen ? Folder : FolderOpen;
  return (
    <div className="-mt-3 flex items-start justify-between gap-3">
      <p className="text-small text-(--color-text-secondary)">{hint}</p>
      {!tree.filtering && (
        <button type="button" onClick={() => tree.setAllFolders(anyOpen ? allKeys() : null)}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-(--color-secondary) hover:underline">
          <Icon aria-hidden className="h-4 w-4" />{anyOpen ? "Close all folders" : "Open all folders"}
        </button>
      )}
    </div>
  );
}

const highlight = "data-[over]:border-(--color-primary) data-[over]:bg-(--color-primary)/10 data-[over]:ring-2 data-[over]:ring-(--color-primary)/40";

/**
 * The folders themselves. Phones: a section per folder, sub-folders inside, `card(row)` for each row
 * (an <li>). Computers: one table with `head` (a <tr> of <Th>) and a section per folder and sub-folder,
 * `rows(row, inSubFolder)` for each row (<tr>s, `columns` wide).
 */
export function FolderTree<G>({ tree, folders, card, rows, head, columns, warnFolder }: {
  tree:        FolderTreeState;
  folders:     FolderNode<G>[];
  card:        (g: G) => React.ReactNode;
  rows:        (g: G, indent: boolean) => React.ReactNode;
  head:        React.ReactNode;
  columns:     number;
  /** The folder that holds what isn't sorted yet (an amber folder) */
  warnFolder?: string;
}) {
  const { isOpen, dropTarget } = tree;
  const subFolderCard = (s: SubFolder<G>) => (
    <section key={s.key} {...dropTarget(s.key)}
      className={cn("rounded-lg border border-(--color-border) bg-(--color-surface)/40 transition-colors", highlight)}>
      <FolderHeader tree={tree} folderKey={s.key} label={s.name} count={s.groups.length} phone sub />
      {isOpen(s.key) && s.groups.length > 0 && (
        <ul className="space-y-3 px-2 pb-2">{s.groups.map(card)}</ul>
      )}
    </section>
  );

  return (
    <div {...tree.listProps}>
      {/* Phones: a folder per category, sub-folders inside, a card per row */}
      {tree.wide !== true && <div className="space-y-3 sm:hidden">
        {folders.map((f) => (
          <section key={f.value} {...dropTarget(f.value)}
            className={cn("rounded-xl border border-(--color-border) bg-(--color-surface-raised) transition-colors", highlight)}>
            <FolderHeader tree={tree} folderKey={f.value} label={f.label} count={f.count} phone warn={f.value === warnFolder} />
            {isOpen(f.value) && (f.subs.length > 0 || f.loose.length > 0 || f.emptySubs.length > 0) && (
              <div className="space-y-3 px-3 pb-3">
                {f.subs.map(subFolderCard)}
                {f.loose.length > 0 && <ul className="space-y-3">{f.loose.map(card)}</ul>}
                {f.emptySubs.map(subFolderCard)}
              </div>
            )}
          </section>
        ))}
      </div>}

      {/* Computers: one table — a section per folder and sub-folder */}
      {tree.wide !== false && <div className="hidden sm:block">
        <Table>
          <TableHead>{head}</TableHead>
          {folders.map((f) => {
            const open = isOpen(f.value);
            const body = "group/f divide-y divide-(--color-table-border) border-t border-(--color-table-border) bg-(--color-surface) transition-colors data-[over]:bg-(--color-primary)/10";
            const header = (cls: string) => cn(cls, "group-data-[over]/f:bg-(--color-primary)/15");
            const bar = "p-0 group-data-[over]/f:shadow-[inset_3px_0_0_var(--color-primary)]";
            const subBody = (s: SubFolder<G>) => (
              <tbody key={s.key} {...dropTarget(s.key)} className={body}>
                <tr className={header("bg-(--color-surface-overlay)")}>
                  <td colSpan={columns} className={bar}><FolderHeader tree={tree} folderKey={s.key} label={s.name} count={s.groups.length} phone={false} sub /></td>
                </tr>
                {isOpen(s.key) && s.groups.map((g) => rows(g, true))}
              </tbody>
            );
            return (
              <Fragment key={f.value}>
                <tbody {...dropTarget(f.value)} className={body}>
                  <tr className={header("bg-(--color-surface-raised)")}>
                    <td colSpan={columns} className={bar}>
                      <FolderHeader tree={tree} folderKey={f.value} label={f.label} count={f.count} phone={false} warn={f.value === warnFolder} />
                    </td>
                  </tr>
                </tbody>
                {open && f.subs.map(subBody)}
                {open && f.loose.length > 0 && (
                  <tbody {...dropTarget(f.value)} className={body}>
                    {f.loose.map((g) => rows(g, false))}
                  </tbody>
                )}
                {open && f.emptySubs.map(subBody)}
              </Fragment>
            );
          })}
        </Table>
      </div>}
    </div>
  );
}
