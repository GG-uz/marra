import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getBankDashboardData } from "@/lib/db/queries";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { BankProfilePanel } from "@/components/dashboard/bank-profile-panel";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Кабинет банка",
};

export default async function DashboardPage() {
  const [{ t }, user] = await Promise.all([getServerI18n(), getCurrentUser()]);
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

  const data = await getBankDashboardData(user.bankId, user);
  if (!data.bank) redirect("/");

  if (user.role === "BANK_MANAGER" && data.bank.status !== "VERIFIED") {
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

  return (
    <div className="bsl-container flex flex-col gap-8 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
          {t.dashboard.title}
        </h1>
        <p className="text-muted-foreground">{data.bank.name}</p>
      </div>

      <DashboardNav active="profile" t={t} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5">
          <span className="text-sm text-subtle-foreground">
            {t.banksPage.teamsCount}
          </span>
          <p className="tabular-nums-mono mt-1 font-display text-3xl font-bold text-foreground">
            {data.teams.length}
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5">
          <span className="text-sm text-subtle-foreground">
            {t.dashboard.playersLabel}
          </span>
          <p className="tabular-nums-mono mt-1 font-display text-3xl font-bold text-foreground">
            {data.players.length}
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5">
          <span className="text-sm text-subtle-foreground">
            {t.nav.applications}
          </span>
          <p className="tabular-nums-mono mt-1 font-display text-3xl font-bold text-foreground">
            {data.entries.length}
          </p>
        </div>
      </div>

      <BankProfilePanel bank={data.bank} t={t} />
    </div>
  );
}
