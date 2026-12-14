"use client";

import { useId, useState } from "react";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

interface Props {
  toolId:   string;
  toolName: string;
  assetTag: string | null;
}

/** What a tool's QR code holds: the scan page looks up by asset tag or id */
const codeOf = (toolId: string, assetTag: string | null) => assetTag ?? toolId;

/** The QR code as a picture to save (for printing a label elsewhere) */
function downloadSvg(svgId: string, code: string) {
  const svg = document.getElementById(svgId)?.outerHTML;
  if (!svg) return;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `tool-${code.replace(/[^A-Za-z0-9-]+/g, "_")}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function BigCode({ toolId, toolName, assetTag }: Props) {
  const svgId = `tool-qr-${useId().replace(/[^A-Za-z0-9-]/g, "")}`;
  const code = codeOf(toolId, assetTag);
  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <div className="inline-block rounded-lg bg-white p-3">
        <QRCode id={svgId} value={code} size={160} level="M" title={`QR code for ${toolName} ${code}`} />
      </div>
      <div className="text-center">
        <p className="font-mono text-sm text-(--color-text-primary)">{code}</p>
        <p className="mt-0.5 text-small text-(--color-text-secondary)">Scan to check in or out</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => downloadSvg(svgId, code)}>Download SVG</Button>
    </div>
  );
}

/** A tool's QR code (its label) in a card */
export function BarcodePanel(props: Props) {
  return (
    <div className="card space-y-2">
      <h2 className="text-h3 text-(--color-text-primary)">QR code</h2>
      <BigCode {...props} />
    </div>
  );
}

/** A small QR code that opens the full-size one (for lists of tools) */
export function ToolQrButton({ toolId, toolName, assetTag, size = 56 }: Props & { size?: number }) {
  const [open, setOpen] = useState(false);
  const code = codeOf(toolId, assetTag);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Show the QR code for ${code}`}
        className="shrink-0 rounded-md bg-white p-1 ring-1 ring-(--color-border) transition hover:ring-(--color-primary)">
        <QRCode value={code} size={size} level="M" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`${toolName} · ${code}`} description="This tool's label code.">
          {open && <BigCode toolId={toolId} toolName={toolName} assetTag={assetTag} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
