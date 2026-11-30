import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "hover-lift-badge inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[13px] font-medium leading-tight whitespace-nowrap transition-colors duration-[230ms]",
  {
    variants: {
      variant: {
        neutral: "bg-surface text-muted-foreground border-border",
        live: "bg-primary text-primary-foreground border-transparent font-semibold shadow-[0_0_16px_-4px_var(--color-accent)]",
        success:
          "bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success)]/35",
        warning:
          "bg-[var(--color-warning-bg)] text-[var(--color-warning)] border-[var(--color-warning)]/35",
        danger:
          "bg-[var(--color-danger-bg)] text-[var(--color-danger)] border-[var(--color-danger)]/35",
        info: "bg-[var(--color-info-bg)] text-[var(--color-info)] border-[var(--color-info)]/35",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {variant === "live" ? (
        <span className="bsl-live-dot" aria-hidden="true" />
      ) : null}
      {children}
    </span>
  );
}
