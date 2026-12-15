"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { createOrderExportLinkAction } from "@/app/actions/orders";
import { inIphoneApp, openInSafari } from "@/lib/print-client";

/**
 * Downloads an order export (one order, or every order on a tab). In the iPhone/iPad home-screen app —
 * which can't download files and doesn't share its login with Safari — it opens a short-lived signed link
 * in Safari instead, where the normal download prompt appears. Used by the button and the header menu.
 */
export async function exportOrdersCsv({ order, view }: { order?: string; view?: string }) {
  const params = order ? `order=${encodeURIComponent(order)}` : `view=${encodeURIComponent(view ?? "open")}`;
  if (!inIphoneApp()) {
    // Normal browsers: the session cookie authorizes a plain download
    const a = document.createElement("a");
    a.href = `/api/orders/csv?${params}`;
    a.download = "";
    a.click();
    return;
  }
  const res = await createOrderExportLinkAction(order ? { order } : { view });
  if (!res.success) { toast.error(res.error); return; }
  openInSafari(res.path);
  toast.success("Opening the export in Safari…");
}

export function ExportCsvButton({ order, view, title }: { order?: string; view?: string; title?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant="outline" isLoading={busy} title={title}
      onClick={async () => { setBusy(true); try { await exportOrdersCsv({ order, view }); } finally { setBusy(false); } }}>
      Export CSV
    </Button>
  );
}
