import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { Theme } from "@/lib/theme";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { MarraLogo } from "@/components/brand/marra-logo";

export function SiteFooter({
  locale,
  t,
  theme,
}: {
  locale: Locale;
  t: Dictionary;
  theme: Theme;
}) {
  return (
    <footer className="mt-24 border-t border-border bg-surface">
      <div className="bsl-container py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="flex flex-col gap-3 md:col-span-5">
            <Link
              href="/"
              aria-label={t.brand.tagline}
              className="hover-lift-text inline-flex w-fit items-center"
            >
              <MarraLogo variant="full" theme={theme} size="md" alt={t.brand.name} />
            </Link>
            <p className="max-w-[52ch] text-[15px] text-muted-foreground">
              {t.footer.description}
            </p>
            <p className="text-sm text-subtle-foreground">{t.brand.market}</p>
          </div>

          <div className="flex flex-col gap-3 md:col-span-2">
            <h2 className="font-sans text-sm font-semibold text-foreground">
              {t.footer.linksTitle}
            </h2>
            <ul className="flex flex-col text-[15px] text-muted-foreground md:gap-2">
              <li>
                <Link href="/rankings" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.rankings}
                </Link>
              </li>
              <li>
                <Link href="/tournaments" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.tournaments}
                </Link>
              </li>
              <li>
                <Link href="/organizations" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.organizations}
                </Link>
              </li>
              <li>
                <Link href="/for-organizations" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.forOrganizations}
                </Link>
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-3 md:col-span-2">
            <h2 className="font-sans text-sm font-semibold text-foreground">
              {t.footer.governanceTitle}
            </h2>
            <ul className="flex flex-col text-[15px] text-muted-foreground md:gap-2">
              <li>
                <Link href="/register" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.register}
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {t.nav.login}
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {locale === "uz" ? "Maxfiylik siyosati" : "Политика конфиденциальности"}
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover-lift-text inline-flex min-h-11 items-center hover:text-foreground md:min-h-0">
                  {locale === "uz" ? "Foydalanish shartlari" : "Пользовательское соглашение"}
                </Link>
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-3 md:col-span-3">
            <h2 className="font-sans text-sm font-semibold text-foreground">
              {t.support.title}
            </h2>
            <TelegramSupportLink t={t} variant="footer" />
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-border pt-6 text-sm text-subtle-foreground sm:flex-row sm:items-center">
          <p>{t.footer.complianceNote}</p>
          <p>
            {locale === "uz"
              ? "MARRA — Özbekiston"
              : "MARRA — Узбекистан"}
          </p>
        </div>
      </div>
    </footer>
  );
}