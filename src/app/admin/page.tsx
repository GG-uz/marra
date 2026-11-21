import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getAdminOverviewData, listTournaments } from "@/lib/db/queries";
import { AdminConsole } from "@/components/admin/admin-console";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Панель администратора",
};

export default async function AdminPage() {
  const [{ locale, t }, user] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
  ]);
  if (!user) redirect("/login");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  const [data, tournaments] = await Promise.all([
    getAdminOverviewData(user),
    listTournaments({ includeArchived: true }),
  ]);

  return (
    <div className="bsl-container flex flex-col gap-8 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
            {t.admin.title}
          </h1>
          <p className="text-muted-foreground">{user.fullName}</p>
        </div>
        <TelegramSupportLink t={t} variant="compact" />
      </div>

      <AdminConsole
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
