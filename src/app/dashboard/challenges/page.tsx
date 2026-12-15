import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getBankDashboardData,
  listDisciplines,
  listMatchChallenges,
  listPublicBanks,
} from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import { BankEmblem } from "@/components/league/bank-emblem";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { ChallengesPanel } from "@/components/dashboard/challenges-panel";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Вызовы на матчи" },
    uz: { title: "Öyinga çaqiruvlar" },
  });
}

export default async function DashboardChallengesPage() {
  const [{ locale, t }, user] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
  ]);
  if (!user) redirect("/login");
  if (!user.bankId) redirect("/dashboard");

  const [data, challengesData, disciplinesData, verifiedOrgs] =
    await Promise.all([
      getBankDashboardData(user.bankId, user),
      listMatchChallenges(user),
      listDisciplines({ onlyActive: true, category: "SPORTS" }),
      listPublicBanks(),
    ]);

  if (!data.bank) redirect("/");
  if (user.role === "ORG_MANAGER" && data.bank.status !== "VERIFIED") {
    redirect("/dashboard");
  }

  const sportsEloDisciplines = disciplinesData.disciplines.filter(
    (d) => d.category === "SPORTS" && d.defaultScoringMode === "ELO"
  );
  // Challenges stay inside the division: university vs university,
  // company vs company, school vs school.
  const ownType = data.bank.type;
  const typeText = t.marra.ops.challenges.byType[ownType];
  const opponentOrgs = verifiedOrgs
    .filter((o) => o.id !== data.bank!.id && o.organizationType === ownType)
    .map((o) => ({
      id: o.id,
      name: o.name,
      shortName: o.shortName,
      city: o.city,
    }));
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
                {typeText.title}
              </h1>
              <Badge variant="success">{t.common.verified}</Badge>
            </div>
            <p className="text-sm text-muted-foreground sm:text-base">
              {typeText.subtitle}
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
        active="challenges"
        pendingChallengesCount={pendingIncomingChallengesCount}
        t={t}
      />

      <ChallengesPanel
        disciplines={sportsEloDisciplines}
        ownTeams={data.teams}
        opponentOrgs={opponentOrgs}
        typeText={typeText}
        incoming={challengesData.incoming}
        outgoing={challengesData.outgoing}
        locale={locale}
        t={t}
      />
    </div>
  );
}
