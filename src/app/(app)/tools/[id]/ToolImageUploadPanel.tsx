"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ToolImageCapture } from "@/components/ui/ToolImageCapture";
import { thumbUrl } from "@/lib/photo-url";
import { toast } from "@/components/ui/toast";
import { updateToolImageAction } from "@/app/actions/tools";

interface Props {
  toolId:        string;
  /** This tool's own photo */
  ownImageUrl:   string | null;
  /** Its group's photo, shown when it has none of its own (undefined: not known) */
  groupImageUrl?: string | null;
}

/** One tool's own photo (a dent, a sticker). Without one it shows its tool group's photo. */
export function ToolImageUploadPanel({ toolId, ownImageUrl, groupImageUrl }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Remount the picker when the saved photo changes elsewhere
  const [version, setVersion] = useState(0);

  function save(url: string | null) {
    startTransition(async () => {
      const res = await updateToolImageAction(toolId, url);
      if (!res.success) { toast.error("That photo didn't save. Try again."); setVersion((v) => v + 1); return; }
      router.refresh();
    });
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-h3 text-(--color-text-primary)">This tool&apos;s photo</h2>
        {isPending && <span className="text-small text-(--color-text-secondary)" role="status">Saving…</span>}
      </div>
      {!ownImageUrl && groupImageUrl && (
        <div className="flex items-center gap-3 rounded-md bg-(--color-surface-overlay) p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(groupImageUrl)} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
          <p className="text-small text-(--color-text-secondary)">It shows its tool group&apos;s photo. Add one only if this tool looks different.</p>
        </div>
      )}
      <ToolImageCapture key={`${ownImageUrl ?? "none"}-${version}`} name="imageUrl" defaultUrl={ownImageUrl} onUrl={save} />
      {ownImageUrl && groupImageUrl && (
        <button type="button" disabled={isPending} onClick={() => save(null)}
          className="text-small font-medium text-(--color-secondary) hover:underline disabled:opacity-50">
          Use the tool group&apos;s photo instead
        </button>
      )}
    </div>
  );
}
