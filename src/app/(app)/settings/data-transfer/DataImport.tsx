"use client";

// Data transfer, in the browser. This version of the site only exports; the test site's version
// of this page imports.

import { Button } from "@/components/ui/button";

/** The export: the browser saves the zip as it streams in (the page stays where it is) */
export function DownloadZip() {
  return (
    <Button size="sm" onClick={() => {
      const a = document.createElement("a");
      a.href = "/api/admin/data-transfer/export";
      a.download = "";
      a.click();
    }}>
      Download zip
    </Button>
  );
}
