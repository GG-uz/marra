import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getBankDashboardData } from "@/lib/db/queries";
import { formatCityName } from "@/lib/constants/cities";
import { Badge } from "@/components/ui/badge";
import { BankEmblem } from "@/components/league/bank-emblem";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { ApplicationsPanel } from "@/components/dashboard/applications-panel";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Заявки на турниры" },
    uz: { title: "Turnirlarga arizalar" },
  });
}

export default async function DashboardApplicationsPage() {
  const [{ locale, t }, user] = await Promise.all([getServerI18n(), getCurrentUser()]);
  if (!user) redirect("/login");
  if (!user.bankId) redirect("/dashboard");

  const data = await getBankDashboardData(user.bankId, user);
  if (!data.bank) redirect("/");
  if (user.role === "ORG_MANAGER" && data.bank.status !== "VERIFIED") {
    redirect("/dashboard");
  }

  return (
    <div className="bsl-container flex flex-col gap-7 py-10 sm:gap-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div className="flex min-w-0 items-center gap-4">
          <BankEmblem
            name={data.bank.name}
            shortName={data.bank.short_name}
            logoUrl={data.bank.logo_url}
            size="md"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold text-foreground sm:text-4xl">
                {t.dashboard.applicationsTab}
              </h1>
              <Badge variant="success">{t.common.verified}</Badge>
            </div>
            <p className="truncate text-sm text-muted-foreground sm:text-base">
              {data.bank.name} · {formatCityName(data.bank.city, locale)}
            </p>
          </div>
        </div>

        <Link
          href={`/banks/${data.bank.slug}`}
          className="group inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-border-strong hover:bg-surface-raised hover:text-foreground"
        >
          <span>{t.dashboard.openBankProfile}</span>
          <ArrowUpRight
            className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
            aria-hidden="true"
          />
        </Link>
      </div>

      <DashboardNav active="applications" t={t} />
      <ApplicationsPanel
        teams={data.teams}
        players={data.players}
        openTournaments={data.openTournaments}
        entries={data.entries}
        t={t}
      />
    </div>
  );
}
