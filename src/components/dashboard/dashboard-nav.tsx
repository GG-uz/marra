import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import { cn } from "@/lib/utils";

export function DashboardNav({
  active,
  t,
}: {
  active: "profile" | "teams" | "applications";
  t: Dictionary;
}) {
  const links = [
    { key: "profile" as const, href: "/dashboard", label: t.dashboard.profileTab },
    { key: "teams" as const, href: "/dashboard/teams", label: t.dashboard.teamsTab },
    {
      key: "applications" as const,
      href: "/dashboard/applications",
      label: t.dashboard.applicationsTab,
    },
  ];

  return (
    <nav
      aria-label="Bank dashboard sections"
      className="flex flex-wrap gap-2 border-b border-border pb-4"
    >
      {links.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          className={cn(
            "inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-4 text-sm font-medium transition-colors duration-[120ms]",
            active === item.key
              ? "bg-primary text-primary-foreground"
              : "bg-surface text-muted-foreground hover:bg-surface-raised hover:text-foreground"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
