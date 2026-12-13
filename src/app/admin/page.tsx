import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getAdminOverviewData, listTournaments } from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import { AdminConsole } from "@/components/admin/admin-console";
import { ScoreDisputesPanel } from "@/components/admin/score-disputes-panel";
import { listDisputedMatches } from "@/lib/db/score-reports";
import { isAdminDivision, isAdminTab } from "@/lib/admin/tabs";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Панель администратора" },
    uz: { title: "Administrator paneli" },
  });
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; div?: string }>;
}) {
  const { tab, div } = await searchParams;
  const [{ locale, t }, user] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
  ]);
  if (!user) redirect("/login");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  const [data, tournaments, disputes] = await Promise.all([
    getAdminOverviewData(user),
    listTournaments({ includeArchived: true }),
    listDisputedMatches(user),
  ]);

  return (
    <div className="bsl-container flex flex-col gap-7 py-10 sm:gap-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-extrabold text-foreground sm:text-4xl">
              {t.admin.title}
            </h1>
            <Badge variant="neutral">{t.roles[user.role]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground sm:text-base">
            {user.fullName}
          </p>
        </div>
      </div>

      {disputes.length > 0 ? (
        <ScoreDisputesPanel disputes={disputes} locale={locale} t={t} />
      ) : null}

      <AdminConsole
        initialTab={isAdminTab(tab) ? tab : "applications"}
        initialDivision={isAdminDivision(div) ? div : "ALL"}
        applications={data.applications}
        banks={data.banks}
        tournaments={tournaments}
        users={data.users}
        invitations={data.invitations}
        seasons={data.seasons}
        venues={data.venues}
        auditLogs={data.auditLogs}
        currentUserId={user.id}
        locale={locale}
        t={t}
      />
    </div>
  );
}
