"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { BankStatus, RoleCode } from "@/types/domain";
import { formatTashkentDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

export function AdminConsole({
  applications,
  banks,
  users,
  invitations,
  seasons,
  venues,
  auditLogs,
  locale,
  t,
}: {
  applications: {
    id: string;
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
  }[];
  banks: {
    id: string;
    name: string;
    short_name: string;
    slug: string;
    status: BankStatus;
    city: string;
  }[];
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
  locale: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [directBankName, setDirectBankName] = useState("");
  const [directShortName, setDirectShortName] = useState("");
  const [directCity, setDirectCity] = useState("Tashkent");
  const [directRepName, setDirectRepName] = useState("");
  const [directRepEmail, setDirectRepEmail] = useState("");
  const [directRepPass, setDirectRepPass] = useState("");

  const [seasonName, setSeasonName] = useState("Сезон 2027");
  const [seasonYear, setSeasonYear] = useState("2027");

  const [venueName, setVenueName] = useState("");
  const [venueCity, setVenueCity] = useState("Tashkent");
  const [venueAddress, setVenueAddress] = useState("");

  const [invFullName, setInvFullName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRoleCode, setInvRoleCode] = useState<"ORGANIZER" | "BANK_MANAGER">(
    "ORGANIZER"
  );
  const [invBankId, setInvBankId] = useState("");
  const [lastInvitePath, setLastInvitePath] = useState<string | null>(null);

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

  async function apiCall(
    url: string,
    method: "POST" | "PATCH",
    body: unknown,
    successMsg: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed");
        return;
      }
      setNotice(successMsg);
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-12">
      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]">
          {notice}
        </div>
      ) : null}

      {/* Bank Verification Queue */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {t.admin.applicationsSection} ({applications.length})
        </h2>
        {applications.length === 0 ? (
          <p className="text-muted-foreground">{t.common.noData}</p>
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.nav.banks}</DataTh>
                  <DataTh>{t.admin.representativeCol}</DataTh>
                  <DataTh>{t.admin.statusCol}</DataTh>
                  <DataTh align="right">{t.admin.decisionCol}</DataTh>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id}>
                    <DataTd>
                      <div className="flex flex-col">
                        <span className="font-semibold text-foreground">
                          {app.bank_name} ({app.short_name})
                        </span>
                        <span className="text-xs text-subtle-foreground">
                          {app.city}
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
                    <DataTd align="right">
                      {app.status === "PENDING" ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              apiCall(
                                `/api/admin/applications/${app.id}`,
                                "POST",
                                { decision: "APPROVED" },
                                "Банк верифицирован и представитель активирован"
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
                              apiCall(
                                `/api/admin/applications/${app.id}`,
                                "POST",
                                { decision: "REJECTED" },
                                "Заявка отклонена"
                              )
                            }
                          >
                            {t.common.reject}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-subtle-foreground">-</span>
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
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const payload: Record<string, unknown> = {
              name: directBankName,
              shortName: directShortName,
              city: directCity,
            };
            if (directRepEmail.trim() && directRepName.trim() && directRepPass) {
              payload.representative = {
                fullName: directRepName,
                email: directRepEmail,
                password: directRepPass,
              };
            }
            await apiCall(
              "/api/admin/banks",
              "POST",
              payload,
              "Банк создан и верифицирован"
            );
            setDirectBankName("");
            setDirectShortName("");
            setDirectRepName("");
            setDirectRepEmail("");
            setDirectRepPass("");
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
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.auth.shortName} htmlFor="adm-bank-short" required>
              <Input
                id="adm-bank-short"
                value={directShortName}
                onChange={(e) => setDirectShortName(e.target.value)}
                required
              />
            </Field>
            <Field label={t.auth.city} htmlFor="adm-bank-city" required>
              <Input
                id="adm-bank-city"
                value={directCity}
                onChange={(e) => setDirectCity(e.target.value)}
                required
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
              <Input
                id="adm-rep-pass"
                type="password"
                minLength={8}
                value={directRepPass}
                onChange={(e) => setDirectRepPass(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>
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
                    <tr key={b.id}>
                      <DataTd>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">
                            {b.name}
                          </span>
                          <span className="text-xs text-subtle-foreground">
                            {b.short_name} / {b.city}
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
                              apiCall(
                                `/api/admin/banks/${b.id}`,
                                "PATCH",
                                { status: "SUSPENDED" },
                                "Банк приостановлен"
                              )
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
                                "Банк верифицирован"
                              )
                            }
                          >
                            {t.common.approve}
                          </Button>
                        )}
                      </DataTd>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataTableWrap>
          )}
        </div>
      </section>

      {/* Users & Roles Management */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {t.admin.usersSection} ({users.length})
        </h2>
        <DataTableWrap>
          <DataTable>
            <thead>
              <tr>
                <DataTh>{t.admin.userCol}</DataTh>
                <DataTh>{t.nav.banks}</DataTh>
                <DataTh>{t.admin.roleCol}</DataTh>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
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
                    {u.bank_name ?? "-"}
                  </DataTd>
                  <DataTd>
                    <Select
                      aria-label={`Role for ${u.email}`}
                      value={u.role_code}
                      disabled={busy}
                      onChange={(e) =>
                        apiCall(
                          `/api/admin/users/${u.id}`,
                          "PATCH",
                          {
                            roleCode: e.target.value as RoleCode,
                            bankId: u.bank_id,
                          },
                          "Роль пользователя обновлена"
                        )
                      }
                      className="min-w-[185px] max-w-[240px]"
                    >
                      {(
                        [
                          "SUPER_ADMIN",
                          "ORGANIZER",
                          "BANK_MANAGER",
                          "GUEST",
                        ] as const
                      ).map((r) => (
                        <option key={r} value={r}>
                          {t.roles[r]}
                        </option>
                      ))}
                    </Select>
                  </DataTd>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </DataTableWrap>
      </section>

      {/* Invitations Management */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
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
                    invRoleCode === "BANK_MANAGER" && invBankId
                      ? invBankId
                      : null,
                }),
              });
              const data = await res.json();
              if (!res.ok) {
                setError(data.error || "Invitation failed");
                return;
              }
              setNotice(t.admin.invitationCreated);
              if (typeof data.invitePath === "string") {
                setLastInvitePath(data.invitePath);
              }
              setInvFullName("");
              setInvEmail("");
              router.refresh();
            } catch {
              setError("Network error");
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
                setInvRoleCode(e.target.value as "ORGANIZER" | "BANK_MANAGER")
              }
            >
              <option value="ORGANIZER">{t.roles.ORGANIZER}</option>
              <option value="BANK_MANAGER">{t.roles.BANK_MANAGER}</option>
            </Select>
          </Field>
          {invRoleCode === "BANK_MANAGER" ? (
            <Field label={t.auth.inviteBankLabel} htmlFor="inv-bank" required>
              <Select
                id="inv-bank"
                value={invBankId}
                onChange={(e) => setInvBankId(e.target.value)}
                required
              >
                <option value="">—</option>
                {banks
                  .filter((b) => b.status === "VERIFIED")
                  .map((b) => (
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
                Dev mail sink link:
              </p>
              <a
                href={lastInvitePath}
                className="tabular-nums-mono break-all text-foreground underline underline-offset-4 hover:text-primary"
              >
                {lastInvitePath}
              </a>
            </div>
          ) : null}
          <Button type="submit" disabled={busy}>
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
                  {invitations.map((inv) => {
                    return (
                      <tr key={inv.id}>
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
                    );
                  })}
                </tbody>
              </DataTable>
            </DataTableWrap>
          )}
        </div>
      </section>

      {/* Seasons & Venues */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const yr = Number(seasonYear);
            apiCall(
              "/api/admin/seasons",
              "POST",
              {
                name: seasonName,
                year: yr,
                startsAt: `${yr}-01-15T00:00:00Z`,
                endsAt: `${yr}-12-20T23:59:59Z`,
                isActive: true,
              },
              "Сезон создан"
            );
          }}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.admin.seasonsSection} ({seasons.length})
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t.admin.seasonNameLabel} htmlFor="sea-name" className="col-span-2">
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
          <Button type="submit" variant="secondary" disabled={busy}>
            {t.common.create}
          </Button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            apiCall(
              "/api/admin/venues",
              "POST",
              {
                name: venueName,
                city: venueCity,
                address: venueAddress,
              },
              "Площадка добавлена"
            );
            setVenueName("");
            setVenueAddress("");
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
              <Input
                id="ven-city"
                value={venueCity}
                onChange={(e) => setVenueCity(e.target.value)}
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
          <Button type="submit" variant="secondary" disabled={busy}>
            {t.common.create}
          </Button>
        </form>
      </section>

      {/* Immutable Audit Logs */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-foreground">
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
                <tr key={log.id}>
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
    </div>
  );
}
