import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getPublicBankBySlug } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { isSafeHttpUrl } from "@/lib/validation/schemas";
import { BankEmblem } from "@/components/league/bank-emblem";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { Tooltip } from "@/components/ui/tooltip";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Профиль банка",
};

export default async function BankDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ locale, t }, { slug }] = await Promise.all([
    getServerI18n(),
    params,
  ]);
  const data = await getPublicBankBySlug(slug);
  if (!data) notFound();

  const { bank, teams, awards, totalRankingPoints } = data;
  const description =
    locale === "uz"
      ? bank.descriptionUz || bank.descriptionRu
      : bank.descriptionRu;

  return (
    <div className="bsl-container py-10 sm:py-12">
      <div className="flex flex-col gap-6 border-b border-border pb-8 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-5">
          <BankEmblem
            name={bank.name}
            shortName={bank.shortName}
            logoUrl={bank.logoUrl}
            size="lg"
          />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
                {bank.name}
              </h1>
              <Badge variant="success">{t.common.verified}</Badge>
            </div>
            <p className="max-w-[64ch] text-base text-muted-foreground">
              {description || t.common.noData}
            </p>
            <div className="flex flex-wrap gap-6 pt-1 text-sm text-subtle-foreground">
              <span>{bank.city}</span>
              {bank.licenseNumber ? (
                <span>
                  {t.banksPage.license}: {bank.licenseNumber}
                </span>
              ) : null}
              {bank.websiteUrl && isSafeHttpUrl(bank.websiteUrl) ? (
                <a
                  href={bank.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-4 hover:text-primary"
                >
                  {t.banksPage.website}
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-col rounded-[var(--radius-md)] border border-border bg-surface px-6 py-4 md:items-end">
          <span className="inline-flex items-center gap-1.5 text-sm text-subtle-foreground">
            <span>{t.banksPage.pointsLabel}</span>
            <Tooltip
              content={t.tooltips.rankingPoints}
              label={t.banksPage.pointsLabel}
              align="right"
            />
          </span>
          <span className="tabular-nums-mono font-display text-4xl font-bold text-primary">
            {totalRankingPoints}
          </span>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-12">
        <section className="flex flex-col gap-4 lg:col-span-5">
          <ScrollReveal variant="heading">
            <h2 className="font-display text-2xl font-bold text-foreground">
              {t.banksPage.profileTeams}
            </h2>
          </ScrollReveal>
          {teams.length === 0 ? (
            <ScrollReveal variant="copy">
              <EmptyState message={t.banksPage.profileNoTeams} />
            </ScrollReveal>
          ) : (
            <div className="flex flex-col gap-3">
              {teams.map((team, idx) => (
                <ScrollReveal
                  key={team.id}
                  variant="card"
                  staggerIndex={idx % 3}
                >
                  <div className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4">
                    <div className="flex flex-col">
                      <span className="font-display text-lg font-bold text-foreground">
                        {team.name}
                      </span>
                      <span className="text-sm text-subtle-foreground">
                        {locale === "uz" ? team.sportNameUz : team.sportNameRu}
                      </span>
                    </div>
                    <span className="tabular-nums-mono text-sm font-medium text-muted-foreground">
                      {team.playersCount} {t.tournamentsPage.playersUnit}
                    </span>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4 lg:col-span-7">
          <ScrollReveal variant="heading" delayMs={120}>
            <h2 className="font-display text-2xl font-bold text-foreground">
              {t.banksPage.profileHistory}
            </h2>
          </ScrollReveal>
          {awards.length === 0 ? (
            <ScrollReveal variant="copy">
              <EmptyState message={t.banksPage.profileNoAwards} />
            </ScrollReveal>
          ) : (
            <>
              {/* Desktop & Tablet Awards Table */}
              <ScrollReveal variant="panel" delayMs={160} className="hidden sm:block">
                <DataTableWrap>
                  <DataTable>
                    <thead>
                      <tr>
                        <DataTh>{t.rankingsPage.tournamentCol}</DataTh>
                        <DataTh>{t.rankingsPage.seasonSelect}</DataTh>
                        <DataTh align="right">
                          {t.rankingsPage.placementCol}
                        </DataTh>
                        <DataTh align="right" className="text-foreground">
                          {t.rankingsPage.cols.points}
                        </DataTh>
                        <DataTh align="right">{t.rankingsPage.awardDate}</DataTh>
                      </tr>
                    </thead>
                    <tbody>
                      {awards.map((award) => (
                        <tr key={award.id} className="bsl-row-interactive">
                          <DataTd>
                            <Link
                              href={`/tournaments/${award.tournamentId}`}
                              className="group inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-primary"
                            >
                              <span>{award.tournamentName}</span>
                              <ArrowUpRight
                                className="size-3.5 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                                aria-hidden="true"
                              />
                            </Link>
                          </DataTd>
                          <DataTd className="text-sm text-muted-foreground">
                            {award.seasonName}
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono text-sm text-muted-foreground"
                          >
                            #{award.placement}
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono text-sm font-bold text-foreground"
                          >
                            +{award.pointsAwarded}
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono whitespace-nowrap text-xs text-subtle-foreground"
                          >
                            {formatTashkentDate(award.awardedAt, locale)}
                          </DataTd>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </DataTableWrap>
              </ScrollReveal>

              {/* Mobile Awards Cards (0px overflow) */}
              <div className="flex flex-col gap-2 sm:hidden">
                {awards.map((award, idx) => (
                  <ScrollReveal
                    key={award.id}
                    variant="card"
                    staggerIndex={idx % 3}
                  >
                    <Link
                      href={`/tournaments/${award.tournamentId}`}
                      className="bsl-card-interactive group flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {award.tournamentName}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {award.seasonName}
                        </span>
                        <span className="tabular-nums-mono text-[11px] text-subtle-foreground">
                          #{award.placement} ·{" "}
                          {formatTashkentDate(award.awardedAt, locale)}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="tabular-nums-mono text-sm font-extrabold text-foreground">
                          +{award.pointsAwarded}
                        </span>
                        <ChevronRight
                          className="size-4 text-subtle-foreground group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  </ScrollReveal>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
