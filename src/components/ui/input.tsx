import * as React from "react";
import { cn } from "@/lib/utils";

const fieldControlClasses =
  "flex min-h-11 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-base text-foreground placeholder:text-subtle-foreground transition-[border-color,background-color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-border-strong hover:bg-surface-raised/55 focus:border-primary/80 focus:bg-surface-raised/75 focus:shadow-[0_0_0_3px_var(--color-accent-a16)] aria-[invalid=true]:border-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-55";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(fieldControlClasses, className)}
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
      className={cn(fieldControlClasses, "min-h-24 py-2.5", className)}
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
      className={cn(fieldControlClasses, "cursor-pointer", className)}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";
