import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { listPublicBanks } from "@/lib/db/queries";
import { BankEmblem } from "@/components/league/bank-emblem";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Банки-участники",
};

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
          <h1 className="font-display text-4xl font-extrabold text-foreground sm:text-5xl">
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
          {banks.map((bank, index) => (
            <ScrollReveal
              key={bank.id}
              variant="card"
              staggerIndex={index % 3}
              className="h-full"
            >
              <Link
                href={`/banks/${bank.slug}`}
                className="bsl-card-interactive group flex h-full cursor-pointer flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="shrink-0 transition-transform duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5">
                    <BankEmblem
                      name={bank.name}
                      shortName={bank.shortName}
                      logoUrl={bank.logoUrl}
                      size="lg"
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-xl font-bold text-foreground">
                        {bank.name}
                      </h2>
                      <ArrowUpRight
                        className="mt-1 size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </div>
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
            </ScrollReveal>
          ))}
        </div>
      )}

      <ScrollReveal
        as="section"
        variant="panel"
        aria-labelledby="banks-join-heading"
        className="mt-12 rounded-[var(--radius-lg)] border border-border border-l-2 border-l-primary bg-surface p-6 sm:p-7"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-[62ch] flex-col gap-1.5">
            <h2
              id="banks-join-heading"
              className="font-display text-xl font-bold text-foreground sm:text-2xl"
            >
              {t.banksPage.joinHeading}
            </h2>
            <p className="text-[15px] leading-[1.55] text-muted-foreground">
              {t.banksPage.joinBody}
            </p>
            <p className="text-xs leading-[1.5] text-subtle-foreground sm:text-[13px]">
              {t.banksPage.joinFutureNote}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
            <Link
              href="/register"
              className={`${buttonVariants({ variant: "primary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{t.nav.register}</span>
              <ArrowRight
                className="size-4 shrink-0 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/for-organizations"
              className={`${buttonVariants({ variant: "secondary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{t.banksPage.joinLearnMore}</span>
            </Link>
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
}
