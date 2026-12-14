"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ClipboardList, Trophy, Users } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { BankStatus, CorporateKind, OrganizationType, RoleCode } from "@/types/domain";
import type { TournamentListItem } from "@/lib/db/queries";
import { formatCityName } from "@/lib/constants/cities";
import { formatTashkentDateTime, displaySeasonName } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CitySelect } from "@/components/ui/city-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { ToastBanner } from "@/components/ui/toast";
import { OrgTypeBadge } from "@/components/league/rank-tier-badge";
import { TournamentStatusBadge } from "@/components/league/status-badges";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { localizeApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";
import { announceSaved } from "@/lib/ui/confirm";
import {
  ADMIN_DIVISIONS,
  ADMIN_TABS,
  PANEL_IDS,
  type AdminDivision,
  type AdminTab,
} from "@/lib/admin/tabs";

type AdminTournamentAction = {
  type: "DELETE_DRAFT" | "CANCEL" | "ARCHIVE" | "RESTORE";
  tournamentId: string;
  tournamentName: string;
};

const USERS_PAGE_SIZE = 20;
const ROLE_FILTER_OPTIONS: RoleCode[] = [
  "SUPER_ADMIN",
  "ORGANIZER",
  "ORG_MANAGER",
  "GUEST",
];

export function AdminConsole({
  initialTab = "applications",
  initialDivision = "ALL",
  applications: allApplications,
  banks: allBanks,
  tournaments: allTournaments,
  users: allUsers,
  invitations,
  seasons,
  venues,
  auditLogs,
  currentUserId,
  locale,
  t,
}: {
  initialTab?: AdminTab;
  initialDivision?: AdminDivision;
  applications: {
    id: string;
    organization_type: OrganizationType;
    corporate_kind?: CorporateKind | null;
    bank_name: string;
    short_name: string;
    city: string;
    license_number: string | null;
    applicant_name: string;
    applicant_email: string;
    applicant_phone: string;
    applicant_title: string;
    status: string;
    created_at: string;
    email_confirmed_at?: string | null;
  }[];
  banks: {
    id: string;
    name: string;
    short_name: string;
    slug: string;
    type: OrganizationType;
    status: BankStatus;
    city: string;
    name_uz: string | null;
    short_name_uz: string | null;
  }[];
  tournaments: TournamentListItem[];
  users: {
    id: string;
    email: string;
    full_name: string;
    role_code: RoleCode;
    bank_id: string | null;
    bank_name: string | null;
    is_active: boolean;
  }[];
  invitations: {
    id: string;
    email: string;
    fullName: string;
    roleCode: RoleCode;
    bankName: string | null;
    expiresAt: string;
    acceptedAt: string | null;
    isExpired: boolean;
    createdAt: string;
  }[];
  seasons: { id: string; name: string; year: number; isActive: boolean }[];
  venues: { id: string; name: string; city: string; address: string }[];
  auditLogs: {
    id: string;
    actor_email: string | null;
    actor_role: string;
    action: string;
    entity_type: string;
    entity_id: string;
    created_at: string;
  }[];
  currentUserId: string;
  locale: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const tabListRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  // On a narrow screen the strip scrolls sideways: keep the chosen tab in view
  // without scrolling the page itself.
  useEffect(() => {
    const list = tabListRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !current) return;
    const left = current.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + current.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = left - 8;
    }
  }, [tab]);

  // Switch sections without a server round trip; the URL keeps the choice so
  // a refresh or a shared link opens the same view.
  function setUrlParam(key: string, value: string | null) {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    window.history.replaceState(window.history.state, "", url);
  }
  function selectTab(next: AdminTab) {
    setTab(next);
    setUrlParam("tab", next === "applications" ? null : next);
  }

  // Division filter: each division (universities, companies, schools) is
  // looked after on its own, so the lists show only that division.
  const [division, setDivision] = useState<AdminDivision>(initialDivision);
  function selectDivision(next: AdminDivision) {
    setDivision(next);
    setUrlParam("div", next === "ALL" ? null : next);
  }
  const bankTypeById = useMemo(
    () => new Map(allBanks.map((b) => [b.id, b.type])),
    [allBanks]
  );
  const inDivision = (type: string | null | undefined) =>
    division === "ALL" || type === division;
  const applications = allApplications.filter((a) => inDivision(a.organization_type));
  const banks = allBanks.filter((b) => inDivision(b.type));
  // Open tournaments involve every division, so they stay in every view.
  const tournaments = allTournaments.filter(
    (trn) => trn.division === "OPEN" || inDivision(trn.division)
  );
  // Staff without an organization (admins, organizers) belong to no division.
  const users = allUsers.filter((u) =>
    inDivision(u.bank_id ? bankTypeById.get(u.bank_id) : null)
  );
  const divisionStats = ADMIN_DIVISIONS.map((id) => ({
    id,
    orgs: allBanks.filter((b) => id === "ALL" || b.type === id).length,
    pending: allApplications.filter(
      (a) => a.status === "PENDING" && (id === "ALL" || a.organization_type === id)
    ).length,
  }));
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [directBankName, setDirectBankName] = useState("");
  const [directShortName, setDirectShortName] = useState("");
  const [directNameUz, setDirectNameUz] = useState("");
  const [directShortNameUz, setDirectShortNameUz] = useState("");
  const [directCity, setDirectCity] = useState("Tashkent");
  const [directRepName, setDirectRepName] = useState("");
  const [directRepEmail, setDirectRepEmail] = useState("");
  const [directRepPass, setDirectRepPass] = useState("");

  const activeSeason = seasons.find((s) => s.isActive) ?? null;
  const defaultNextYear = (activeSeason?.year ?? 2026) + 1;

  const [seasonName, setSeasonName] = useState(
    `${t.admin.seasonDefaultPrefix} ${defaultNextYear}`
  );
  const [seasonYear, setSeasonYear] = useState(String(defaultNextYear));

  // Season close: carry points over (15% above 2000 burns)
  const [resetNextName, setResetNextName] = useState(
    `${t.admin.seasonDefaultPrefix} ${defaultNextYear}`
  );
  const [resetNextYear, setResetNextYear] = useState(String(defaultNextYear));
  const [resetStartsDate, setResetStartsDate] = useState(
    `${defaultNextYear}-01-15`
  );
  const [resetEndsDate, setResetEndsDate] = useState(`${defaultNextYear}-12-20`);
  const [confirmSeasonResetOpen, setConfirmSeasonResetOpen] = useState(false);

  const [venueName, setVenueName] = useState("");
  const [venueCity, setVenueCity] = useState("Tashkent");
  const [venueAddress, setVenueAddress] = useState("");

  const [invFullName, setInvFullName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRoleCode, setInvRoleCode] = useState<"ORGANIZER" | "ORG_MANAGER">(
    "ORGANIZER"
  );
  const [invBankId, setInvBankId] = useState("");
  const [lastInvitePath, setLastInvitePath] = useState<string | null>(null);

  // Per-application optional review notes & confirmation dialogs
  const [appNotes, setAppNotes] = useState<Record<string, string>>({});
  const [rejectAppTarget, setRejectAppTarget] = useState<{
    id: string;
    bankName: string;
  } | null>(null);
  const [editUser, setEditUser] = useState<{
    id: string;
    roleCode: RoleCode;
    bankId: string;
  } | null>(null);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    name: string;
    shortName: string;
    nameUz: string;
    shortNameUz: string;
  } | null>(null);
  const [suspendBankTarget, setSuspendBankTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deleteBankTarget, setDeleteBankTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deactivateUserTarget, setDeactivateUserTarget] = useState<{
    id: string;
    fullName: string;
    roleCode: RoleCode;
    bankId: string | null;
  } | null>(null);
  const [tournamentActionTarget, setTournamentActionTarget] =
    useState<AdminTournamentAction | null>(null);

  // Users table: search, filters, pagination, delete confirmation
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<RoleCode | "ALL">("ALL");
  const [userStatusFilter, setUserStatusFilter] = useState<
    "ALL" | "ACTIVE" | "INACTIVE"
  >("ALL");
  const [userPage, setUserPage] = useState(1);
  const [deleteUserTarget, setDeleteUserTarget] = useState<{
    id: string;
    fullName: string;
  } | null>(null);

  // Pickers (invitations, user organization) offer every organization.
  const verifiedBanks = allBanks.filter((b) => b.status === "VERIFIED");

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== "ALL" && u.role_code !== userRoleFilter) {
        return false;
      }
      if (userStatusFilter === "ACTIVE" && !u.is_active) return false;
      if (userStatusFilter === "INACTIVE" && u.is_active) return false;
      if (!query) return true;
      return (
        u.full_name.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        (u.bank_name ?? "").toLowerCase().includes(query)
      );
    });
  }, [users, userRoleFilter, userStatusFilter, userSearch]);

  const totalUserPages = Math.max(
    1,
    Math.ceil(filteredUsers.length / USERS_PAGE_SIZE)
  );
  const safeUserPage = Math.min(userPage, totalUserPages);
  const pagedUsers = filteredUsers.slice(
    (safeUserPage - 1) * USERS_PAGE_SIZE,
    safeUserPage * USERS_PAGE_SIZE
  );
  const userRangeStart =
    filteredUsers.length === 0
      ? 0
      : (safeUserPage - 1) * USERS_PAGE_SIZE + 1;
  const userRangeEnd = Math.min(
    safeUserPage * USERS_PAGE_SIZE,
    filteredUsers.length
  );

  function applicationStatusLabel(status: string): string {
    if (status === "APPROVED") return t.entryStatus.APPROVED;
    if (status === "REJECTED") return t.common.rejected;
    return t.common.pending;
  }

  function bankStatusLabel(status: BankStatus): string {
    if (status === "VERIFIED") return t.common.verified;
    if (status === "SUSPENDED") return t.common.suspended;
    if (status === "REJECTED") return t.common.rejected;
    return t.common.pending;
  }

  // Results show at the top of the panel; bring them into view, since the
  // action that produced them is usually far down the page or in a dialog.
  useEffect(() => {
    if (!error && !notice) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bannerRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }, [error, notice]);

  async function apiCall(
    url: string,
    method: "POST" | "PATCH" | "DELETE",
    body: unknown,
    successMsg: string,
    options?: { conflictMessage?: string }
  ): Promise<boolean> {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers:
          body !== undefined
            ? { "Content-Type": "application/json" }
            : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          res.status === 409 && options?.conflictMessage
            ? options.conflictMessage
            : localizeApiError(data, t, t.common.actionFailed)
        );
        return false;
      }
      setNotice(successMsg);
      announceSaved();
      router.refresh();
      return true;
    } catch {
      setError(t.common.networkError);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const pendingApplicationsCount = applications.filter(
    (a) => a.status === "PENDING"
  ).length;
  const activeUsersCount = users.filter((u) => u.is_active).length;

  return (
    <div className="flex flex-col gap-10">
      <div ref={bannerRef} className="flex scroll-mt-28 flex-col gap-3 empty:hidden">
      {error ? (
        <ToastBanner
          kind="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}
      {notice ? (
        <ToastBanner
          kind="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      ) : null}
      </div>

      {/* Division switch: one division at a time, or all of them */}
      <div className="flex flex-col gap-2.5">
        <p className="text-sm text-muted-foreground">{t.admin.divisionHint}</p>
        <div
          role="group"
          aria-label={t.admin.divisionFilter}
          data-testid="admin-division-filter"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {divisionStats.map((item) => {
            const selected = division === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectDivision(item.id)}
                className={cn(
                  "flex min-h-12 flex-col items-start justify-between gap-1.5 rounded-[var(--radius-md)] border px-4 py-2.5 text-left text-sm font-semibold transition-colors duration-[230ms] sm:flex-row sm:items-center sm:gap-2",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface text-foreground hover:border-border-strong"
                )}
              >
                <span className="min-w-0 leading-tight">
                  {item.id === "ALL"
                    ? t.admin.divisionAll
                    : t.marra.orgTypesPlural[item.id]}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {item.pending > 0 ? (
                    <span
                      className={cn(
                        "tabular-nums-mono rounded-full px-1.5 text-[11px] leading-5",
                        selected ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground"
                      )}
                    >
                      +{item.pending}
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "tabular-nums-mono text-xs",
                      selected ? "text-primary-foreground/80" : "text-subtle-foreground"
                    )}
                  >
                    {item.orgs}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Admin KPI Overview Strip */}
      <div
        data-testid="admin-kpi-strip"
        className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4"
      >
        <a
          href="?tab=applications"
          onClick={(e) => {
            e.preventDefault();
            selectTab("applications");
          }}
          className={`bsl-card-interactive hover-lift-card flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border bg-surface p-4 sm:p-5 ${
            pendingApplicationsCount > 0
              ? "border-primary/50 border-l-[3px] border-l-primary"
              : "border-border"
          }`}
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium leading-snug text-subtle-foreground sm:text-sm">
            <ClipboardList
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.nav.applications}</span>
          </span>
          <div className="flex items-baseline gap-2">
            <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
              {pendingApplicationsCount}
            </p>
            <span className="tabular-nums-mono text-xs text-subtle-foreground">
              / {applications.length}
            </span>
          </div>
        </a>

        <a
          href="?tab=organizations"
          onClick={(e) => {
            e.preventDefault();
            selectTab("organizations");
          }}
          className="bsl-card-interactive hover-lift-card flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium leading-snug text-subtle-foreground sm:text-sm">
            <Building2
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.nav.banks}</span>
          </span>
          <div className="flex items-baseline gap-2">
            <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
              {banks.filter((b) => b.status === "VERIFIED").length}
            </p>
            <span className="tabular-nums-mono text-xs text-subtle-foreground">
              / {banks.length}
            </span>
          </div>
        </a>

        <a
          href="?tab=tournaments"
          onClick={(e) => {
            e.preventDefault();
            selectTab("tournaments");
          }}
          className="bsl-card-interactive hover-lift-card flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium leading-snug text-subtle-foreground sm:text-sm">
            <Trophy
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.nav.tournaments}</span>
          </span>
          <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
            {tournaments.length}
          </p>
        </a>

        <a
          href="?tab=users"
          onClick={(e) => {
            e.preventDefault();
            selectTab("users");
          }}
          className="bsl-card-interactive hover-lift-card flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium leading-snug text-subtle-foreground sm:text-sm">
            <Users
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.admin.usersSection}</span>
          </span>
          <div className="flex items-baseline gap-2">
            <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
              {activeUsersCount}
            </p>
            <span className="tabular-nums-mono text-xs text-subtle-foreground">
              / {users.length}
            </span>
          </div>
        </a>
      </div>

      {/* Section tabs: only the chosen section is on screen */}
      <div
        ref={tabListRef}
        role="tablist"
        aria-label={t.admin.title}
        data-testid="admin-tabs"
        className="-mx-1 flex gap-1.5 overflow-x-auto border-b border-border px-1 pb-3 [scrollbar-width:none]"
      >
        {(
          [
            {
              id: "applications",
              label: t.admin.applicationsSection,
              count: pendingApplicationsCount,
              alert: pendingApplicationsCount > 0,
            },
            { id: "organizations", label: t.nav.banks, count: banks.length },
            { id: "tournaments", label: t.admin.tournamentsSection, count: tournaments.length },
            { id: "users", label: t.admin.usersSection, count: users.length },
            { id: "invitations", label: t.admin.invitationsSection, count: invitations.length },
            { id: "seasons", label: t.admin.seasonsSection },
            { id: "audit", label: t.admin.auditSection },
          ] as { id: AdminTab; label: string; count?: number; alert?: boolean }[]
        ).map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`admin-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={PANEL_IDS[item.id]}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(item.id)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const i = ADMIN_TABS.indexOf(item.id);
                const next =
                  ADMIN_TABS[(i + (e.key === "ArrowRight" ? 1 : -1) + ADMIN_TABS.length) % ADMIN_TABS.length]!;
                selectTab(next);
                document.getElementById(`admin-tab-${next}`)?.focus();
              }}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--radius-sm)] border px-3.5 text-sm font-semibold transition-[background-color,border-color,color] duration-[230ms] sm:min-h-10 ${
                selected
                  ? "border-primary/60 bg-primary/12 text-foreground"
                  : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
              }`}
            >
              <span className="whitespace-nowrap">{item.label}</span>
              {item.count !== undefined ? (
                <span
                  className={`tabular-nums-mono rounded-full px-1.5 py-px text-xs ${
                    item.alert
                      ? "bg-primary text-white"
                      : "bg-foreground/[0.08] text-subtle-foreground"
                  }`}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Bank Verification Queue */}
      <section
        id="admin-applications"
        role="tabpanel"
        aria-labelledby="admin-tab-applications"
        hidden={tab !== "applications"}
        className="flex scroll-mt-24 flex-col gap-4"
      >
        <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          {t.admin.applicationsSection} ({applications.length})
        </h2>
        {applications.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.nav.banks}</DataTh>
                  <DataTh>{t.admin.representativeCol}</DataTh>
                  <DataTh>{t.admin.statusCol}</DataTh>
                  <DataTh>{t.common.notes}</DataTh>
                  <DataTh align="right">{t.admin.decisionCol}</DataTh>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id} className="bsl-row-interactive hover-lift-row">
                    <DataTd>
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            {app.bank_name} ({app.short_name})
                          </span>
                          <OrgTypeBadge
                            type={app.organization_type}
                            label={
                              app.corporate_kind
                                ? t.marra.corporateKinds[app.corporate_kind]
                                : t.marra.orgTypes[app.organization_type]
                            }
                            size="xs"
                          />
                        </div>
                        <span className="text-xs text-subtle-foreground">
                          {formatCityName(app.city, locale)}
                          {app.license_number ? ` / ${app.license_number}` : ""}
                        </span>
                      </div>
                    </DataTd>
                    <DataTd>
                      <div className="flex flex-col text-sm">
                        <span className="text-foreground">
                          {app.applicant_name} ({app.applicant_title})
                        </span>
                        <span className="text-subtle-foreground">
                          {app.applicant_email} / {app.applicant_phone}
                        </span>
                        {app.status === "PENDING" ? (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <Badge variant={app.email_confirmed_at ? "success" : "warning"}>
                              {app.email_confirmed_at
                                ? t.admin.appEmailConfirmed
                                : t.admin.appEmailNotConfirmed}
                            </Badge>
                            {app.email_confirmed_at ? null : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/admin/applications/${app.id}/resend-confirmation`,
                                    "POST",
                                    {},
                                    t.admin.appResendConfirmNotice
                                  )
                                }
                              >
                                {t.admin.appResendConfirm}
                              </Button>
                            )}
                          </div>
                        ) : null}
                      </div>
                    </DataTd>
                    <DataTd>
                      <Badge
                        variant={
                          app.status === "APPROVED"
                            ? "success"
                            : app.status === "REJECTED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {applicationStatusLabel(app.status)}
                      </Badge>
                    </DataTd>
                    <DataTd>
                      {app.status === "PENDING" ? (
                        <Input
                          aria-label={`${t.common.notes} (${app.bank_name})`}
                          placeholder={t.common.reviewNotesOptional}
                          value={appNotes[app.id] ?? ""}
                          onChange={(e) =>
                            setAppNotes((prev) => ({
                              ...prev,
                              [app.id]: e.target.value,
                            }))
                          }
                          className="min-w-[160px]"
                        />
                      ) : (
                        <span className="text-xs text-subtle-foreground">—</span>
                      )}
                    </DataTd>
                    <DataTd align="right">
                      {app.status === "PENDING" ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy || !app.email_confirmed_at}
                            title={app.email_confirmed_at ? undefined : t.admin.appApproveNeedsEmail}
                            onClick={() =>
                              apiCall(
                                `/api/admin/applications/${app.id}`,
                                "POST",
                                {
                                  decision: "APPROVED",
                                  reviewNotes: appNotes[app.id] ?? "",
                                },
                                t.admin.appApprovedNotice
                              )
                            }
                          >
                            {t.common.approve}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() =>
                              setRejectAppTarget({
                                id: app.id,
                                bankName: app.bank_name,
                              })
                            }
                          >
                            {t.common.reject}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-subtle-foreground">—</span>
                      )}
                    </DataTd>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </DataTableWrap>
        )}
      </section>

      {/* Direct Bank Creation & Bank Registry Management */}
      <section
        id="admin-banks"
        role="tabpanel"
        aria-labelledby="admin-tab-organizations"
        hidden={tab !== "organizations"}
        className="grid scroll-mt-24 grid-cols-1 gap-8 lg:grid-cols-12"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const payload: Record<string, unknown> = {
              name: directBankName,
              shortName: directShortName,
              nameUz: directNameUz,
              shortNameUz: directShortNameUz,
              city: directCity,
            };
            if (directRepEmail.trim() && directRepName.trim() && directRepPass) {
              payload.representative = {
                fullName: directRepName,
                email: directRepEmail,
                password: directRepPass,
              };
            }
            const ok = await apiCall(
              "/api/admin/banks",
              "POST",
              payload,
              t.admin.bankCreatedNotice
            );
            if (ok) {
              setDirectBankName("");
              setDirectShortName("");
              setDirectNameUz("");
              setDirectShortNameUz("");
              setDirectRepName("");
              setDirectRepEmail("");
              setDirectRepPass("");
            }
          }}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-5"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.admin.createBankHeading}
          </h2>
          <Field label={t.auth.bankName} htmlFor="adm-bank-name" required>
            <Input
              id="adm-bank-name"
              value={directBankName}
              onChange={(e) => setDirectBankName(e.target.value)}
              required
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.auth.shortName} htmlFor="adm-bank-short" required>
              <Input
                id="adm-bank-short"
                value={directShortName}
                onChange={(e) => setDirectShortName(e.target.value)}
                required
              />
            </Field>
            <Field label={t.auth.city} htmlFor="adm-bank-city" required>
              <CitySelect
                id="adm-bank-city"
                value={directCity}
                onChange={setDirectCity}
                locale={locale}
                t={t}
                required
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.admin.nameUzOptional} htmlFor="adm-bank-name-uz">
              <Input
                id="adm-bank-name-uz"
                value={directNameUz}
                onChange={(e) => setDirectNameUz(e.target.value)}
              />
            </Field>
            <Field label={t.admin.shortNameUzOptional} htmlFor="adm-bank-short-uz">
              <Input
                id="adm-bank-short-uz"
                value={directShortNameUz}
                onChange={(e) => setDirectShortNameUz(e.target.value)}
              />
            </Field>
          </div>
          <Field label={t.admin.repNameOptional} htmlFor="adm-rep-name">
            <Input
              id="adm-rep-name"
              value={directRepName}
              onChange={(e) => setDirectRepName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.admin.repEmailLabel} htmlFor="adm-rep-email">
              <Input
                id="adm-rep-email"
                type="email"
                value={directRepEmail}
                onChange={(e) => setDirectRepEmail(e.target.value)}
              />
            </Field>
            <Field label={t.admin.repPasswordLabel} htmlFor="adm-rep-pass">
              <PasswordInput
                id="adm-rep-pass"
                name="representativePassword"
                autoComplete="new-password"
                minLength={8}
                value={directRepPass}
                onChange={(e) => setDirectRepPass(e.target.value)}
                showPasswordLabel={t.auth.showPassword}
                hidePasswordLabel={t.auth.hidePassword}
              />
            </Field>
          </div>
          <Button type="submit" loading={busy}>
            {t.common.create}
          </Button>
        </form>

        <div className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.nav.banks} ({banks.length})
          </h2>
          {banks.length === 0 ? (
            <p className="text-muted-foreground">{t.common.noData}</p>
          ) : (
            <>
            {renameTarget ? (
              <form
                className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-[var(--color-paper-2)] p-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiCall(
                    `/api/admin/banks/${renameTarget.id}`,
                    "PATCH",
                    {
                      name: renameTarget.name,
                      shortName: renameTarget.shortName,
                      nameUz: renameTarget.nameUz,
                      shortNameUz: renameTarget.shortNameUz,
                    },
                    t.admin.renameOrgSaved
                  );
                  if (ok) setRenameTarget(null);
                }}
              >
                <h3 className="font-semibold text-foreground">{t.admin.renameOrgTitle}</h3>
                <p className="text-xs text-muted-foreground">{t.admin.renameOrgHint}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.auth.bankName} htmlFor="adm-rename-name" required>
                    <Input
                      id="adm-rename-name"
                      required
                      minLength={2}
                      maxLength={200}
                      value={renameTarget.name}
                      onChange={(e) => setRenameTarget({ ...renameTarget, name: e.target.value })}
                    />
                  </Field>
                  <Field label={t.auth.shortName} htmlFor="adm-rename-short" required>
                    <Input
                      id="adm-rename-short"
                      required
                      minLength={2}
                      maxLength={40}
                      value={renameTarget.shortName}
                      onChange={(e) => setRenameTarget({ ...renameTarget, shortName: e.target.value })}
                    />
                  </Field>
                  <Field label={t.admin.nameUzOptional} htmlFor="adm-rename-name-uz">
                    <Input
                      id="adm-rename-name-uz"
                      maxLength={200}
                      value={renameTarget.nameUz}
                      onChange={(e) => setRenameTarget({ ...renameTarget, nameUz: e.target.value })}
                    />
                  </Field>
                  <Field label={t.admin.shortNameUzOptional} htmlFor="adm-rename-short-uz">
                    <Input
                      id="adm-rename-short-uz"
                      maxLength={40}
                      value={renameTarget.shortNameUz}
                      onChange={(e) => setRenameTarget({ ...renameTarget, shortNameUz: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    {t.common.save}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRenameTarget(null)}>
                    {t.common.cancel}
                  </Button>
                </div>
              </form>
            ) : null}
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh>{t.nav.banks}</DataTh>
                    <DataTh>{t.tournamentsPage.statusFilter}</DataTh>
                    <DataTh align="right">{t.admin.manageCol}</DataTh>
                  </tr>
                </thead>
                <tbody>
                  {banks.map((b) => (
                    <tr key={b.id} className="bsl-row-interactive hover-lift-row">
                      <DataTd>
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {b.name}
                            </span>
                            <OrgTypeBadge
                              type={b.type}
                              label={t.marra.orgTypes[b.type]}
                              size="xs"
                            />
                          </div>
                          <span className="text-xs text-subtle-foreground">
                            {b.short_name} / {formatCityName(b.city, locale)}
                          </span>
                        </div>
                      </DataTd>
                      <DataTd>
                        <Badge
                          variant={
                            b.status === "VERIFIED"
                              ? "success"
                              : b.status === "SUSPENDED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {bankStatusLabel(b.status)}
                        </Badge>
                      </DataTd>
                      <DataTd align="right">
                        {b.status === "VERIFIED" ? (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() =>
                              setSuspendBankTarget({ id: b.id, name: b.name })
                            }
                          >
                            {t.admin.suspendBank}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                              apiCall(
                                `/api/admin/banks/${b.id}`,
                                "PATCH",
                                { status: "VERIFIED" },
                                t.admin.bankVerifiedNotice
                              )
                            }
                          >
                            {t.common.approve}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-2"
                          disabled={busy}
                          onClick={() => {
                            setRenameTarget({
                              id: b.id,
                              name: b.name,
                              shortName: b.short_name,
                              nameUz: b.name_uz ?? "",
                              shortNameUz: b.short_name_uz ?? "",
                            });
                            requestAnimationFrame(() => {
                              const field = document.getElementById("adm-rename-name");
                              field?.scrollIntoView({ block: "center" });
                              field?.focus({ preventScroll: true });
                            });
                          }}
                        >
                          {t.admin.renameOrg}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-2 text-[var(--color-danger)] hover:text-[var(--color-danger)]"
                          disabled={busy}
                          onClick={() =>
                            setDeleteBankTarget({ id: b.id, name: b.name })
                          }
                        >
                          {t.admin.deleteBank}
                        </Button>
                      </DataTd>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataTableWrap>
            </>
          )}
        </div>
      </section>

      {/* Super Admin Tournament Management */}
      <section
        id="admin-tournaments"
        role="tabpanel"
        aria-labelledby="admin-tab-tournaments"
        hidden={tab !== "tournaments"}
        className="flex scroll-mt-24 flex-col gap-4"
      >
        <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          {t.admin.tournamentsSection} ({tournaments.length})
        </h2>
        {tournaments.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.rankingsPage.tournamentCol}</DataTh>
                  <DataTh>{t.admin.organizerCol}</DataTh>
                  <DataTh>{t.admin.statusCol}</DataTh>
                  <DataTh align="right">{t.admin.entriesMatchesCol}</DataTh>
                  <DataTh align="right">{t.admin.manageCol}</DataTh>
                </tr>
              </thead>
              <tbody>
                {tournaments.map((trn) => {
                  const trnArchived = Boolean(trn.archivedAt);
                  return (
                    <tr key={trn.id} className="bsl-row-interactive hover-lift-row">
                      <DataTd>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">
                            {trn.name}
                          </span>
                          <span className="text-xs text-subtle-foreground">
                            {displaySeasonName(trn.seasonName, locale)} / {t.tournamentFormat[trn.format]}
                          </span>
                        </div>
                      </DataTd>
                      <DataTd className="text-sm text-muted-foreground">
                        {trn.organizerName ?? "—"}
                      </DataTd>
                      <DataTd>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TournamentStatusBadge status={trn.status} t={t} />
                          {trnArchived ? (
                            <Badge variant="neutral">
                              {t.organizer.archivedBadge}
                            </Badge>
                          ) : null}
                        </div>
                      </DataTd>
                      <DataTd align="right" className="tabular-nums-mono text-xs">
                        {trn.entriesCount} / {trn.matchesCount}
                      </DataTd>
                      <DataTd align="right">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link
                            href={`/organizer?tournament=${trn.id}`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "sm",
                            })}
                          >
                            {t.admin.openConsole}
                          </Link>

                          {trnArchived ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                setTournamentActionTarget({
                                  type: "RESTORE",
                                  tournamentId: trn.id,
                                  tournamentName: trn.name,
                                })
                              }
                            >
                              {t.organizer.restoreTournament}
                            </Button>
                          ) : (
                            <>
                              {trn.status !== "COMPLETED" &&
                              trn.status !== "CANCELLED" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    setTournamentActionTarget({
                                      type: "CANCEL",
                                      tournamentId: trn.id,
                                      tournamentName: trn.name,
                                    })
                                  }
                                >
                                  {t.organizer.cancelTournament}
                                </Button>
                              ) : null}

                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  setTournamentActionTarget({
                                    type: "ARCHIVE",
                                    tournamentId: trn.id,
                                    tournamentName: trn.name,
                                  })
                                }
                              >
                                {t.organizer.archiveTournament}
                              </Button>

                              {trn.canDeleteDraft ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busy}
                                  onClick={() =>
                                    setTournamentActionTarget({
                                      type: "DELETE_DRAFT",
                                      tournamentId: trn.id,
                                      tournamentName: trn.name,
                                    })
                                  }
                                >
                                  {t.organizer.deleteDraft}
                                </Button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </DataTd>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </DataTableWrap>
        )}
      </section>

      {/* Users & Roles Management */}
      <section id="admin-users"
        role="tabpanel"
        aria-labelledby="admin-tab-users"
        hidden={tab !== "users"} className="flex scroll-mt-24 flex-col gap-4">
        <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          {t.admin.usersSection} ({users.length})
        </h2>

        <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:grid-cols-3">
          <Field label={t.common.search} htmlFor="admin-user-search">
            <Input
              id="admin-user-search"
              type="search"
              value={userSearch}
              placeholder={t.admin.userSearchPlaceholder}
              onChange={(e) => {
                setUserSearch(e.target.value);
                setUserPage(1);
              }}
            />
          </Field>
          <Field label={t.admin.roleCol} htmlFor="admin-user-role-filter">
            <Select
              id="admin-user-role-filter"
              value={userRoleFilter}
              onChange={(e) => {
                setUserRoleFilter(e.target.value as RoleCode | "ALL");
                setUserPage(1);
              }}
            >
              <option value="ALL">{t.common.all}</option>
              {ROLE_FILTER_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {t.roles[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.admin.statusCol} htmlFor="admin-user-status-filter">
            <Select
              id="admin-user-status-filter"
              value={userStatusFilter}
              onChange={(e) => {
                setUserStatusFilter(
                  e.target.value as "ALL" | "ACTIVE" | "INACTIVE"
                );
                setUserPage(1);
              }}
            >
              <option value="ALL">{t.admin.userStatusAll}</option>
              <option value="ACTIVE">{t.admin.userStatusActive}</option>
              <option value="INACTIVE">{t.admin.userStatusInactive}</option>
            </Select>
          </Field>
        </div>

        {filteredUsers.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.admin.userCol}</DataTh>
                  <DataTh>{t.nav.banks}</DataTh>
                  <DataTh>{t.admin.roleCol}</DataTh>
                  <DataTh>{t.admin.statusCol}</DataTh>
                  <DataTh align="right">{t.admin.manageCol}</DataTh>
                </tr>
              </thead>
              <tbody>
                {pagedUsers.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const isEditing = editUser !== null && editUser.id === u.id;

                  return (
                    <tr
                      key={u.id}
                      className="bsl-row-interactive hover-lift-row"
                    >
                      <DataTd>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">
                            {u.full_name}
                          </span>
                          <span className="text-xs text-subtle-foreground">
                            {u.email}
                          </span>
                        </div>
                      </DataTd>
                      <DataTd className="text-muted-foreground">
                        {isEditing && editUser.roleCode === "ORG_MANAGER" ? (
                          <Select
                            aria-label={`${t.nav.banks}: ${u.email}`}
                            value={editUser.bankId}
                            disabled={busy}
                            onChange={(e) =>
                              setEditUser({ ...editUser, bankId: e.target.value })
                            }
                            className="min-w-[165px] max-w-[220px]"
                          >
                            <option value="">—</option>
                            {verifiedBanks.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </Select>
                        ) : isEditing ? (
                          "—"
                        ) : (
                          u.bank_name ?? "—"
                        )}
                      </DataTd>
                      <DataTd>
                        {isEditing ? (
                          <Select
                            aria-label={`${t.admin.roleCol}: ${u.email}`}
                            value={editUser.roleCode}
                            disabled={busy}
                            onChange={(e) =>
                              setEditUser({
                                ...editUser,
                                roleCode: e.target.value as RoleCode,
                              })
                            }
                            className="min-w-[185px] max-w-[240px]"
                          >
                            {ROLE_FILTER_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {t.roles[r]}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <span className="text-sm text-foreground">
                            {t.roles[u.role_code]}
                          </span>
                        )}
                      </DataTd>
                      <DataTd>
                        <Badge variant={u.is_active ? "success" : "danger"}>
                          {u.is_active ? t.common.active : t.common.inactive}
                        </Badge>
                      </DataTd>
                      <DataTd align="right">
                        {isSelf ? (
                          <span className="text-xs text-subtle-foreground">
                            —
                          </span>
                        ) : (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {isEditing ? (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={async () => {
                                    const bankId =
                                      editUser.roleCode === "ORG_MANAGER"
                                        ? editUser.bankId || null
                                        : null;
                                    if (editUser.roleCode === "ORG_MANAGER" && !bankId) {
                                      setError(t.admin.bankAssignRequired);
                                      return;
                                    }
                                    const ok = await apiCall(
                                      `/api/admin/users/${u.id}`,
                                      "PATCH",
                                      { roleCode: editUser.roleCode, bankId },
                                      t.admin.userUpdatedNotice
                                    );
                                    if (ok) setEditUser(null);
                                  }}
                                >
                                  {t.common.save}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => setEditUser(null)}
                                >
                                  {t.common.cancel}
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  setEditUser({
                                    id: u.id,
                                    roleCode: u.role_code,
                                    bankId: u.bank_id ?? verifiedBanks[0]?.id ?? "",
                                  })
                                }
                              >
                                {t.admin.editUser}
                              </Button>
                            )}
                            {u.is_active ? (
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() =>
                                  setDeactivateUserTarget({
                                    id: u.id,
                                    fullName: u.full_name,
                                    roleCode: u.role_code,
                                    bankId: u.bank_id,
                                  })
                                }
                              >
                                {t.common.deactivate}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/admin/users/${u.id}`,
                                    "PATCH",
                                    {
                                      roleCode: u.role_code,
                                      bankId: u.bank_id,
                                      isActive: true,
                                    },
                                    t.admin.userActivatedNotice
                                  )
                                }
                              >
                                {t.common.activate}
                              </Button>
                            )}
                            {u.role_code !== "SUPER_ADMIN" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-[var(--color-danger)] hover:text-[var(--color-danger)]"
                                disabled={busy}
                                onClick={() =>
                                  setDeleteUserTarget({
                                    id: u.id,
                                    fullName: u.full_name,
                                  })
                                }
                              >
                                {t.common.delete}
                              </Button>
                            ) : null}
                          </div>
                        )}
                      </DataTd>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </DataTableWrap>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="tabular-nums-mono text-xs text-subtle-foreground sm:text-sm">
            {t.admin.usersShownRange
              .replace("{from}", String(userRangeStart))
              .replace("{to}", String(userRangeEnd))
              .replace("{total}", String(filteredUsers.length))}
          </span>
          {totalUserPages > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || safeUserPage <= 1}
                onClick={() => setUserPage(Math.max(1, safeUserPage - 1))}
              >
                {t.admin.usersPrevPage}
              </Button>
              <span className="tabular-nums-mono text-xs text-muted-foreground">
                {safeUserPage} / {totalUserPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || safeUserPage >= totalUserPages}
                onClick={() =>
                  setUserPage(Math.min(totalUserPages, safeUserPage + 1))
                }
              >
                {t.admin.usersNextPage}
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Invitations Management */}
      <section
        id="admin-invitations"
        role="tabpanel"
        aria-labelledby="admin-tab-invitations"
        hidden={tab !== "invitations"}
        className="grid scroll-mt-24 grid-cols-1 gap-8 lg:grid-cols-12"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            setNotice(null);
            setLastInvitePath(null);
            setBusy(true);
            try {
              const res = await fetch("/api/admin/invitations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  fullName: invFullName,
                  email: invEmail,
                  roleCode: invRoleCode,
                  bankId:
                    invRoleCode === "ORG_MANAGER" && invBankId
                      ? invBankId
                      : null,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                setError(localizeApiError(data, t, t.common.actionFailed));
                return;
              }
              setNotice(t.admin.invitationCreated);
              if (typeof data.invitePath === "string") {
                setLastInvitePath(data.invitePath);
              }
              setInvFullName("");
              setInvEmail("");
              announceSaved();
              router.refresh();
            } catch {
              setError(t.common.networkError);
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-5"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.admin.issueInvitationTitle}
          </h2>
          <Field label={t.auth.applicantName} htmlFor="inv-name" required>
            <Input
              id="inv-name"
              value={invFullName}
              onChange={(e) => setInvFullName(e.target.value)}
              required
            />
          </Field>
          <Field label={t.auth.email} htmlFor="inv-email" required>
            <Input
              id="inv-email"
              type="email"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              required
            />
          </Field>
          <Field label={t.auth.inviteRoleLabel} htmlFor="inv-role" required>
            <Select
              id="inv-role"
              value={invRoleCode}
              onChange={(e) =>
                setInvRoleCode(e.target.value as "ORGANIZER" | "ORG_MANAGER")
              }
            >
              <option value="ORGANIZER">{t.roles.ORGANIZER}</option>
              <option value="ORG_MANAGER">{t.roles.ORG_MANAGER}</option>
            </Select>
          </Field>
          {invRoleCode === "ORG_MANAGER" ? (
            <Field label={t.auth.inviteBankLabel} htmlFor="inv-bank" required>
              <Select
                id="inv-bank"
                value={invBankId}
                onChange={(e) => setInvBankId(e.target.value)}
                required
              >
                <option value="">—</option>
                {verifiedBanks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {lastInvitePath ? (
            <div className="rounded-[var(--radius-sm)] border border-border-strong bg-elevated p-3 text-xs">
              <p className="mb-1 text-subtle-foreground">
                {t.admin.devMailLinkLabel}
              </p>
              <a
                href={lastInvitePath}
                className="tabular-nums-mono break-all text-foreground underline underline-offset-4 hover:text-primary"
              >
                {lastInvitePath}
              </a>
            </div>
          ) : null}
          <Button type="submit" loading={busy}>
            {t.common.submit}
          </Button>
        </form>

        <div className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.admin.invitationsSection} ({invitations.length})
          </h2>
          {invitations.length === 0 ? (
            <p className="text-muted-foreground">{t.common.noData}</p>
          ) : (
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh>{t.admin.userCol}</DataTh>
                    <DataTh>{t.admin.roleCol}</DataTh>
                    <DataTh>{t.admin.statusCol}</DataTh>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id} className="bsl-row-interactive hover-lift-row">
                      <DataTd>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">
                            {inv.fullName}
                          </span>
                          <span className="text-xs text-subtle-foreground">
                            {inv.email}
                            {inv.bankName ? ` / ${inv.bankName}` : ""}
                          </span>
                        </div>
                      </DataTd>
                      <DataTd className="text-sm text-muted-foreground">
                        {t.roles[inv.roleCode]}
                      </DataTd>
                      <DataTd>
                        <Badge
                          variant={
                            inv.acceptedAt
                              ? "success"
                              : inv.isExpired
                                ? "danger"
                                : "warning"
                          }
                        >
                          {inv.acceptedAt
                            ? t.admin.invitationStatusAccepted
                            : inv.isExpired
                              ? t.admin.invitationStatusExpired
                              : t.admin.invitationStatusActive}
                        </Badge>
                      </DataTd>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataTableWrap>
          )}
        </div>
      </section>

      {/* MARRA season close: carry points over */}
      <section
        id="admin-season-reset"
        role="tabpanel"
        aria-labelledby="admin-tab-seasons"
        hidden={tab !== "seasons"}
        className="flex scroll-mt-24 flex-col gap-4 rounded-[var(--radius-md)] border border-primary/35 bg-surface p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {t.marra.ops.seasonReset.sectionTitle}
            </h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              {t.marra.ops.seasonReset.sectionSubtitle}
            </p>
          </div>
          <Badge variant="info">{t.marra.ops.seasonReset.formulaBadge}</Badge>
        </div>

        {activeSeason ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-sm)] border border-border bg-surface-raised px-4 py-3 text-sm">
              <span className="text-subtle-foreground">
                {t.marra.ops.seasonReset.activeSeasonLabel}:
              </span>
              <span className="font-display font-bold text-foreground">
                {activeSeason.name} ({activeSeason.year})
              </span>
              <Badge variant="success">
                {t.marra.rankings.activeSeasonBadge}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field
                label={t.marra.ops.seasonReset.nextNameLabel}
                htmlFor="reset-next-name"
                required
              >
                <Input
                  id="reset-next-name"
                  value={resetNextName}
                  onChange={(e) => setResetNextName(e.target.value)}
                  required
                />
              </Field>
              <Field
                label={t.marra.ops.seasonReset.nextYearLabel}
                htmlFor="reset-next-year"
                required
              >
                <Input
                  id="reset-next-year"
                  type="number"
                  min={2024}
                  max={2100}
                  value={resetNextYear}
                  onChange={(e) => {
                    const v = e.target.value;
                    setResetNextYear(v);
                    if (/^\d{4}$/.test(v)) {
                      setResetStartsDate(`${v}-01-15`);
                      setResetEndsDate(`${v}-12-20`);
                    }
                  }}
                  required
                />
              </Field>
              <Field
                label={t.marra.ops.seasonReset.nextStartsLabel}
                htmlFor="reset-next-starts"
                required
              >
                <Input
                  id="reset-next-starts"
                  type="date"
                  value={resetStartsDate}
                  onChange={(e) => setResetStartsDate(e.target.value)}
                  required
                />
              </Field>
              <Field
                label={t.marra.ops.seasonReset.nextEndsLabel}
                htmlFor="reset-next-ends"
                required
              >
                <Input
                  id="reset-next-ends"
                  type="date"
                  value={resetEndsDate}
                  onChange={(e) => setResetEndsDate(e.target.value)}
                  required
                />
              </Field>
            </div>

            <div>
              <Button
                type="button"
                variant="danger"
                disabled={
                  busy ||
                  !resetNextName.trim() ||
                  !resetStartsDate ||
                  !resetEndsDate
                }
                onClick={() => setConfirmSeasonResetOpen(true)}
              >
                {t.marra.ops.seasonReset.triggerButton}
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t.marra.ops.seasonReset.noActiveSeason}
          </p>
        )}
      </section>

      {/* Seasons & Venues */}
      <section
        id="admin-seasons-venues"
        role="tabpanel"
        aria-labelledby="admin-tab-seasons"
        hidden={tab !== "seasons"}
        className="grid scroll-mt-24 grid-cols-1 gap-6 lg:grid-cols-2"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const yr = Number(seasonYear);
            await apiCall(
              "/api/admin/seasons",
              "POST",
              {
                name: seasonName,
                year: yr,
                startsAt: `${yr}-01-15T00:00:00Z`,
                endsAt: `${yr}-12-20T23:59:59Z`,
                isActive: true,
              },
              t.admin.seasonCreatedNotice
            );
          }}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.admin.seasonsSection} ({seasons.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field
              label={t.admin.seasonNameLabel}
              htmlFor="sea-name"
              className="sm:col-span-2"
            >
              <Input
                id="sea-name"
                value={seasonName}
                onChange={(e) => setSeasonName(e.target.value)}
                required
              />
            </Field>
            <Field label={t.admin.seasonYearLabel} htmlFor="sea-year">
              <Input
                id="sea-year"
                type="number"
                value={seasonYear}
                onChange={(e) => setSeasonYear(e.target.value)}
                required
              />
            </Field>
          </div>
          <Button type="submit" variant="secondary" loading={busy}>
            {t.common.create}
          </Button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await apiCall(
              "/api/admin/venues",
              "POST",
              {
                name: venueName,
                city: venueCity,
                address: venueAddress,
              },
              t.admin.venueCreatedNotice
            );
            if (ok) {
              setVenueName("");
              setVenueAddress("");
            }
          }}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.matchPage.venue} ({venues.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.admin.venueNameLabel} htmlFor="ven-name">
              <Input
                id="ven-name"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                required
              />
            </Field>
            <Field label={t.auth.city} htmlFor="ven-city">
              <CitySelect
                id="ven-city"
                value={venueCity}
                onChange={setVenueCity}
                locale={locale}
                t={t}
                required
              />
            </Field>
          </div>
          <Field label={t.admin.venueAddressLabel} htmlFor="ven-addr">
            <Input
              id="ven-addr"
              value={venueAddress}
              onChange={(e) => setVenueAddress(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" variant="secondary" loading={busy}>
            {t.common.create}
          </Button>
        </form>
      </section>

      {/* Immutable Audit Logs */}
      <section id="admin-audit"
        role="tabpanel"
        aria-labelledby="admin-tab-audit"
        hidden={tab !== "audit"} className="flex scroll-mt-24 flex-col gap-4">
        <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          {t.admin.auditSection}
        </h2>
        <DataTableWrap>
          <DataTable>
            <thead>
              <tr>
                <DataTh>{t.admin.timeCol}</DataTh>
                <DataTh>{t.admin.userCol}</DataTh>
                <DataTh>{t.admin.actionCol}</DataTh>
                <DataTh>{t.admin.entityCol}</DataTh>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="bsl-row-interactive hover-lift-row">
                  <DataTd className="tabular-nums-mono whitespace-nowrap text-xs text-subtle-foreground">
                    {formatTashkentDateTime(log.created_at, locale)}
                  </DataTd>
                  <DataTd className="text-sm text-muted-foreground">
                    {log.actor_email ?? log.actor_role}
                  </DataTd>
                  <DataTd className="tabular-nums-mono text-xs font-semibold text-foreground">
                    {log.action}
                  </DataTd>
                  <DataTd className="tabular-nums-mono text-xs text-subtle-foreground">
                    {log.entity_type}: {log.entity_id.slice(0, 8)}
                  </DataTd>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </DataTableWrap>
      </section>

      {/* Destructive Action Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmSeasonResetOpen && activeSeason !== null}
        title={t.marra.ops.seasonReset.confirmTitle}
        description={
          activeSeason
            ? `${activeSeason.name} → ${resetNextName} (${resetNextYear}). ${t.marra.ops.seasonReset.confirmDesc}`
            : t.marra.ops.seasonReset.confirmDesc
        }
        confirmLabel={t.marra.ops.seasonReset.triggerButton}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!activeSeason) return;
          const ok = await apiCall(
            `/api/admin/seasons/${activeSeason.id}/reset`,
            "POST",
            {
              name: resetNextName.trim(),
              year: Number(resetNextYear),
              startsAt: `${resetStartsDate}T00:00:00Z`,
              endsAt: `${resetEndsDate}T23:59:59Z`,
            },
            t.marra.ops.seasonReset.successNotice
          );
          if (ok) {
            setConfirmSeasonResetOpen(false);
          }
        }}
        onCancel={() => setConfirmSeasonResetOpen(false)}
      />

      <ConfirmDialog
        open={rejectAppTarget !== null}
        title={t.admin.rejectAppConfirmTitle}
        description={
          rejectAppTarget
            ? `${rejectAppTarget.bankName} — ${t.admin.rejectAppConfirmDesc}`
            : t.admin.rejectAppConfirmDesc
        }
        confirmLabel={t.common.reject}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!rejectAppTarget) return;
          const ok = await apiCall(
            `/api/admin/applications/${rejectAppTarget.id}`,
            "POST",
            {
              decision: "REJECTED",
              reviewNotes: appNotes[rejectAppTarget.id] ?? "",
            },
            t.admin.appRejectedNotice
          );
          if (ok) setRejectAppTarget(null);
        }}
        onCancel={() => setRejectAppTarget(null)}
      />

      <ConfirmDialog
        open={suspendBankTarget !== null}
        title={t.admin.suspendBankConfirmTitle}
        description={
          suspendBankTarget
            ? `${suspendBankTarget.name} — ${t.admin.suspendBankConfirmDesc}`
            : t.admin.suspendBankConfirmDesc
        }
        confirmLabel={t.admin.suspendBank}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!suspendBankTarget) return;
          const ok = await apiCall(
            `/api/admin/banks/${suspendBankTarget.id}`,
            "PATCH",
            { status: "SUSPENDED" },
            t.admin.bankSuspendedNotice
          );
          if (ok) setSuspendBankTarget(null);
        }}
        onCancel={() => setSuspendBankTarget(null)}
      />

      <ConfirmDialog
        open={deleteBankTarget !== null}
        title={t.admin.deleteBankConfirmTitle}
        description={
          deleteBankTarget
            ? `${deleteBankTarget.name} — ${t.admin.deleteBankConfirmDesc}`
            : t.admin.deleteBankConfirmDesc
        }
        confirmLabel={t.admin.deleteBank}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!deleteBankTarget) return;
          // Close either way: the result (done or why not) shows at the top.
          await apiCall(
            `/api/admin/banks/${deleteBankTarget.id}`,
            "DELETE",
            undefined,
            t.admin.bankDeletedNotice,
            { conflictMessage: t.admin.bankDeleteConflict }
          );
          setDeleteBankTarget(null);
        }}
        onCancel={() => setDeleteBankTarget(null)}
      />

      <ConfirmDialog
        open={deactivateUserTarget !== null}
        title={t.admin.deactivateUserConfirmTitle}
        description={
          deactivateUserTarget
            ? `${deactivateUserTarget.fullName} — ${t.admin.deactivateUserConfirmDesc}`
            : t.admin.deactivateUserConfirmDesc
        }
        confirmLabel={t.common.deactivate}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!deactivateUserTarget) return;
          const ok = await apiCall(
            `/api/admin/users/${deactivateUserTarget.id}`,
            "PATCH",
            {
              roleCode: deactivateUserTarget.roleCode,
              bankId: deactivateUserTarget.bankId,
              isActive: false,
            },
            t.admin.userDeactivatedNotice
          );
          if (ok) setDeactivateUserTarget(null);
        }}
        onCancel={() => setDeactivateUserTarget(null)}
      />

      <ConfirmDialog
        open={deleteUserTarget !== null}
        title={t.admin.deleteUserConfirmTitle}
        description={
          deleteUserTarget
            ? `${deleteUserTarget.fullName} — ${t.admin.deleteUserConfirmDesc}`
            : t.admin.deleteUserConfirmDesc
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={async () => {
          if (!deleteUserTarget) return;
          const ok = await apiCall(
            `/api/admin/users/${deleteUserTarget.id}`,
            "DELETE",
            undefined,
            t.admin.userDeletedNotice,
            { conflictMessage: t.admin.userDeleteConflict }
          );
          if (ok) setDeleteUserTarget(null);
        }}
        onCancel={() => setDeleteUserTarget(null)}
      />

      <ConfirmDialog
        open={tournamentActionTarget !== null}
        title={
          tournamentActionTarget?.type === "DELETE_DRAFT"
            ? t.organizer.deleteDraftConfirmTitle
            : tournamentActionTarget?.type === "CANCEL"
              ? t.organizer.cancelTournamentConfirmTitle
              : tournamentActionTarget?.type === "ARCHIVE"
                ? t.organizer.archiveTournamentConfirmTitle
                : t.organizer.restoreTournamentConfirmTitle
        }
        description={
          tournamentActionTarget?.type === "DELETE_DRAFT"
            ? `${tournamentActionTarget.tournamentName} — ${t.organizer.deleteDraftConfirmDesc}`
            : tournamentActionTarget?.type === "CANCEL"
              ? `${tournamentActionTarget.tournamentName} — ${t.organizer.cancelTournamentConfirmDesc}`
              : tournamentActionTarget?.type === "ARCHIVE"
                ? `${tournamentActionTarget.tournamentName} — ${t.organizer.archiveTournamentConfirmDesc}`
                : tournamentActionTarget?.type === "RESTORE"
                  ? `${tournamentActionTarget.tournamentName} — ${t.organizer.restoreTournamentConfirmDesc}`
                  : ""
        }
        confirmLabel={
          tournamentActionTarget?.type === "DELETE_DRAFT"
            ? t.organizer.deleteDraft
            : tournamentActionTarget?.type === "CANCEL"
              ? t.organizer.cancelTournament
              : tournamentActionTarget?.type === "ARCHIVE"
                ? t.organizer.archiveTournament
                : t.organizer.restoreTournament
        }
        cancelLabel={t.common.cancel}
        variant={
          tournamentActionTarget?.type === "RESTORE" ||
          tournamentActionTarget?.type === "ARCHIVE"
            ? "primary"
            : "danger"
        }
        busy={busy}
        onConfirm={async () => {
          if (!tournamentActionTarget) return;
          let ok = false;
          if (tournamentActionTarget.type === "DELETE_DRAFT") {
            ok = await apiCall(
              `/api/tournaments/${tournamentActionTarget.tournamentId}`,
              "DELETE",
              undefined,
              t.organizer.tournamentDeleted
            );
          } else {
            const noticeMap = {
              CANCEL: t.organizer.tournamentCancelled,
              ARCHIVE: t.organizer.tournamentArchived,
              RESTORE: t.organizer.tournamentRestored,
            } as const;
            ok = await apiCall(
              `/api/tournaments/${tournamentActionTarget.tournamentId}/lifecycle`,
              "POST",
              { action: tournamentActionTarget.type },
              noticeMap[tournamentActionTarget.type]
            );
          }
          if (ok) setTournamentActionTarget(null);
        }}
        onCancel={() => setTournamentActionTarget(null)}
      />
    </div>
  );
}
