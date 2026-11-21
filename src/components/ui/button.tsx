import * as React from "react";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const destructiveClasses =
  "bg-[var(--color-danger-bg)] text-[var(--color-danger)] border border-[var(--color-danger)]/40 hover:bg-[var(--color-danger)]/20 hover:border-[var(--color-danger)]/65 hover:-translate-y-px active:translate-y-0 active:scale-[0.985]";

export const buttonVariants = cva(
  "group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-semibold text-[15px] leading-none transition-[background-color,border-color,color,transform,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer select-none disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none [&_svg]:transition-transform [&_svg]:duration-[230ms] [&_svg]:ease-[cubic-bezier(0.16,1,0.3,1)]",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground border border-primary/80 hover:bg-primary-hover hover:-translate-y-px hover:shadow-[var(--shadow-accent)] active:translate-y-0 active:scale-[0.985]",
        secondary:
          "bg-surface text-foreground border border-border hover:bg-surface-raised hover:border-border-strong hover:-translate-y-px hover:shadow-[var(--shadow-surface)] active:translate-y-0 active:scale-[0.985]",
        outline:
          "bg-transparent text-foreground border border-border-strong hover:bg-surface hover:border-foreground/40 hover:-translate-y-px active:translate-y-0 active:scale-[0.985]",
        ghost:
          "bg-transparent text-muted-foreground border border-transparent hover:bg-surface hover:text-foreground active:scale-[0.985]",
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
