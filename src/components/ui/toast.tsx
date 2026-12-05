"use client";

import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function ToastBanner({
  kind = "success",
  message,
  onDismiss,
  className,
}: {
  kind?: "success" | "error";
  message: string;
  onDismiss?: () => void;
  className?: string;
}) {
  const isError = kind === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "bsl-enter flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm",
        isError
          ? "border-[var(--color-danger)]/45 bg-[var(--color-danger-bg)] text-[var(--color-danger)]"
          : "border-[var(--color-success)]/45 bg-[var(--color-success-bg)] text-[var(--color-success)]",
        className
      )}
    >
      <span className="inline-flex items-center gap-2">
        {isError ? (
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
        )}
        <span>{message}</span>
      </span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={
            typeof document !== "undefined" && document.documentElement.lang === "uz"
              ? "Bildirişnomani yopiş"
              : "Закрыть уведомление"
          }
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] opacity-80 transition-opacity duration-[220ms] hover:opacity-100 cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
