import * as React from "react";
import { cn } from "@/lib/utils";
import { DateTimeInput } from "@/components/ui/date-time-input";

const fieldControlClasses =
  "flex min-h-11 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-base text-foreground placeholder:text-subtle-foreground transition-[border-color,background-color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-border-strong hover:bg-surface-raised/55 focus:border-primary/80 focus:bg-surface-raised/75 focus:shadow-[0_0_0_3px_var(--color-accent-a16)] aria-[invalid=true]:border-[var(--color-danger)] disabled:cursor-not-allowed disabled:opacity-55";

// Native file inputs: keep the picker button and file name readable instead of clipped.
const fileControlClasses =
  "cursor-pointer items-center py-1.5 text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-[var(--radius-sm)] file:border-0 file:bg-surface-raised file:px-3 file:py-2 file:text-sm file:font-semibold file:text-foreground";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) =>
    // Dates and times get the site's own calendar instead of the browser's.
    type === "date" || type === "datetime-local" ? (
      <DateTimeInput ref={ref} type={type as "date" | "datetime-local"} className={className} {...props} />
    ) : (
      <input
        ref={ref}
        type={type}
        className={cn(
          fieldControlClasses,
          type === "file" && fileControlClasses,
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
      className={cn(fieldControlClasses, "min-h-24 py-2.5", className)}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export { Select, type SelectProps } from "@/components/ui/select";
