"use client";

import type { ReactNode } from "react";
import { PillButton } from "@/components/kit/PillButton";

export function ReloadButton({ children }: { children: ReactNode }) {
  return (
    <PillButton chip={false} onClick={() => location.reload()}>
      {children}
    </PillButton>
  );
}
