"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  ChevronDown,
  GraduationCap,
  HelpCircle,
  Loader2,
  Trophy,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type {
  MarraDisciplineRankingEntry,
  MarraOrgTypeFilter,
  MarraOverallRankingEntry,
  MarraRankingsMode,
  MarraRankingsResponse,
  SeasonWithStatsRecord,
} from "@/lib/db/queries";
import type { DisciplineRecord, MarraRankTier } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { BankEmblem } from "@/components/league/bank-emblem";
import { RankBadge } from "@/components/league/rank-badge";
import {
  DeltaBadge,
  OrgTypeBadge,
  RankTierBadge,
} from "@/components/league/rank-tier-badge";
import { localizeApiError } from "@/lib/api-error";
import { displaySeasonName } from "@/lib/format";

const TIER_THRESHOLDS: { tier: MarraRankTier; range: string }[] = [
  { tier: "Bronze", range: "< 1250 M" },
  { tier: "Silver", range: "1250–1999 M" },
  { tier: "Gold", range: "2000–2999 M" },
  { tier: "Platinum", range: "3000–4499 M" },
  { tier: "Diamond", range: "4500–5999 M" },
  { tier: "Legend", range: "≥ 6000 M" },
];

const MODE_ORDER: MarraRankingsMode[] = [
  "overall",
  "sports",
  "academics",
  "discipline",
];

const ORG_TYPE_ORDER: MarraOrgTypeFilter[] = [
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
];

