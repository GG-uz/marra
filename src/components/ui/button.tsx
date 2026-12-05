import * as React from "react";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const destructiveClasses =
  "bg-[var(--color-danger-bg)] text-[var(--color-danger)] border border-[var(--color-danger)]/40 hover:bg-[var(--color-danger)]/20 hover:border-[var(--color-danger)]/65 hover:-translate-y-px active:translate-y-0 active:scale-[0.985]";

export const buttonVariants = cva(
  // Hover eases in over 230ms; press snaps in 90ms so the click feels physical.
  // Trailing arrows nudge forward on hover to confirm direction.
  "group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-semibold text-[15px] leading-none tracking-[-0.005em] transition-[background-color,border-color,color,transform,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] active:duration-[90ms] cursor-pointer select-none focus-visible:outline-offset-[3px] disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none [&_svg]:transition-transform [&_svg]:duration-[230ms] [&_svg]:ease-[cubic-bezier(0.16,1,0.3,1)] hover:[&_.lucide-arrow-right]:translate-x-0.5 hover:[&_.lucide-arrow-up-right]:translate-x-px hover:[&_.lucide-arrow-up-right]:-translate-y-px",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground border border-primary/80 shadow-[inset_0_1px_0_var(--color-highlight)] hover:bg-primary-hover hover:-translate-y-px hover:shadow-[inset_0_1px_0_var(--color-highlight),var(--shadow-accent)] active:translate-y-0 active:scale-[0.98] active:shadow-[inset_0_1px_2px_oklch(0%_0_0/0.25)]",
        secondary:
          "bg-surface text-foreground border border-border shadow-[inset_0_1px_0_oklch(100%_0_0/0.04)] hover:bg-surface-raised hover:border-border-strong hover:-translate-y-px hover:shadow-[inset_0_1px_0_oklch(100%_0_0/0.06),var(--shadow-surface)] active:translate-y-0 active:scale-[0.98] active:shadow-none",
        outline:
          "bg-transparent text-foreground border border-border-strong hover:bg-surface hover:border-foreground/40 hover:-translate-y-px active:translate-y-0 active:scale-[0.98]",
        ghost:
          "bg-transparent text-muted-foreground border border-transparent hover:bg-surface hover:text-foreground active:scale-[0.98]",
        destructive: destructiveClasses,
        danger: destructiveClasses,
      },
      size: {
        sm: "min-h-10 px-3.5 text-sm",
        md: "min-h-11 px-5",
        lg: "min-h-12 px-6 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      type = "button",
      loading = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-variant={variant ?? "primary"}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : null}
      {children}
    </button>
  )
);
Button.displayName = "Button";
