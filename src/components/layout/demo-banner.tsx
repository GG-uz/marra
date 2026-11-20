import { Info } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";

export function DemoBanner({ t }: { t: Dictionary }) {
  return (
    <div
      role="status"
      className="border-b border-border bg-surface text-xs text-muted-foreground"
    >
      <div className="bsl-container flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Info className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          {t.demoBanner.label}
        </span>
        <span className="text-subtle-foreground">{t.demoBanner.note}</span>
      </div>
    </div>
  );
}
