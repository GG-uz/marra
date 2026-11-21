import Link from "next/link";
import { Building2, Users, ClipboardList } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { cn } from "@/lib/utils";

export function DashboardNav({
  active,
  t,
}: {
  active: "profile" | "teams" | "applications";
  t: Dictionary;
}) {
  const links = [
    {
      key: "profile" as const,
      href: "/dashboard",
      label: t.dashboard.profileTab,
      icon: Building2,
    },
    {
      key: "teams" as const,
      href: "/dashboard/teams",
      label: t.dashboard.teamsTab,
      icon: Users,
    },
    {
      key: "applications" as const,
      href: "/dashboard/applications",
      label: t.dashboard.applicationsTab,
      icon: ClipboardList,
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav
        aria-label="Bank dashboard sections"
        className="inline-flex w-full flex-wrap gap-1.5 rounded-[var(--radius-lg)] border border-border bg-surface p-1.5 sm:w-auto"
      >
        {links.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] px-4 text-sm font-medium transition-[background-color,color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] sm:flex-none cursor-pointer",
                isActive
                  ? "bg-primary text-primary-foreground shadow-[0_6px_18px_-8px_var(--color-accent)]"
                  : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <TelegramSupportLink t={t} variant="compact" />
    </div>
  );
}
