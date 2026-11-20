import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bsl-skeleton rounded-[var(--radius-md)] border border-border/40",
        className
      )}
    />
  );
}
