"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { isIos, isStandalone } from "@/lib/push-client";

const never = () => () => {};

export function DownloadTeamData() {
  // The iPhone home-screen app can't save files
  const cant = useSyncExternalStore(never, () => isIos() && isStandalone(), () => false);
  if (cant) return <p className="text-sm text-(--color-text-primary)">The iPhone app can&apos;t save files. Open FRC Manager on a computer to download.</p>;
  return (
    <Button onClick={() => {
      const a = document.createElement("a");
      a.href = "/api/admin/team-export";
      a.download = "";
      a.click();
    }}>
      Download everything (.zip)
    </Button>
  );
}
