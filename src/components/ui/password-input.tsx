"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  showPasswordLabel: string;
  hidePasswordLabel: string;
}

/**
 * Accessible password input with show/hide visibility toggle.
 * Defaults to masked (`type="password"`), preserves browser autofill & password manager metadata,
 * supports keyboard navigation and screen readers, and never logs or persists password state.
 */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  PasswordInputProps
>(
  (
    {
      className,
      showPasswordLabel,
      hidePasswordLabel,
      disabled,
      id,
      ...props
    },
    ref
  ) => {
    const [visible, setVisible] = React.useState(false);
    const toggleLabel = visible ? hidePasswordLabel : showPasswordLabel;

    return (
      <div className="relative flex items-center">
        <Input
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          disabled={disabled}
          className={cn("pr-11", className)}
          {...props}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label={toggleLabel}
          aria-pressed={visible}
          aria-controls={id}
          title={toggleLabel}
          onClick={() => setVisible((prev) => !prev)}
          className="absolute right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-subtle-foreground transition-colors duration-[180ms] hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  }
);

PasswordInput.displayName = "PasswordInput";
