import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "flex min-h-11 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-base text-foreground placeholder:text-subtle-foreground transition-[border-color,background-color] duration-[120ms] hover:border-border-strong aria-[invalid=true]:border-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-55",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-24 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2.5 text-base text-foreground placeholder:text-subtle-foreground transition-[border-color,background-color] duration-[120ms] hover:border-border-strong aria-[invalid=true]:border-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-55",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "flex min-h-11 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-base text-foreground transition-[border-color,background-color] duration-[120ms] hover:border-border-strong aria-[invalid=true]:border-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-55",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";
