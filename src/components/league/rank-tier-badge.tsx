import {
  Award,
  BookOpen,
  Building2,
  Crown,
  Gem,
  GraduationCap,
  Medal,
  Shield,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { MarraRankTier, OrganizationType } from "@/types/domain";

const TIER_STYLES: Record<
  MarraRankTier,
  {
    badge: string;
    dot: string;
    icon: "crown" | "gem" | "sparkles" | "award" | "medal" | "shield";
  }
> = {
  Legend: {
    badge:
      "border-primary/70 bg-primary/20 text-[#FFE4E3] shadow-[0_0_18px_-6px_var(--color-accent)] light:border-primary/55 light:bg-primary/10 light:text-[var(--color-accent-hover)] light:shadow-none",
    dot: "bg-primary",
    icon: "crown",
  },
  Diamond: {
    badge: "border-sky-400/50 bg-sky-500/15 text-sky-200 light:border-sky-600/35 light:bg-sky-500/10 light:text-sky-800",
    dot: "bg-sky-400",
    icon: "gem",
  },
  Platinum: {
    badge: "border-teal-300/45 bg-teal-400/15 text-teal-100 light:border-teal-600/35 light:bg-teal-500/10 light:text-teal-800",
    dot: "bg-teal-300",
    icon: "sparkles",
  },
  Gold: {
    badge: "border-amber-400/50 bg-amber-500/15 text-amber-200 light:border-amber-600/40 light:bg-amber-400/15 light:text-amber-800",
    dot: "bg-amber-400",
    icon: "award",
  },
  Silver: {
    badge: "border-slate-300/40 bg-slate-300/12 text-slate-200 light:border-slate-400/50 light:bg-slate-400/12 light:text-slate-700",
    dot: "bg-slate-300",
    icon: "medal",
  },
  Bronze: {
    badge: "border-orange-400/40 bg-orange-500/12 text-orange-200 light:border-orange-600/35 light:bg-orange-500/10 light:text-orange-800",
    dot: "bg-orange-400",
    icon: "shield",
  },
};

export function RankTierBadge({
  tier,
  label,
  size = "sm",
  className,
}: {
  tier: MarraRankTier;
  label?: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const style = TIER_STYLES[tier];
  const iconClass = size === "xs" ? "size-3" : size === "md" ? "size-4" : "size-3.5";

  const Icon =
    style.icon === "crown"
      ? Crown
      : style.icon === "gem"
        ? Gem
        : style.icon === "sparkles"
          ? Sparkles
          : style.icon === "award"
            ? Award
            : style.icon === "medal"
              ? Medal
              : Shield;

  return (
    <span
      className={cn(
        "hover-lift-badge inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border font-semibold leading-tight tracking-tight",
        size === "xs"
          ? "px-1.5 py-0.5 text-[11px]"
          : size === "md"
            ? "px-3 py-1 text-sm"
            : "px-2 py-0.5 text-xs",
        style.badge,
        className
      )}
    >
      <Icon className={cn(iconClass, "shrink-0")} aria-hidden="true" />
      <span>{label ?? tier}</span>
    </span>
  );
}

export function DeltaBadge({
  delta,
  size = "sm",
  showZero = true,
  className,
}: {
  delta: number;
  size?: "xs" | "sm";
  showZero?: boolean;
  className?: string;
}) {
  if (delta === 0 && !showZero) return null;

  const isPositive = delta > 0;
  const isNegative = delta < 0;

  return (
    <span
      className={cn(
        "hover-lift-badge tabular-nums-mono inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] border font-bold leading-tight",
        size === "xs" ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs",
        isPositive
          ? "border-[var(--color-success)]/35 bg-[var(--color-success-bg)] text-[var(--color-success)]"
          : isNegative
            ? "border-[var(--color-danger)]/35 bg-[var(--color-danger-bg)] text-[var(--color-danger)]"
            : "border-border bg-surface text-subtle-foreground",
        className
      )}
    >
      {isPositive ? (
        <TrendingUp className="size-3 shrink-0" aria-hidden="true" />
      ) : isNegative ? (
        <TrendingDown className="size-3 shrink-0" aria-hidden="true" />
      ) : null}
      <span>
        {isPositive ? `+${delta} M` : `${delta} M`}
      </span>
    </span>
  );
}

export function OrgTypeBadge({
  type,
  label,
  size = "sm",
  className,
}: {
  type: OrganizationType;
  label?: string;
  size?: "xs" | "sm";
  className?: string;
}) {
  const Icon =
    type === "UNIVERSITY"
      ? GraduationCap
      : type === "CORPORATE"
        ? Building2
        : BookOpen;

  const tone =
    type === "UNIVERSITY"
      ? "border-primary/40 bg-primary/12 text-foreground"
      : type === "CORPORATE"
        ? "border-[var(--color-info)]/40 bg-[var(--color-info-bg)] text-[var(--color-info)]"
        : "border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] text-[var(--color-warning)]";

  return (
    <span
      className={cn(
        "hover-lift-badge inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border font-medium leading-tight",
        size === "xs" ? "px-1.5 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
        tone,
        className
      )}
    >
      <Icon
        className={cn(
          "shrink-0",
          size === "xs" ? "size-3" : "size-3.5",
          type === "UNIVERSITY" ? "text-primary" : ""
        )}
        aria-hidden="true"
      />
      <span>{label ?? type}</span>
    </span>
  );
}
