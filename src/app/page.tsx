import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  ClipboardList,
  Trophy,
} from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getHomepageData } from "@/lib/db/queries";
import { formatTashkentDate, formatTashkentDateTime } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { BankEmblem } from "@/components/league/bank-emblem";
import { RankBadge } from "@/components/league/rank-badge";
import { MatchStatusBadge, TournamentStatusBadge } from "@/components/league/status-badges";
import { MatchRow } from "@/components/league/match-row";
import { MarraLogo } from "@/components/brand/marra-logo";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ locale, t }, data] = await Promise.all([
    getServerI18n(),
    getHomepageData(),
  ]);

  const scoreboardMatches =
    data.featuredMatches.length > 0
      ? data.featuredMatches
      : data.recentResults.slice(0, 3);

  return (
    <div className="flex flex-col">
      {/* Asymmetric Broadcast Hero — fits cleanly above the fold at 1280x800 without second section peeking */}
      <section className="flex border-b border-border bg-background lg:min-h-[calc(100dvh-72px)] lg:items-center">
        <div className="bsl-container py-12 lg:py-16">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col gap-6 lg:col-span-7">
              <MarraLogo
                variant="full"
                theme="dark"
                size="lg"
                alt={t.brand.name}
                priority
              />

              <h1 className="max-w-[20ch] text-balance font-display text-[clamp(2.15rem,4.1vw,3.6rem)] font-extrabold leading-[1.12] tracking-[-0.025em] text-foreground">
                {t.home.heroTitle}
              </h1>

              <p className="max-w-[54ch] text-lg leading-[1.55] text-muted-foreground">
                {t.home.heroLead}
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href="/register"
                  className={`${buttonVariants({ variant: "primary", size: "lg" })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaPrimary}</span>
                  <ArrowRight
                    className="size-4 shrink-0 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/tournaments"
                  className={`${buttonVariants({
                    variant: "secondary",
                    size: "lg",
                  })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaSecondary}</span>
                </Link>
              </div>

              <div className="flex flex-col gap-1.5 border-l-2 border-primary pl-4 text-sm text-subtle-foreground">
                <span className="font-medium text-foreground">
                  {t.home.heroLaunchStage}
                </span>
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {t.home.heroCapabilities.map((item) => (
                    <li key={item} className="inline-flex items-center gap-2">
                      <span
                        className="h-1 w-1 shrink-0 rounded-full bg-subtle-foreground/60"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="flex flex-col rounded-[var(--radius-lg)] border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border px-5 py-4">
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {t.home.scoreboardTitle}
                  </h2>
                  <Link
                    href="/tournaments"
                    className="text-sm font-medium text-muted-foreground hover:text-foreground"
                  >
                    {t.common.viewAll}
                  </Link>
                </div>

                {scoreboardMatches.length === 0 ? (
                  <div className="px-5 py-8 text-[15px] text-muted-foreground">
                    {t.home.scoreboardEmpty}
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {scoreboardMatches.map((m) => (
                      <Link
                        key={m.id}
                        href={`/matches/${m.id}`}
                        className={`flex flex-col gap-2.5 px-5 py-4 transition-colors duration-[230ms] hover:bg-surface-raised ${
                          m.status === "LIVE"
                            ? "border-l-2 border-l-primary bg-surface-raised/35"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-subtle-foreground">
                            {m.tournamentName}
                          </span>
                          <MatchStatusBadge status={m.status} t={t} />
                        </div>

                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                          <span className="truncate text-right text-[15px] font-semibold text-foreground">
                            {m.homeTeamName ?? m.homePlaceholder ?? t.common.tba}
                          </span>
                          <span className="tabular-nums-mono rounded-[var(--radius-sm)] border border-border bg-background px-2.5 py-1 text-base font-bold text-foreground">
                            {m.homeScore !== null && m.awayScore !== null
                              ? `${m.homeScore} : ${m.awayScore}`
                              : "vs"}
                          </span>
                          <span className="truncate text-left text-[15px] font-semibold text-foreground">
                            {m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-subtle-foreground">
                          <span className="tabular-nums-mono">
                            {formatTashkentDateTime(m.scheduledAt, locale)}
                          </span>
                          <span className="truncate">
                            {m.venueName ?? t.common.tba}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Current & Upcoming Tournaments */}
      <section className="bsl-container py-16">
        <ScrollReveal
          variant="heading"
          className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
        >
          <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">
            {t.home.tournamentsHeading}
          </h2>
          <Link
            href="/tournaments"
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t.common.viewAll}
          </Link>
        </ScrollReveal>

        {data.tournaments.length === 0 ? (
          <ScrollReveal variant="copy">
            <p className="text-muted-foreground">{t.home.tournamentsEmpty}</p>
          </ScrollReveal>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {data.tournaments.map((trn, index) => (
              <ScrollReveal
                key={trn.id}
                variant="card"
                staggerIndex={index % 2}
                className="h-full"
              >
                <Link
                  href={`/tournaments/${trn.id}`}
                  className="bsl-card-interactive group flex h-full cursor-pointer flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-subtle-foreground">
                        {trn.seasonName}
                      </span>
                      <div className="flex items-center gap-2">
                        <TournamentStatusBadge status={trn.status} t={t} />
                        <ArrowUpRight
                          className="size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                    <h3 className="font-display text-2xl font-bold text-foreground transition-colors duration-[230ms] group-hover:text-foreground">
                      {trn.name}
                    </h3>
                    <p className="line-clamp-2 text-[15px] text-muted-foreground">
                      {locale === "uz"
                        ? trn.descriptionUz || trn.descriptionRu
                        : trn.descriptionRu}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm sm:grid-cols-3">
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {t.tournamentsPage.formatLabel}
                      </span>
                      <span className="font-medium text-foreground">
                        {t.tournamentFormat[trn.format]}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {t.tournamentsPage.teams}
                      </span>
                      <span className="tabular-nums-mono font-semibold text-foreground">
                        {trn.approvedTeamsCount} / {trn.maxTeams}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {trn.championTeamName
                          ? t.tournamentsPage.champion
                          : t.tournamentsPage.startDate}
                      </span>
                      <span className="truncate font-medium text-foreground">
                        {trn.championTeamName ??
                          formatTashkentDate(trn.startsAt, locale)}
                      </span>
                    </div>
                  </div>
                </Link>
              </ScrollReveal>
            ))}
          </div>
        )}
      </section>

      {/* Recent Results + Season Rankings Split Band */}
      <section className="border-y border-border bg-surface/40 py-16">
        <div className="bsl-container grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <ScrollReveal
              variant="heading"
              className="flex items-end justify-between gap-4 border-b border-border pb-4"
            >
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {t.home.resultsHeading}
              </h2>
              <Link
                href="/tournaments"
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t.common.viewAll}
              </Link>
            </ScrollReveal>

            {data.recentResults.length === 0 ? (
              <ScrollReveal variant="copy">
                <p className="text-muted-foreground">{t.home.resultsEmpty}</p>
              </ScrollReveal>
            ) : (
              <ScrollReveal variant="panel" delayMs={120}>
                <div className="flex flex-col gap-2.5 sm:gap-0 sm:overflow-hidden sm:rounded-[var(--radius-md)] sm:border sm:border-border sm:bg-background [&>a:last-child>div:first-child]:sm:border-b-0">
                  {data.recentResults.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      locale={locale}
                      t={t}
                      showTournament
                    />
                  ))}
                </div>
              </ScrollReveal>
            )}
          </div>

          <div className="flex flex-col gap-5 lg:col-span-5">
            <ScrollReveal
              variant="heading"
              delayMs={120}
              className="flex items-end justify-between gap-4 border-b border-border pb-4"
            >
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {t.home.rankingsHeading}
              </h2>
              <Link
                href="/rankings"
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t.common.viewAll}
              </Link>
            </ScrollReveal>

            {data.rankings.length === 0 ? (
              <ScrollReveal variant="copy">
                <p className="text-muted-foreground">{t.home.rankingsEmpty}</p>
              </ScrollReveal>
            ) : (
              <ScrollReveal variant="panel" delayMs={220}>
                <DataTableWrap>
                  <DataTable>
                    <thead>
                      <tr>
                        <DataTh className="w-12">{t.rankingsPage.cols.rank}</DataTh>
                        <DataTh>{t.rankingsPage.cols.bank}</DataTh>
                        <DataTh align="right" className="hidden sm:table-cell">
                          {t.rankingsPage.cols.titles}
                        </DataTh>
                        <DataTh align="right" className="text-foreground">
                          {t.rankingsPage.cols.points}
                        </DataTh>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rankings.map((row) => {
                        const isLeader = row.rank === 1;
                        return (
                          <tr
                            key={row.bankId}
                            className={`bsl-row-interactive ${
                              isLeader ? "bg-primary/[0.06]" : ""
                            }`}
                          >
                            <DataTd
                              className={
                                isLeader
                                  ? "border-l-[3px] border-l-primary"
                                  : "border-l-[3px] border-l-transparent"
                              }
                            >
                              <RankBadge rank={row.rank} />
                            </DataTd>
                            <DataTd>
                              <Link
                                href={`/banks/${row.bankSlug}`}
                                className="group inline-flex items-center gap-2.5 hover:text-primary"
                              >
                                <BankEmblem
                                  name={row.bankName}
                                  shortName={row.shortName}
                                  logoUrl={row.logoUrl}
                                  size="sm"
                                />
                                <span
                                  className={`text-sm text-foreground transition-colors group-hover:text-primary sm:text-[15px] ${
                                    isLeader ? "font-bold" : "font-medium"
                                  }`}
                                >
                                  {row.bankName}
                                </span>
                              </Link>
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono hidden text-sm text-muted-foreground sm:table-cell"
                            >
                              {row.championships}
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono font-extrabold text-foreground"
                            >
                              {row.totalPoints}
                            </DataTd>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </DataTableWrap>
              </ScrollReveal>
            )}
          </div>
        </div>
      </section>

      {/* Participating Banks Preview */}
      <section className="bsl-container py-16">
        <ScrollReveal
          variant="heading"
          className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
        >
          <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">
            {t.home.banksHeading}
          </h2>
          <Link
            href="/banks"
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t.common.viewAll}
          </Link>
        </ScrollReveal>

        {data.banks.length === 0 ? (
          <ScrollReveal variant="copy">
            <p className="text-muted-foreground">{t.home.banksEmpty}</p>
          </ScrollReveal>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.banks.map((bank, index) => (
              <ScrollReveal
                key={bank.id}
                variant="card"
                staggerIndex={index % 4}
                className="h-full"
              >
                <Link
                  href={`/banks/${bank.slug}`}
                  className="bsl-card-interactive group flex h-full cursor-pointer items-center gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                >
                  <div className="shrink-0 transition-transform duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5">
                    <BankEmblem
                      name={bank.name}
                      shortName={bank.shortName}
                      logoUrl={bank.logoUrl}
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate font-semibold text-foreground">
                        {bank.name}
                      </span>
                      <ArrowUpRight
                        className="mt-0.5 size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="text-sm text-subtle-foreground">
                      {bank.city}
                    </span>
                    <span className="tabular-nums-mono mt-1 text-xs font-medium text-muted-foreground">
                      {bank.totalRankingPoints} {t.common.pointsShort}
                    </span>
                  </div>
                </Link>
              </ScrollReveal>
            ))}
          </div>
        )}
      </section>

      {/* Integrated Product Explanation (#about-marra) & Operational Workflow (#how-it-works) */}
      <section
        id="about-marra"
        aria-labelledby="about-marra-heading"
        className="border-y border-border bg-surface/40 py-14 lg:py-16"
      >
        <div className="bsl-container flex flex-col gap-12">
          {/* Part 1: Compact About MARRA & Honest Launch-Stage Positioning */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-10">
            <ScrollReveal variant="heading" className="lg:col-span-5">
              <h2
                id="about-marra-heading"
                className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl"
              >
                {t.home.aboutHeading}
              </h2>
            </ScrollReveal>
            <ScrollReveal
              variant="copy"
              delayMs={160}
              className="flex flex-col gap-4 lg:col-span-7"
            >
              <p className="max-w-[66ch] text-base leading-[1.6] text-muted-foreground sm:text-[17px]">
                {t.home.aboutLead}
              </p>
              <p className="max-w-[64ch] border-l-2 border-primary pl-4 text-sm leading-[1.55] text-foreground">
                {t.home.aboutLaunchNote}
              </p>
            </ScrollReveal>
          </div>

          {/* Part 2: Three Stakeholder Perspectives (Open Hairline Columns, No Nested Cards) */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-9">
            {t.home.audienceGroups.map((group, index) => {
              const RoleIcon =
                group.icon === "clipboard"
                  ? ClipboardList
                  : group.icon === "building"
                    ? Building2
                    : Trophy;
              return (
                <ScrollReveal
                  key={group.title}
                  variant="card"
                  staggerIndex={index}
                  className="flex flex-col gap-3 border-t border-border pt-5"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex size-8.5 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground">
                      <RoleIcon className="size-4.5" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <h3 className="font-display text-lg font-bold leading-snug text-foreground sm:text-[19px]">
                        {group.title}
                      </h3>
                      <span className="text-xs leading-snug text-subtle-foreground">
                        {group.workspace}
                      </span>
                    </div>
                  </div>
                  <p className="text-[14.5px] leading-[1.55] text-muted-foreground">
                    {group.summary}
                  </p>
                  <ul className="mt-0.5 flex flex-col gap-2">
                    {group.points.map((point) => (
                      <li
                        key={point}
                        className="flex items-start gap-2.5 text-[13.5px] leading-[1.45] text-subtle-foreground"
                      >
                        <span
                          className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </ScrollReveal>
              );
            })}
          </div>

          {/* Part 3: Dedicated #how-it-works 4-Step Sequential Workflow + Next-Step CTA */}
          <div
            id="how-it-works"
            className="rounded-[var(--radius-lg)] border border-border bg-background p-6 sm:p-8"
          >
            <ScrollReveal variant="heading">
              <h3 className="mb-6 font-display text-xl font-bold tracking-[-0.015em] text-foreground sm:text-2xl">
                {t.home.workflowHeading}
              </h3>
            </ScrollReveal>

            <ol className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {t.home.workflowSteps.map((step, index) => (
                <ScrollReveal
                  key={step.title}
                  as="li"
                  variant="card"
                  staggerIndex={index}
                  className="flex flex-col gap-2.5 border-t border-border pt-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="tabular-nums-mono text-2xl font-bold leading-none text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-xs text-subtle-foreground">
                      {step.actor}
                    </span>
                  </div>
                  <h4 className="font-display text-lg font-bold leading-snug text-foreground">
                    {step.title}
                  </h4>
                  <p className="text-[14.5px] leading-[1.55] text-muted-foreground">
                    {step.body}
                  </p>
                </ScrollReveal>
              ))}
            </ol>

            <ScrollReveal
              variant="block"
              delayMs={150}
              className="mt-7 flex flex-col gap-4 border-t border-border pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
            >
              <span className="text-sm text-subtle-foreground">
                {t.home.workflowCtaNote}
              </span>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                <Link
                  href="/register"
                  className={`${buttonVariants({ variant: "primary", size: "md" })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaPrimary}</span>
                  <ArrowRight
                    className="size-4 shrink-0 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/tournaments"
                  className={`${buttonVariants({ variant: "secondary", size: "md" })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaSecondary}</span>
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>
    </div>
  );
}
