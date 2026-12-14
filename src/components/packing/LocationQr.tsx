"use client";

import { useId, useState } from "react";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

// A location's QR code holds just its code (LOC-0012): scanning it shows what lives there, and
// scanning a tool then the code puts the tool there.

interface Props {
  code: string;
  /** Full name: "Red toolbox › Drawer 2" */
  name: string;
}

/** The QR code as a picture to save (for making a label elsewhere) */
function downloadSvg(svgId: string, code: string) {
  const svg = document.getElementById(svgId)?.outerHTML;
  if (!svg) return;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `location-${code.replace(/[^A-Za-z0-9-]+/g, "_")}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

/** A large QR code with its code and a download */
export function LocationCodePanel({ code, name, size = 160, hint = true }: Props & { size?: number; hint?: boolean }) {
  const svgId = `loc-qr-${useId().replace(/[^A-Za-z0-9-]/g, "")}`;
  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <div className="inline-block rounded-lg bg-white p-3">
        <QRCode id={svgId} value={code} size={size} level="M" title={`QR code for ${name} ${code}`} />
      </div>
      <div className="text-center">
        <p className="font-mono text-sm text-(--color-text-primary)">{code}</p>
        {hint && <p className="mt-0.5 text-small text-(--color-text-secondary)">Scan to see what lives here. Scan a tool, then this code, to put the tool here.</p>}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => downloadSvg(svgId, code)}>Download SVG</Button>
    </div>
  );
}

/** A small QR code that opens the full-size one */
export function LocationQrButton({ code, name, size = 40 }: Props & { size?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Show the QR code for ${name} (${code})`}
        className="shrink-0 rounded-md bg-white p-1 ring-1 ring-(--color-border) transition hover:ring-(--color-primary)">
        <QRCode value={code} size={size} level="M" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`${name} · ${code}`} description="This location's label code.">
          {open && <LocationCodePanel code={code} name={name} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
