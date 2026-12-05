import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, ClipboardList, Shield, Swords, Users } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getBankDashboardData, listMatchChallenges } from "@/lib/db/queries";
import { formatCityName } from "@/lib/constants/cities";
import { Badge } from "@/components/ui/badge";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { BankEmblem } from "@/components/league/bank-emblem";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { BankProfilePanel } from "@/components/dashboard/bank-profile-panel";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Кабинет организации" },
    uz: { title: "Taşkilot kabineti" },
  });
}

export default async function DashboardPage() {
  const [{ locale, t }, user] = await Promise.all([getServerI18n(), getCurrentUser()]);
  if (!user) redirect("/login");
  if (user.role === "ORGANIZER") redirect("/organizer");
  if (user.role === "SUPER_ADMIN" && !user.bankId) redirect("/admin");
  if (!user.bankId) {
    return (
      <div className="bsl-container py-12">
        <p className="text-muted-foreground">{t.common.noData}</p>
      </div>
    );
  }

  const [data, challengesData] = await Promise.all([
    getBankDashboardData(user.bankId, user),
    listMatchChallenges(user).catch(() => ({
      challenges: [],
      incoming: [],
      outgoing: [],
    })),
  ]);
  if (!data.bank) redirect("/");

  if (user.role === "ORG_MANAGER" && data.bank.status !== "VERIFIED") {
    return (
      <div className="bsl-container flex flex-col gap-5 py-14">
        <div
          role="alert"
          className="max-w-xl rounded-[var(--radius-md)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] p-6 text-base text-[var(--color-danger)]"
        >
          {t.dashboard.suspendedBanner}
        </div>
        <TelegramSupportLink t={t} variant="auth" className="max-w-xl" />
      </div>
    );
  }

  const pendingEntriesCount = data.entries.filter(
    (e) => e.status === "PENDING"
  ).length;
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
                {t.dashboard.title}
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
        active="profile"
        pendingChallengesCount={pendingIncomingChallengesCount}
        t={t}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ScrollReveal variant="card" staggerIndex={0} className="h-full">
          <Link
            href="/dashboard/teams"
            className="bsl-card-interactive hover-lift-card group flex h-full flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-subtle-foreground">
                <Shield className="size-4 text-primary" aria-hidden="true" />
                {t.banksPage.teamsCount}
              </span>
              <ArrowUpRight
                className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums-mono font-display text-3xl font-extrabold text-foreground">
              {data.teams.length}
            </p>
          </Link>
        </ScrollReveal>

        <ScrollReveal variant="card" staggerIndex={1} className="h-full">
          <Link
            href="/dashboard/teams"
            className="bsl-card-interactive hover-lift-card group flex h-full flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-subtle-foreground">
                <Users className="size-4 text-primary" aria-hidden="true" />
                {t.dashboard.playersLabel}
              </span>
              <ArrowUpRight
                className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums-mono font-display text-3xl font-extrabold text-foreground">
              {data.players.length}
            </p>
          </Link>
        </ScrollReveal>

        <ScrollReveal variant="card" staggerIndex={2} className="h-full">
          <Link
            href="/dashboard/applications"
            className="bsl-card-interactive hover-lift-card group flex h-full flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-subtle-foreground">
                <ClipboardList className="size-4 text-primary" aria-hidden="true" />
                {t.nav.applications}
              </span>
              <div className="flex items-center gap-2">
                {pendingEntriesCount > 0 ? (
                  <Badge variant="warning">{pendingEntriesCount}</Badge>
                ) : null}
                <ArrowUpRight
                  className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
            </div>
            <p className="tabular-nums-mono font-display text-3xl font-extrabold text-foreground">
              {data.entries.length}
            </p>
          </Link>
        </ScrollReveal>

        <ScrollReveal variant="card" staggerIndex={3} className="h-full">
          <Link
            href="/dashboard/challenges"
            className="bsl-card-interactive hover-lift-card group flex h-full flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-subtle-foreground">
                <Swords className="size-4 text-primary" aria-hidden="true" />
                {t.marra.ops.challenges.tabLabel}
              </span>
              <div className="flex items-center gap-2">
                {pendingIncomingChallengesCount > 0 ? (
                  <Badge variant="warning">
                    {pendingIncomingChallengesCount}
                  </Badge>
                ) : null}
                <ArrowUpRight
                  className="size-4 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
            </div>
            <p className="tabular-nums-mono font-display text-3xl font-extrabold text-foreground">
              {challengesData.challenges.length}
            </p>
          </Link>
        </ScrollReveal>
      </div>

      <BankProfilePanel bank={data.bank} locale={locale} t={t} />
    </div>
  );
}
