"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { usePageAction } from "@/components/page-actions";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { parseCSV, type ParseResult } from "@/lib/template-csv";
import { importNewTemplateAction } from "@/app/actions/templates";
import { TemplateCsvPreview } from "./TemplateCsvPreview";

/** "Offseason_Build_tasks (1).csv" → "Offseason Build" (what Download CSV names its files) */
const nameFromFile = (file: string) =>
  file.replace(/\.[^.]*$/, "").replace(/\s*\(\d+\)$/, "").replace(/_tasks$/i, "").replace(/[_\s]+/g, " ").trim().slice(0, 200);

/** Templates page: a new template from a CSV file. Opened by the page action `action` (the header). */
export function ImportTemplateDialog({ action }: { action: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ name: string; result: ParseResult } | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  usePageAction(action, () => { setFile(null); setName(""); setDescription(""); setError(null); setOpen(true); });

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again after fixing it
    if (!f) return;
    setError(null);
    try {
      const result = parseCSV(await f.text(), { newTemplate: true });
      // Follows the file until someone types a name of their own
      if (!name.trim() || (file && name === nameFromFile(file.name))) setName(nameFromFile(f.name));
      setFile({ name: f.name, result });
    } catch {
      setError("That file couldn't be read. Choose a CSV file.");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file?.result.tasks.length) return;
    setError(null);
    start(async () => {
      const r = await importNewTemplateAction({ name, description }, file.result.tasks)
        .catch(() => ({ success: false as const, error: "The import didn't work. Check your connection and the file, then try again." }));
      if (!r.success) { setError(r.error); return; }
      setOpen(false);
      router.push(`/tasks/templates/${r.id}`);
    });
  }

  const count = file?.result.tasks.length ?? 0;
  const warnings = file?.result.errors.length ?? 0;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="Import a template" description="Makes a new template from a CSV file. Your other templates and your season's tasks don't change.">
        <form onSubmit={submit} className="space-y-4">
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={choose} className="hidden" aria-label="CSV file" />
          <div className="space-y-2">
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden /> {file ? "Choose another file" : "Choose a CSV file"}
            </Button>
            {!file && (
              <p className="text-small text-(--color-text-secondary)">
                Use a file from any template&apos;s <b>Download CSV</b> (another team&apos;s works too), or start from <b>Download blank CSV</b> in this page&apos;s ⋯ menu.
              </p>
            )}
          </div>

          {file && (
            <>
              <div className="rounded-lg border border-(--color-border) overflow-hidden">
                <p className="px-4 py-2 bg-(--color-surface-overlay) border-b border-(--color-border) text-sm font-medium text-(--color-text-primary) break-words">
                  {file.name}: {count} task{count === 1 ? "" : "s"}
                  {warnings > 0 && <span className="text-(--color-warning)"> ({warnings} problem{warnings === 1 ? "" : "s"})</span>}
                </p>
                <TemplateCsvPreview preview={file.result} />
              </div>
              {count > 0 && (
                <>
                  <Field label="Template name" name="name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
                  <Textarea label="Description" name="description" rows={2} maxLength={2000} placeholder="Optional — what is this template for?" value={description} onChange={(e) => setDescription(e.target.value)} />
                </>
              )}
            </>
          )}

          {error && <div role="alert" className="text-sm text-(--color-danger) bg-(--color-danger)/10 rounded px-3 py-2">{error}</div>}
          <div className="flex gap-2 pt-2">
            <Button type="submit" isLoading={pending} disabled={!count}>{count ? `Create with ${count} task${count === 1 ? "" : "s"}` : "Create template"}</Button>
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
