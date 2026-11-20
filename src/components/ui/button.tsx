import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-medium text-[15px] leading-none transition-[background-color,border-color,color,transform] duration-[120ms] ease-out cursor-pointer disabled:pointer-events-none disabled:opacity-55 disabled:cursor-not-allowed active:translate-y-[1px]",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground border border-transparent hover:bg-primary-hover",
        secondary:
          "bg-surface text-foreground border border-border hover:bg-surface-raised hover:border-border-strong",
        outline:
          "bg-transparent text-foreground border border-border-strong hover:bg-surface",
        ghost:
          "bg-transparent text-muted-foreground border border-transparent hover:bg-surface hover:text-foreground",
        danger:
          "bg-[var(--color-danger-bg)] text-[var(--color-danger)] border border-[var(--color-danger)]/40 hover:bg-[var(--color-danger)]/20",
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
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";
