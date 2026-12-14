"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Maximize2 } from "lucide-react";
import { ZoomablePhoto } from "@/components/ui/PhotoViewer";
import { ToolImageCapture } from "@/components/ui/ToolImageCapture";
import { toast } from "@/components/ui/toast";
import { useViewOnly } from "@/components/access/ViewOnly";
import { updateToolGroupImageAction } from "@/app/actions/tool-groups";

/**
 * The tool group's photo — shown for each of its tools that has no photo of its own, so people
 * know what they're looking for. Any member can add or change it.
 */
export function GroupPhotoPanel({ groupId, name, url }: { groupId: string; name: string; url: string | null }) {
  const router = useRouter();
  const viewOnly = useViewOnly();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();

  function save(next: string | null) {
    start(async () => {
      const res = await updateToolGroupImageAction(groupId, next);
      if (!res.success) { toast.error(res.error ?? "That photo didn't save. Try again."); return; }
      toast.success(next ? "Photo saved" : "Photo removed");
      setEditing(false);
      router.refresh();
    });
  }

  return (
    <section className="card space-y-3" aria-labelledby="group-photo-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="group-photo-heading" className="text-h3 text-(--color-text-primary)">Photo</h2>
        {pending ? (
          <span className="text-small text-(--color-text-secondary)" role="status">Saving…</span>
        ) : !viewOnly && (
          <button type="button" onClick={() => setEditing((e) => !e)} aria-expanded={editing}
            className="text-small font-medium text-(--color-secondary) hover:underline">
            {editing ? "Done" : url ? "Change photo" : "Add a photo"}
          </button>
        )}
      </div>
      {editing ? (
        <>
          <ToolImageCapture key={url ?? "none"} name="imageUrl" defaultUrl={url} onUrl={save} />
          <p className="text-small text-(--color-text-secondary)">Shown for every {name} without a photo of its own.</p>
        </>
      ) : url ? (
        <ZoomablePhoto src={url} alt={name} className="w-full rounded-lg border border-(--color-border) bg-(--color-surface-overlay)"
          imgClassName="mx-auto max-h-72 w-full object-contain">
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">
            <Maximize2 className="h-3 w-3" aria-hidden /> Tap to zoom
          </span>
        </ZoomablePhoto>
      ) : (
        <p className="text-small text-(--color-text-secondary)">No photo yet. A photo helps people find the right tool.</p>
      )}
    </section>
  );
}
