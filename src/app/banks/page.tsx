import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { listPublicBanks } from "@/lib/db/queries";
import { BankEmblem } from "@/components/league/bank-emblem";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export default async function BanksDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ locale, t }, sp] = await Promise.all([
    getServerI18n(),
    searchParams,
  ]);
  const queryText = sp.q?.trim() ?? "";
  const banks = await listPublicBanks(queryText);

  return (
    <div className="bsl-container py-12">
      <div className="flex flex-col gap-6 border-b border-border pb-8 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl font-bold text-foreground sm:text-5xl">
            {t.banksPage.title}
          </h1>
          <p className="max-w-[58ch] text-base text-muted-foreground">
            {t.banksPage.subtitle}
          </p>
        </div>

        <form
          method="GET"
          action="/banks"
          className="flex w-full max-w-md items-center gap-2"
        >
          <Input
            name="q"
            defaultValue={queryText}
            placeholder={t.banksPage.searchPlaceholder}
            aria-label={t.banksPage.searchPlaceholder}
          />
          <Button type="submit" variant="secondary">
            {t.common.search}
          </Button>
        </form>
      </div>

      {banks.length === 0 ? (
        <EmptyState
          message={t.banksPage.empty}
          actionHref={queryText ? "/banks" : undefined}
          actionLabel={queryText ? t.common.resetFilters : undefined}
        />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {banks.map((bank) => (
            <Link
              key={bank.id}
              href={`/banks/${bank.slug}`}
              className="flex flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6 transition-[border-color,background-color] duration-[120ms] hover:border-border-strong hover:bg-surface-raised"
            >
              <div className="flex items-start gap-4">
                <BankEmblem
                  name={bank.name}
                  shortName={bank.shortName}
                  logoUrl={bank.logoUrl}
                  size="lg"
                />
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="font-display text-xl font-bold text-foreground">
                    {bank.name}
                  </h2>
                  <span className="text-sm text-subtle-foreground">
                    {bank.city}
                  </span>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {locale === "uz"
                      ? bank.descriptionUz || bank.descriptionRu
                      : bank.descriptionRu}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-border pt-4 text-sm">
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {t.banksPage.teamsCount}
                  </span>
                  <span className="tabular-nums-mono text-base font-bold text-foreground">
                    {bank.teamsCount}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {t.banksPage.tournamentsCount}
                  </span>
                  <span className="tabular-nums-mono text-base font-bold text-foreground">
                    {bank.tournamentsCount}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {t.banksPage.pointsLabel}
                  </span>
                  <span className="tabular-nums-mono text-base font-bold text-primary">
                    {bank.totalRankingPoints}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
