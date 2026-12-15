// Printing from the browser, and opening files in Safari from the iPhone app. Only call from
// client components (uses window/navigator).

import { toast } from "@/components/ui/toast";
import { isIos, isStandalone } from "@/lib/push-client";
import { createChecklistLinkAction } from "@/app/actions/packing";

/** The home-screen app on an iPhone or iPad: it can't print a page or download a file */
export const inIphoneApp = () => isIos() && isStandalone();

/**
 * Opens a signed link (one that works without a login) in Safari from the iPhone app: the app
 * doesn't share its login with Safari. x-safari-https:// opens Safari itself (iOS 17+); if that
 * doesn't take us out of the app, an in-app browser window instead.
 */
export function openInSafari(path: string) {
  const url = new URL(path, window.location.origin).href;
  window.location.href = url.replace(/^https?:\/\//, (m) => `x-safari-${m}`);
  setTimeout(() => {
    if (document.visibilityState === "visible") window.open(url, "_blank");
  }, 1200);
}

/** A PDF of what's being printed: the packing checklist, blank (null) or a packing session's */
export type PrintPdf = { packingChecklist: string | null };

/**
 * Print the page — or, in the iPhone app, where window.print() does nothing, open the same thing
 * as a PDF in Safari, where the share button prints it or saves it.
 */
export async function printPage(pdf?: PrintPdf) {
  if (pdf && inIphoneApp()) {
    const res = await createChecklistLinkAction(pdf.packingChecklist);
    if (!res.success) { toast.error(res.error); return; }
    openInSafari(res.path);
    toast.success("Opening the checklist in Safari…");
    return;
  }
  // After a menu that was tapped has closed, so it isn't printed on top of the page
  setTimeout(() => window.print(), 150);
}
