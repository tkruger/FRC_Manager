import type { ParseResult } from "@/lib/template-csv";
import { describeAnchor } from "@/lib/competition";

/** What a chosen CSV would import: any problems, then its tasks */
export function TemplateCsvPreview({ preview }: { preview: ParseResult }) {
  return (
    <>
      {preview.errors.length > 0 && (
        <div className="max-h-40 overflow-y-auto px-4 py-2 bg-(--color-warning)/5 border-b border-(--color-border) space-y-1">
          {preview.errors.map((e, i) => (
            <p key={i} className="text-xs text-(--color-warning)">{e}</p>
          ))}
        </div>
      )}

      {preview.tasks.length > 0 && (
        <div className="max-h-48 overflow-y-auto divide-y divide-(--color-table-border)">
          {preview.tasks.map((t, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2">
              {t.isMilestone && <span className="text-(--color-primary) text-xs shrink-0">◆</span>}
              <span className="text-sm text-(--color-text-primary) truncate flex-1">{t.name}</span>
              {t.subTeam && <span className="text-xs text-(--color-text-secondary) shrink-0">{t.subTeam.replace(/_/g, " ")}</span>}
              <span className="text-xs text-(--color-text-disabled) shrink-0">
                {describeAnchor(t.anchor, t.anchorNumber, t.startOffset, t.anchorTaskName)}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