export function MarraRankingsClient({
  initialData,
  seasons,
  sportsDisciplines,
  academicsDisciplines,
  locale,
  t,
  isSignedIn = false,
}: {
  initialData: MarraRankingsResponse;
  seasons: SeasonWithStatsRecord[];
  sportsDisciplines: DisciplineRecord[];
  academicsDisciplines: DisciplineRecord[];
  locale: Locale;
  t: Dictionary;
  /** Signed-in users (admins, organizers, members) never see the "apply" CTA. */
  isSignedIn?: boolean;
}) {
  const defaultDisciplineSlug =
    initialData.discipline?.slug ??
    sportsDisciplines[0]?.slug ??
    academicsDisciplines[0]?.slug ??
    "";

  const [data, setData] = useState<MarraRankingsResponse>(initialData);
  const [mode, setMode] = useState<MarraRankingsMode>(initialData.mode);
  const [orgType, setOrgType] = useState<MarraOrgTypeFilter>(initialData.orgType);
  const [seasonId, setSeasonId] = useState<string>(
    initialData.season?.id ?? seasons[0]?.id ?? ""
  );
  const [disciplineSlug, setDisciplineSlug] = useState<string>(
    defaultDisciplineSlug
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const fetchRankings = useCallback(
    async (next: {
      mode: MarraRankingsMode;
      orgType: MarraOrgTypeFilter;
      seasonId: string;
      disciplineSlug: string;
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const qs = new URLSearchParams();
      qs.set("mode", next.mode);
      qs.set("orgType", next.orgType);
      if (next.seasonId) qs.set("seasonId", next.seasonId);
      if (next.mode === "discipline" && next.disciplineSlug) {
        qs.set("disciplineId", next.disciplineSlug);
      }

      // Keep URL shareable without forcing full RSC navigation
      const urlQuery = qs.toString();
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/rankings?${urlQuery}`);
      }

      setLoading(true);
      setErrorMsg(null);

      try {
        const resp = await fetch(`/api/rankings?${urlQuery}`, {
          signal: controller.signal,
        });
        if (!resp.ok) {
          const errJson = (await resp.json().catch(() => ({}))) as {
            error?: string;
          };
          setErrorMsg(localizeApiError(errJson, t));
          return;
        }
        const json = (await resp.json()) as MarraRankingsResponse;
        setData(json);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        // fetch() failures carry English browser messages: always show the localized text.
        setErrorMsg(t.common.networkError);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [t]
  );

  function handleModeChange(nextMode: MarraRankingsMode) {
    if (nextMode === mode) return;
    const nextDisc =
      disciplineSlug ||
      sportsDisciplines[0]?.slug ||
      academicsDisciplines[0]?.slug ||
      "";
    setMode(nextMode);
    if (nextDisc !== disciplineSlug) setDisciplineSlug(nextDisc);
    void fetchRankings({
      mode: nextMode,
      orgType,
      seasonId,
      disciplineSlug: nextDisc,
    });
  }

  function handleOrgTypeChange(nextOrgType: MarraOrgTypeFilter) {
    if (nextOrgType === orgType) return;
    setOrgType(nextOrgType);
    // Only schools have an academics ranking: elsewhere fall back to overall.
    const nextMode = nextOrgType !== "SCHOOL" && mode === "academics" ? "overall" : mode;
    if (nextMode !== mode) setMode(nextMode);
    void fetchRankings({
      mode: nextMode,
      orgType: nextOrgType,
      seasonId,
      disciplineSlug,
    });
  }

  function handleSeasonChange(nextSeasonId: string) {
    setSeasonId(nextSeasonId);
    void fetchRankings({
      mode,
      orgType,
      seasonId: nextSeasonId,
      disciplineSlug,
    });
  }

  function handleDisciplineChange(nextSlug: string) {
    setDisciplineSlug(nextSlug);
    void fetchRankings({
      mode: "discipline",
      orgType,
      seasonId,
      disciplineSlug: nextSlug,
    });
  }

  const isDisciplineMode = data.mode === "discipline";
  // Only schools add olympiads (50/50); universities and corporates are ranked on sports only.
  const isSportsOnlyView = data.orgType !== "SCHOOL";
  const showAcademicsColumn = data.mode === "overall" && !isSportsOnlyView;
  const overallRows = isDisciplineMode
    ? []
    : (data.rankings as MarraOverallRankingEntry[]);
  const disciplineRows = isDisciplineMode
    ? (data.rankings as MarraDisciplineRankingEntry[])
    : [];

  const totalDisciplinesInCategory =
    data.mode === "sports"
      ? (data.context?.totalSportsDisciplinesInSeason ?? sportsDisciplines.length)
      : data.mode === "academics"
        ? (data.context?.totalAcademicsDisciplinesInSeason ??
          academicsDisciplines.length)
        : (data.context?.totalSportsDisciplinesInSeason ??
            sportsDisciplines.length) +
          (isSportsOnlyView
            ? 0
            : (data.context?.totalAcademicsDisciplinesInSeason ??
              academicsDisciplines.length));

  const emptyConfig = t.marra.divisionEmpty[orgType];
  const emptyCtaHref =
    orgType === "UNIVERSITY"
      ? "/register"
      : orgType === "CORPORATE"
        ? "/register?type=CORPORATE"
        : orgType === "SCHOOL"
          ? "/register?type=SCHOOL"
          : "/for-organizations";
  const EmptyIcon =
    orgType === "CORPORATE"
      ? Building2
      : orgType === "SCHOOL"
        ? BookOpen
        : GraduationCap;

  const currentDisciplineName = data.discipline
    ? locale === "uz"
      ? data.discipline.nameUz
      : data.discipline.nameRu
    : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Interactive Filter Controls Panel */}
      <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5">
        {/* Top Row: Mode Tabs + Methodology Toggle */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label={t.marra.rankings.title}
            className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-md)] border border-border bg-background p-1 sm:inline-flex sm:flex-wrap"
          >
            {MODE_ORDER.filter((m) => !(isSportsOnlyView && m === "academics")).map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleModeChange(m)}
                  className={cn(
                    "min-h-10 cursor-pointer rounded-[var(--radius-sm)] px-3.5 text-sm font-semibold transition-colors duration-[200ms]",
                    active
                      ? "bg-primary text-primary-foreground shadow-[var(--shadow-accent)]"
                      : "text-muted-foreground hover:bg-surface hover:text-foreground"
                  )}
                >
                  {t.marra.rankings.modes[m]}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setLegendOpen((prev) => !prev)}
            aria-expanded={legendOpen}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border bg-background px-3.5 text-xs font-semibold text-muted-foreground hover:border-border-strong hover:text-foreground sm:self-start lg:self-auto"
          >
            <HelpCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {legendOpen
                ? t.marra.rankings.legendToggleHide
                : t.marra.rankings.legendToggleShow}
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 transition-transform duration-[200ms]",
                legendOpen ? "rotate-180" : ""
              )}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Second Row: Division Filter + Season + Discipline (when mode === discipline) */}
        <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-12 md:items-end">
          <div className="flex flex-col gap-1.5 md:col-span-6">
            <span className="text-xs font-medium text-subtle-foreground">
              {t.marra.rankings.divisionLabel}
            </span>
            <div
              role="group"
              aria-label={t.marra.rankings.divisionLabel}
              className="flex flex-wrap gap-1.5"
            >
              {ORG_TYPE_ORDER.map((ot) => {
                const active = orgType === ot;
                return (
                  <button
                    key={ot}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleOrgTypeChange(ot)}
                    className={cn(
                      "min-h-11 cursor-pointer rounded sm:min-h-9-[var(--radius-sm)] border px-3 text-xs font-semibold transition-colors duration-[200ms]",
                      active
                        ? "border-primary/60 bg-primary/15 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:border-border-strong hover:text-foreground"
                    )}
                  >
                    {t.marra.orgTypesPlural[ot]}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={cn(
              "flex flex-col gap-1.5",
              mode === "discipline" ? "md:col-span-3" : "md:col-span-6"
            )}
          >
            <label
              htmlFor="rankings-season-select"
              className="text-xs font-medium text-subtle-foreground"
            >
              {t.marra.rankings.seasonLabel}
            </label>
            <Select
              id="rankings-season-select"
              value={seasonId}
              onChange={(e) => handleSeasonChange(e.target.value)}
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {displaySeasonName(s.name, locale)} (
                  {s.isActive
                    ? t.marra.rankings.activeSeasonBadge
                    : t.marra.rankings.archivedSeasonBadge}
                  )
                </option>
              ))}
            </Select>
          </div>

          {mode === "discipline" ? (
            <div className="flex flex-col gap-1.5 md:col-span-3">
              <label
                htmlFor="rankings-discipline-select"
                className="text-xs font-medium text-subtle-foreground"
              >
                {t.marra.rankings.disciplineLabel}
              </label>
              <Select
                id="rankings-discipline-select"
                value={disciplineSlug}
                onChange={(e) => handleDisciplineChange(e.target.value)}
              >
                {sportsDisciplines.length > 0 ? (
                  <optgroup label={t.marra.categories.SPORTS}>
                    {sportsDisciplines.map((d) => (
                      <option key={d.id} value={d.slug}>
                        {locale === "uz" ? d.nameUz : d.nameRu}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {academicsDisciplines.length > 0 && !isSportsOnlyView ? (
                  <optgroup label={t.marra.categories.ACADEMICS}>
                    {academicsDisciplines.map((d) => (
                      <option key={d.id} value={d.slug}>
                        {locale === "uz" ? d.nameUz : d.nameRu}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </Select>
            </div>
          ) : null}
        </div>

        {/* Expandable MARRA Scoring Rules & Rank Tier Legend */}
        {legendOpen ? (
          <div className="bsl-enter flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-background p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {t.marra.rankings.legendPoints.map((pt) => (
                <div key={pt.label} className="flex flex-col gap-1">
                  <span className="text-sm font-bold text-foreground">
                    {pt.label}
                  </span>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {pt.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="border-t border-border pt-4">
              <div className="mb-2.5 text-xs font-semibold text-subtle-foreground">
                {t.marra.rankings.tierScaleTitle}
              </div>
              <div className="flex flex-wrap gap-2">
                {TIER_THRESHOLDS.map((item) => (
                  <div
                    key={item.tier}
                    className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 py-1.5"
                  >
                    <RankTierBadge
                      tier={item.tier}
                      label={t.marra.rankTiers[item.tier]}
                      size="xs"
                    />
                    <span className="tabular-nums-mono text-xs text-muted-foreground">
                      {item.range}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Status Bar & Inline Loading Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-subtle-foreground sm:text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {data.season ? (
            <Badge variant={data.season.isActive ? "success" : "neutral"}>
              {displaySeasonName(data.season.name, locale)}
            </Badge>
          ) : null}
          {currentDisciplineName ? (
            <Badge variant="info">{currentDisciplineName}</Badge>
          ) : null}
          <span>
            {t.rankingsPage.scopeCount}:{" "}
            <strong className="tabular-nums-mono text-foreground">
              {data.rankings.length}
            </strong>
          </span>
        </div>

        {loading ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
            <span>{t.marra.rankings.loading}</span>
          </span>
        ) : null}
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Division-Specific Empty State */}
      {data.rankings.length === 0 ? (
        <div className="flex flex-col items-start gap-4 rounded-[var(--radius-lg)] border border-border border-l-2 border-l-primary bg-surface p-6 sm:p-8">
          <div className="inline-flex size-11 items-center justify-center rounded-[var(--radius-md)] border border-border bg-background text-primary">
            <EmptyIcon className="size-5" aria-hidden="true" />
          </div>
          <div className="flex max-w-[60ch] flex-col gap-1.5">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {isSignedIn ? t.common.noData : emptyConfig.title}
            </h2>
            {/* The pitch is for guests; signed-in members already know MARRA */}
            {!isSignedIn ? (
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                {emptyConfig.body}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!isSignedIn ? (
              <Link
                href={emptyCtaHref}
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <span>{emptyConfig.cta}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : null}
            {orgType !== "UNIVERSITY" ? (
              <button
                type="button"
                onClick={() => handleOrgTypeChange("UNIVERSITY")}
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                <span>{t.marra.orgTypesPlural.UNIVERSITY}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : isDisciplineMode ? (
        /* ============================ DISCIPLINE MODE ============================ */
        <div className={cn("transition-opacity duration-200", loading ? "opacity-60" : "")}>
          <div className="hidden sm:block">
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh className="w-12">{t.marra.rankings.cols.rank}</DataTh>
                    <DataTh>{t.marra.rankings.cols.organization}</DataTh>
                    <DataTh>{t.marra.rankings.cols.tier}</DataTh>
                    <DataTh align="right" className="text-foreground">
                      {t.marra.rankings.cols.ratingM}
                    </DataTh>
                    <DataTh align="right">{t.marra.rankings.cols.peakM}</DataTh>
                    {data.discipline?.category === "SPORTS" ? (
                      <DataTh align="right">{t.marra.rankings.cols.record}</DataTh>
                    ) : null}
                    <DataTh align="right">{t.marra.rankings.cols.events}</DataTh>
                    <DataTh align="right">{t.marra.rankings.cols.delta}</DataTh>
                  </tr>
                </thead>
                <tbody>
                  {disciplineRows.map((row) => {
                    const isLeader = row.rank === 1;
                    return (
                      <tr
                        key={row.organizationId}
                        className={`bsl-row-interactive hover-lift-row ${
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
                            href={`/organizations/${row.organizationSlug}`}
                            className="group inline-flex items-center gap-3 hover:text-primary"
                          >
                            <BankEmblem
                              name={row.organizationName}
                              shortName={row.shortName}
                              logoUrl={row.logoUrl}
                              size="sm"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-foreground group-hover:text-primary">
                                <span>{row.organizationName}</span>
                                <ArrowUpRight
                                  className="size-3.5 shrink-0 text-subtle-foreground group-hover:text-primary"
                                  aria-hidden="true"
                                />
                              </span>
                              {orgType === "ALL" ? (
                                <OrgTypeBadge
                                  type={row.organizationType}
                                  label={t.marra.orgTypes[row.organizationType]}
                                  size="xs"
                                  className="w-fit"
                                />
                              ) : null}
                            </div>
                          </Link>
                        </DataTd>
                        <DataTd>
                          <RankTierBadge
                            tier={row.rankTier}
                            label={t.marra.rankTiers[row.rankTier]}
                          />
                        </DataTd>
                        <DataTd align="right" className="tabular-nums-mono">
                          <span
                            className={`text-base font-extrabold text-foreground ${
                              isLeader
                                ? "rounded-[var(--radius-sm)] border border-primary/45 bg-[var(--color-accent-subtle)] px-2 py-0.5"
                                : ""
                            }`}
                          >
                            {row.ratingM} M
                          </span>
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono text-sm text-muted-foreground"
                        >
                          {row.peakRatingM} M
                        </DataTd>
                        {data.discipline?.category === "SPORTS" ? (
                          <DataTd
                            align="right"
                            className="tabular-nums-mono text-sm text-muted-foreground"
                          >
                            {row.wins} / {row.draws} / {row.losses}
                          </DataTd>
                        ) : null}
                        <DataTd align="right">
                          <div className="flex flex-col items-end">
                            <span className="tabular-nums-mono text-sm font-semibold text-foreground">
                              {row.ratedEventsCount}
                              {row.isActiveForOverall ? null : ` / ${row.activityThreshold}`}
                            </span>
                            <span
                              className={cn(
                                "text-[11px]",
                                row.isActiveForOverall
                                  ? "text-[var(--color-success)]"
                                  : "text-subtle-foreground"
                              )}
                            >
                              {row.isActiveForOverall
                                ? t.marra.inactiveHints.activeBadge
                                : data.discipline?.category === "SPORTS"
                                  ? t.marra.inactiveHints.sportsNeedShort
                                  : t.marra.inactiveHints.academicsNeedShort}
                            </span>
                          </div>
                        </DataTd>
                        <DataTd align="right">
                          <DeltaBadge delta={row.recentDelta} />
                        </DataTd>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </DataTableWrap>
          </div>

          {/* Mobile Discipline Cards */}
          <div className="flex flex-col gap-2.5 sm:hidden">
            {disciplineRows.map((row) => {
              const isLeader = row.rank === 1;
              return (
                <Link
                  key={row.organizationId}
                  href={`/organizations/${row.organizationSlug}`}
                  className={`bsl-card-interactive hover-lift-card flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                    isLeader
                      ? "border-primary/50 border-l-[3px] border-l-primary"
                      : "border-border border-l-[3px] border-l-border-strong"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <RankBadge rank={row.rank} />
                      <BankEmblem
                        name={row.organizationName}
                        shortName={row.shortName}
                        logoUrl={row.logoUrl}
                        size="sm"
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate font-display text-[15px] font-bold text-foreground">
                          {row.organizationName}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RankTierBadge
                            tier={row.rankTier}
                            label={t.marra.rankTiers[row.rankTier]}
                            size="xs"
                          />
                          <DeltaBadge delta={row.recentDelta} size="xs" />
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="tabular-nums-mono text-lg font-extrabold text-foreground">
                        {row.ratingM}
                      </div>
                      <div className="text-[11px] text-subtle-foreground">M</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                    {data.discipline?.category === "SPORTS" ? (
                      <span className="tabular-nums-mono">
                        {t.marra.rankings.cols.record}: {row.wins}/{row.draws}/
                        {row.losses}
                      </span>
                    ) : (
                      <span className="tabular-nums-mono">
                        {t.marra.rankings.cols.peakM}: {row.peakRatingM} M
                      </span>
                    )}
                    <span
                      className={cn(
                        "tabular-nums-mono font-semibold",
                        row.isActiveForOverall
                          ? "text-[var(--color-success)]"
                          : "text-subtle-foreground"
                      )}
                    >
                      {row.ratedEventsCount}
                      {row.isActiveForOverall ? null : `/${row.activityThreshold}`}{" "}
                      {t.marra.rankings.ratedEventsShort}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ) : (
        /* ============================ OVERALL / SPORTS / ACADEMICS MODES ============================ */
        <div className={cn("transition-opacity duration-200", loading ? "opacity-60" : "")}>
          <div className="hidden sm:block">
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh className="w-12">{t.marra.rankings.cols.rank}</DataTh>
                    <DataTh>{t.marra.rankings.cols.organization}</DataTh>
                    <DataTh>{t.marra.rankings.cols.tier}</DataTh>
                    <DataTh align="right" className="text-foreground">
                      {data.mode === "sports"
                        ? t.marra.rankings.cols.sportsScore
                        : data.mode === "academics"
                          ? t.marra.rankings.cols.academicsScore
                          : t.marra.rankings.cols.overallScore}
                    </DataTh>
                    {data.mode === "overall" ? (
                      <>
                        <DataTh align="right">
                          {t.marra.rankings.cols.sportsScore}
                        </DataTh>
                        {showAcademicsColumn ? (
                          <DataTh align="right">
                            {t.marra.rankings.cols.academicsScore}
                          </DataTh>
                        ) : null}
                      </>
                    ) : null}
                    <DataTh align="right">
                      {t.marra.rankings.cols.activity}
                    </DataTh>
                    <DataTh align="right">
                      {t.marra.rankings.cols.delta}
                    </DataTh>
                  </tr>
                </thead>
                <tbody>
                  {overallRows.map((row) => {
                    const primaryScore =
                      data.mode === "sports"
                        ? row.sportsScore
                        : data.mode === "academics"
                          ? row.academicsScore
                          : row.overallScore;
                    const primaryActiveCount =
                      data.mode === "sports"
                        ? row.activeSportsCount
                        : data.mode === "academics"
                          ? row.activeAcademicsCount
                          : isSportsOnlyView
                            ? row.activeSportsCount
                            : row.activeDisciplinesCount;
                    const isLeader = row.rank === 1 && primaryScore > 0;

                    return (
                      <tr
                        key={row.organizationId}
                        className={`bsl-row-interactive hover-lift-row ${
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
                            href={`/organizations/${row.organizationSlug}`}
                            className="group inline-flex items-center gap-3 hover:text-primary"
                          >
                            <BankEmblem
                              name={row.organizationName}
                              shortName={row.shortName}
                              logoUrl={row.logoUrl}
                              size="sm"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[15px] text-foreground transition-colors group-hover:text-primary ${
                                  isLeader ? "font-bold" : "font-semibold"
                                }`}
                              >
                                {isLeader ? (
                                  <Trophy
                                    className="size-3.5 shrink-0 text-primary"
                                    aria-hidden="true"
                                  />
                                ) : null}
                                <span>{row.organizationName}</span>
                                <ArrowUpRight
                                  className="size-3.5 shrink-0 text-subtle-foreground group-hover:text-primary"
                                  aria-hidden="true"
                                />
                              </span>
                              {orgType === "ALL" ? (
                                <OrgTypeBadge
                                  type={row.organizationType}
                                  label={t.marra.orgTypes[row.organizationType]}
                                  size="xs"
                                  className="w-fit"
                                />
                              ) : null}
                            </div>
                          </Link>
                        </DataTd>
                        <DataTd>
                          <RankTierBadge
                            tier={row.rankTier}
                            label={t.marra.rankTiers[row.rankTier]}
                          />
                        </DataTd>
                        <DataTd align="right">
                          {primaryActiveCount > 0 ? (
                            <span
                              className={`tabular-nums-mono text-base font-extrabold text-foreground ${
                                isLeader
                                  ? "rounded-[var(--radius-sm)] border border-primary/45 bg-[var(--color-accent-subtle)] px-2 py-0.5"
                                  : ""
                              }`}
                            >
                              {primaryScore} M
                            </span>
                          ) : (
                            <div className="flex flex-col items-end">
                              <span className="tabular-nums-mono text-sm font-semibold text-subtle-foreground">
                                0 M
                              </span>
                              <span className="text-[11px] text-subtle-foreground/85">
                                {data.mode === "sports"
                                  ? t.marra.inactiveHints.sportsZero
                                  : data.mode === "academics"
                                    ? t.marra.inactiveHints.academicsZero
                                    : isSportsOnlyView
                                      ? t.marra.inactiveHints.sportsNeedShort
                                      : `${t.marra.inactiveHints.sportsNeedShort} / ${t.marra.inactiveHints.academicsNeedShort}`}
                              </span>
                            </div>
                          )}
                        </DataTd>

                        {data.mode === "overall" ? (
                          <>
                            <DataTd align="right">
                              {row.activeSportsCount > 0 ? (
                                <span className="tabular-nums-mono text-sm font-semibold text-foreground">
                                  {row.sportsScore} M
                                </span>
                              ) : (
                                <div className="flex flex-col items-end">
                                  <span className="tabular-nums-mono text-sm text-subtle-foreground">
                                    0 M
                                  </span>
                                  <span className="text-[11px] text-subtle-foreground/85">
                                    {t.marra.inactiveHints.sportsZero}
                                  </span>
                                </div>
                              )}
                            </DataTd>
                            {showAcademicsColumn ? (
                              <DataTd align="right">
                                {row.activeAcademicsCount > 0 ? (
                                  <span className="tabular-nums-mono text-sm font-semibold text-foreground">
                                    {row.academicsScore} M
                                  </span>
                                ) : (
                                  <div className="flex flex-col items-end">
                                    <span className="tabular-nums-mono text-sm text-subtle-foreground">
                                      0 M
                                    </span>
                                    <span className="text-[11px] text-subtle-foreground/85">
                                      {t.marra.inactiveHints.academicsZero}
                                    </span>
                                  </div>
                                )}
                              </DataTd>
                            ) : null}
                          </>
                        ) : null}

                        <DataTd align="right" className="tabular-nums-mono text-sm text-muted-foreground">
                          {primaryActiveCount} / {totalDisciplinesInCategory}{" "}
                          <span className="text-xs text-subtle-foreground">
                            {t.marra.rankings.activeDisciplinesShort}
                          </span>
                        </DataTd>
                        <DataTd align="right">
                          <DeltaBadge delta={row.recentDelta} />
                        </DataTd>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </DataTableWrap>
          </div>

          {/* Mobile Overall / Sports / Academics Cards */}
          <div className="flex flex-col gap-2.5 sm:hidden">
            {overallRows.map((row) => {
              const primaryScore =
                data.mode === "sports"
                  ? row.sportsScore
                  : data.mode === "academics"
                    ? row.academicsScore
                    : row.overallScore;
              const isLeader = row.rank === 1 && primaryScore > 0;

              return (
                <Link
                  key={row.organizationId}
                  href={`/organizations/${row.organizationSlug}`}
                  className={`bsl-card-interactive hover-lift-card flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                    isLeader
                      ? "border-primary/50 border-l-[3px] border-l-primary"
                      : "border-border border-l-[3px] border-l-border-strong"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <RankBadge rank={row.rank} />
                      <BankEmblem
                        name={row.organizationName}
                        shortName={row.shortName}
                        logoUrl={row.logoUrl}
                        size="sm"
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate font-display text-[15px] font-bold text-foreground">
                          {row.organizationName}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RankTierBadge
                            tier={row.rankTier}
                            label={t.marra.rankTiers[row.rankTier]}
                            size="xs"
                          />
                          <DeltaBadge delta={row.recentDelta} size="xs" />
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="tabular-nums-mono text-lg font-extrabold text-foreground">
                        {primaryScore}
                      </div>
                      <div className="text-[11px] text-subtle-foreground">M</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {t.marra.rankings.cols.sportsScore}
                      </span>
                      {row.activeSportsCount > 0 ? (
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {row.sportsScore} M ({row.activeSportsCount}{" "}
                          {t.marra.rankings.activeDisciplinesShort})
                        </span>
                      ) : (
                        <span className="text-[11px] text-subtle-foreground">
                          {t.marra.inactiveHints.sportsZero}
                        </span>
                      )}
                    </div>
                    {isSportsOnlyView ? null : (
                      <div className="flex flex-col">
                        <span className="text-subtle-foreground">
                          {t.marra.rankings.cols.academicsScore}
                        </span>
                        {row.activeAcademicsCount > 0 ? (
                          <span className="tabular-nums-mono font-bold text-foreground">
                            {row.academicsScore} M ({row.activeAcademicsCount}{" "}
                            {t.marra.rankings.activeDisciplinesShort})
                          </span>
                        ) : (
                          <span className="text-[11px] text-subtle-foreground">
                            {t.marra.inactiveHints.academicsZero}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
