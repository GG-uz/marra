import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, MapPin, Calendar } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { MatchPhotos } from "@/components/league/match-photos";
import { getMatchDetail } from "@/lib/db/queries";
import { formatTashkentDateTime, displayRoundName } from "@/lib/format";
import { MatchStatusBadge } from "@/components/league/status-badges";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Матч" },
    uz: { title: "Öyin" },
  });
}

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ locale, t }, { id }, user] = await Promise.all([
    getServerI18n(),
    params,
    getCurrentUser(),
  ]);
  const data = await getMatchDetail(id);
  if (!data) notFound();

  const { match, events, photos, tournamentOrganizerId } = data;
  const matchHasBeenPlayed = match.status === "LIVE" || match.status === "FINISHED";
  const canManagePhotos =
    matchHasBeenPlayed &&
    (user?.role === "SUPER_ADMIN" ||
      (user?.role === "ORGANIZER" && tournamentOrganizerId === user.id));
  const homeLabel = match.homeTeamName ?? match.homePlaceholder ?? t.common.tba;
  const awayLabel = match.awayTeamName ?? match.awayPlaceholder ?? t.common.tba;
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const hasPenalties =
    match.homePenalties !== null && match.awayPenalties !== null;

  return (
    <div className="bsl-container py-12">
      <div className="mb-6">
        <Link
          href={`/tournaments/${match.tournamentId}`}
          className="text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          {t.matchPage.backToTournament}: {match.tournamentName}
        </Link>
      </div>

      {/* Match Scoreboard */}
      <section
        className={`rounded-[var(--radius-lg)] border bg-surface p-6 sm:p-10 ${
          match.status === "LIVE"
            ? "border-primary/55 border-l-[3px] border-l-primary"
            : "border-border"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-3">
            <MatchStatusBadge status={match.status} t={t} />
            <span className="text-sm font-medium text-muted-foreground">
              {t.matchStage[match.stage]}
            </span>
            {match.roundName.trim().toLowerCase() !==
            t.matchStage[match.stage].trim().toLowerCase() ? (
              <span className="text-sm text-subtle-foreground">
                {displayRoundName(match.roundName, t.common)}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 tabular-nums-mono">
              <Calendar className="size-4 text-subtle-foreground" aria-hidden="true" />
              {formatTashkentDateTime(match.scheduledAt, locale)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 text-subtle-foreground" aria-hidden="true" />
              {match.venueName ?? t.common.tba}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 py-8 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-1 md:items-end md:text-right">
            <h1 className="font-display text-2xl font-extrabold text-foreground sm:text-4xl">
              {homeLabel}
            </h1>
            {match.homeBankName && match.homeBankSlug ? (
              <Link
                href={`/organizations/${match.homeBankSlug}`}
                className="text-sm text-muted-foreground hover:text-primary"
              >
                {match.homeBankName}
              </Link>
            ) : null}
          </div>

          <div className="flex flex-col items-center">
            <div
              className={`tabular-nums-mono rounded-[var(--radius-md)] border px-6 py-3 font-display text-4xl font-bold text-foreground sm:text-5xl ${
                match.status === "LIVE"
                  ? "border-primary/70 bg-[var(--color-accent-subtle)]"
                  : "border-border-strong bg-background"
              }`}
            >
              {hasScore ? `${match.homeScore} : ${match.awayScore}` : "vs"}
            </div>
            {hasPenalties ? (
              <p className="tabular-nums-mono mt-2 text-sm text-muted-foreground">
                {t.matchPage.penalties}: {match.homePenalties} :{" "}
                {match.awayPenalties}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col items-center gap-1 md:items-start md:text-left">
            <p className="font-display text-2xl font-extrabold text-foreground sm:text-4xl">
              {awayLabel}
            </p>
            {match.awayBankName && match.awayBankSlug ? (
              <Link
                href={`/organizations/${match.awayBankSlug}`}
                className="text-sm text-muted-foreground hover:text-primary"
              >
                {match.awayBankName}
              </Link>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-sm">
          {match.resultConfirmedAt ? (
            <span className="inline-flex flex-wrap items-center gap-2 text-[var(--color-success)]">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {t.matchPage.officialResult} (
                {formatTashkentDateTime(match.resultConfirmedAt, locale)})
                {match.confirmedByName
                  ? ` — ${t.matchPage.confirmedBy}: ${match.confirmedByName}`
                  : ""}
              </span>
            </span>
          ) : (
            <span className="text-subtle-foreground">
              {t.matchPage.pendingResult}
            </span>
          )}
          {match.venueAddress ? (
            <span className="text-subtle-foreground">{match.venueAddress}</span>
          ) : null}
        </div>
      </section>

      {/* Match Events Timeline */}
      <section className="mt-12 flex flex-col gap-5">
        <ScrollReveal variant="heading">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.matchPage.eventsTitle}
          </h2>
        </ScrollReveal>
        {events.length === 0 ? (
          <ScrollReveal variant="copy">
            <EmptyState message={t.matchPage.eventsEmpty} />
          </ScrollReveal>
        ) : (
          <ScrollReveal variant="panel" delayMs={140}>
            <ol className="divide-y divide-border border-y border-border">
              {events.map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div className="flex items-center gap-4">
                    <span className="tabular-nums-mono w-14 font-bold text-primary">
                      {ev.minute}
                      {ev.extraMinute ? `+${ev.extraMinute}` : ""}&apos;
                    </span>
                    <div className="flex flex-col">
                      <span className="font-semibold text-foreground">
                        {t.eventType[ev.eventType]}
                        {ev.playerName ? ` — ${ev.playerName}` : ""}
                      </span>
                      <span className="text-sm text-subtle-foreground">
                        {ev.teamName}
                      </span>
                    </div>
                  </div>
                  {ev.note ? (
                    <span className="text-sm text-muted-foreground">{ev.note}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          </ScrollReveal>
        )}
      </section>

      <MatchPhotos
        matchId={match.id}
        photos={photos}
        canManage={canManagePhotos}
        t={t}
      />
    </div>
  );
}
