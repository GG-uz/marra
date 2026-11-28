import Link from "next/link";
import { Building2, Users, ClipboardList, Swords } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import { Badge } from "@/components/ui/badge";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { cn } from "@/lib/utils";

export function DashboardNav({
  active,
  pendingChallengesCount = 0,
  t,
}: {
  active: "profile" | "teams" | "applications" | "challenges";
  pendingChallengesCount?: number;
  t: Dictionary;
}) {
  const links = [
    {
      key: "profile" as const,
      href: "/dashboard",
      label: t.dashboard.profileTab,
      icon: Building2,
      badge: 0,
    },
    {
      key: "teams" as const,
      href: "/dashboard/teams",
      label: t.dashboard.teamsTab,
      icon: Users,
      badge: 0,
    },
    {
      key: "challenges" as const,
      href: "/dashboard/challenges",
      label: t.marra.ops.challenges.tabLabel,
      icon: Swords,
      badge: pendingChallengesCount,
    },
    {
      key: "applications" as const,
      href: "/dashboard/applications",
      label: t.dashboard.applicationsTab,
      icon: ClipboardList,
      badge: 0,
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav
        aria-label="Organization dashboard sections"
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
              {item.badge > 0 ? (
                <Badge variant={isActive ? "neutral" : "warning"}>
                  {item.badge}
                </Badge>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <TelegramSupportLink t={t} variant="compact" />
    </div>
  );
}
