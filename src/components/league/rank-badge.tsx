import { cn } from "@/lib/utils";

export function RankBadge({
  rank,
  highlightLeader = true,
  suffix,
  className,
}: {
  /** null = not in the ranking yet */
  rank: number | null;
  highlightLeader?: boolean;
  suffix?: string;
  className?: string;
}) {
  const isLeader = rank === 1 && highlightLeader;
  const isPodium = (rank === 2 || rank === 3) && highlightLeader;

  return (
    <span
      className={cn(
        "tabular-nums-mono inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] px-1.5 text-xs",
        isLeader
          ? "bg-primary font-extrabold text-primary-foreground"
          : isPodium
            ? "border border-border-strong bg-surface-raised font-bold text-foreground"
            : "font-semibold text-subtle-foreground",
        className
      )}
    >
      {rank ?? "–"}
      {rank === null ? "" : (suffix ?? "")}
    </span>
  );
}
