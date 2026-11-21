import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getBankDashboardData } from "@/lib/db/queries";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { ApplicationsPanel } from "@/components/dashboard/applications-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Заявки на турниры",
};

export default async function DashboardApplicationsPage() {
  const [{ t }, user] = await Promise.all([getServerI18n(), getCurrentUser()]);
  if (!user) redirect("/login");
  if (!user.bankId) redirect("/dashboard");

  const data = await getBankDashboardData(user.bankId, user);
  if (!data.bank) redirect("/");
  if (user.role === "BANK_MANAGER" && data.bank.status !== "VERIFIED") {
    redirect("/dashboard");
  }

  return (
    <div className="bsl-container flex flex-col gap-8 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
          {t.dashboard.applicationsTab}
        </h1>
        <p className="text-muted-foreground">{data.bank.name}</p>
      </div>

      <DashboardNav active="applications" t={t} />
      <ApplicationsPanel
        teams={data.teams}
        players={data.players}
        openTournaments={data.openTournaments}
        entries={data.entries}
        t={t}
      />
    </div>
  );
}
