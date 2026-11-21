import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getTournamentDetail,
  listSeasons,
  listTournaments,
  listVenues,
} from "@/lib/db/queries";
import { OrganizerConsole } from "@/components/organizer/organizer-console";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Кабинет организатора",
};

export default async function OrganizerPage({
  searchParams,
}: {
  searchParams: Promise<{ tournament?: string }>;
}) {
  const [{ t }, user, sp] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
    searchParams,
  ]);
  if (!user) redirect("/login");
  if (user.role !== "ORGANIZER" && user.role !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  const [allTournaments, seasons, venues] = await Promise.all([
    listTournaments({ includeArchived: true }),
    listSeasons(),
    listVenues(),
  ]);

  const managedTournaments =
    user.role === "SUPER_ADMIN"
      ? allTournaments
      : allTournaments.filter((tr) => tr.organizerId === user.id);

  const requestedId =
    sp.tournament && managedTournaments.some((tr) => tr.id === sp.tournament)
      ? sp.tournament
      : null;
  const activeId = requestedId ?? managedTournaments[0]?.id ?? null;
  const selectedDetail = activeId
    ? await getTournamentDetail(activeId, user)
    : null;

  return (
    <div className="bsl-container flex flex-col gap-8 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
            {t.organizer.title}
          </h1>
          <p className="text-muted-foreground">{user.fullName}</p>
        </div>
        <TelegramSupportLink t={t} variant="compact" />
      </div>

      <OrganizerConsole
        key={selectedDetail?.tournament.id ?? "none"}
        tournaments={managedTournaments}
        selectedDetail={selectedDetail}
        seasons={seasons}
        venues={venues}
        t={t}
      />
    </div>
  );
}
