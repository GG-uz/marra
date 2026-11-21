import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getPublicBankBySlug } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { isSafeHttpUrl } from "@/lib/validation/schemas";
import { BankEmblem } from "@/components/league/bank-emblem";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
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
    <div className="bsl-container py-12">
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
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.banksPage.profileTeams}
          </h2>
          {teams.length === 0 ? (
            <EmptyState message={t.banksPage.profileNoTeams} />
          ) : (
            <div className="flex flex-col gap-3">
              {teams.map((team) => (
                <div
                  key={team.id}
                  className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border border-border bg-surface px-5 py-4"
                >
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
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.banksPage.profileHistory}
          </h2>
          {awards.length === 0 ? (
            <EmptyState message={t.banksPage.profileNoAwards} />
          ) : (
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh>{t.rankingsPage.tournamentCol}</DataTh>
                    <DataTh>{t.rankingsPage.seasonSelect}</DataTh>
                    <DataTh align="right">#</DataTh>
                    <DataTh align="right">{t.rankingsPage.cols.points}</DataTh>
                    <DataTh align="right">{t.rankingsPage.awardDate}</DataTh>
                  </tr>
                </thead>
                <tbody>
                  {awards.map((award) => (
                    <tr key={award.id} className="bsl-row-interactive">
                      <DataTd>
                        <Link
                          href={`/tournaments/${award.tournamentId}`}
                          className="font-semibold text-foreground hover:text-primary"
                        >
                          {award.tournamentName}
                        </Link>
                      </DataTd>
                      <DataTd className="text-muted-foreground">
                        {award.seasonName}
                      </DataTd>
                      <DataTd align="right" className="tabular-nums-mono font-bold">
                        {award.placement}
                      </DataTd>
                      <DataTd
                        align="right"
                        className="tabular-nums-mono font-bold text-primary"
                      >
                        +{award.pointsAwarded}
                      </DataTd>
                      <DataTd
                        align="right"
                        className="tabular-nums-mono text-sm text-subtle-foreground"
                      >
                        {formatTashkentDate(award.awardedAt, locale)}
                      </DataTd>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataTableWrap>
          )}
        </section>
      </div>
    </div>
  );
}
