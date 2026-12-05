import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { formatCityName } from "@/lib/constants/cities";
import {
  getBankDashboardData,
  listDisciplines,
  listMatchChallenges,
} from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import { BankEmblem } from "@/components/league/bank-emblem";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { TeamsPanel } from "@/components/dashboard/teams-panel";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Команды и игроки" },
    uz: { title: "Jamoalar va öyinçilar" },
  });
}

export default async function DashboardTeamsPage() {
  const [{ locale, t }, user] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
  ]);
  if (!user) redirect("/login");
  if (!user.bankId) redirect("/dashboard");

  const [data, disciplinesData, challengesData] = await Promise.all([
    getBankDashboardData(user.bankId, user),
    listDisciplines({ onlyActive: true }),
    listMatchChallenges(user).catch(() => ({
      challenges: [],
      incoming: [],
      outgoing: [],
    })),
  ]);
  if (!data.bank) redirect("/");
  if (user.role === "ORG_MANAGER" && data.bank.status !== "VERIFIED") {
    redirect("/dashboard");
  }

  const pendingIncomingChallengesCount = challengesData.incoming.filter(
    (c) => c.status === "PENDING"
  ).length;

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
                {t.dashboard.teamsTab}
              </h1>
              <Badge variant="success">{t.common.verified}</Badge>
            </div>
            <p className="truncate text-sm text-muted-foreground sm:text-base">
              {data.bank.name} · {formatCityName(data.bank.city, locale)}
            </p>
          </div>
        </div>

        <Link
          href={`/organizations/${data.bank.slug}`}
          className="group inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-border-strong hover:bg-surface-raised hover:text-foreground"
        >
          <span>{t.dashboard.openBankProfile}</span>
          <ArrowUpRight
            className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
            aria-hidden="true"
          />
        </Link>
      </div>

      <DashboardNav
        active="teams"
        pendingChallengesCount={pendingIncomingChallengesCount}
        t={t}
      />
      <TeamsPanel
        teams={data.teams}
        players={data.players}
        disciplines={disciplinesData.disciplines}
        organizationType={data.bank.type}
        locale={locale}
        t={t}
      />
    </div>
  );
}
