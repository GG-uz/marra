import { ExternalLink, Send } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import { getSupportTelegramConfig } from "@/lib/config/support";
import { cn } from "@/lib/utils";

export type TelegramSupportVariant = "footer" | "auth" | "compact";

export function TelegramSupportLink({
  t,
  variant = "compact",
  className,
}: {
  t: Dictionary;
  variant?: TelegramSupportVariant;
  className?: string;
}) {
  const support = getSupportTelegramConfig();

  if (variant === "footer") {
    return (
      <a
        href={support.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-muted-foreground transition-colors duration-[180ms] hover:text-foreground md:min-h-0",
          className
        )}
      >
        <Send className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>{t.support.telegramLabel}</span>
        <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
      </a>
    );
  }

  if (variant === "auth") {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5",
          className
        )}
      >
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">
            {t.support.contactAdminTitle}
          </p>
          <p className="text-sm text-muted-foreground">
            {t.support.contactAdminSubtitle}
          </p>
        </div>
        <div>
          <a
            href={support.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border-strong bg-elevated px-4 py-2 text-sm font-semibold text-foreground transition-colors duration-[180ms] hover:border-primary/60 hover:bg-surface-raised"
          >
            <Send className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t.support.contactAdminAction}</span>
            <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  // Compact variant for authenticated dashboards (Bank Manager, Organizer, Admin)
  return (
    <a
      href={support.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-sm font-medium text-foreground transition-colors duration-[180ms] hover:border-primary/60 hover:text-primary",
        className
      )}
    >
      <Send className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span>{t.support.dashboardHelp}</span>
      <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
    </a>
  );
}
