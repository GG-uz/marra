import { ConfirmPulse } from "@/components/ui/confirm-pulse";
import type { Metadata } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerTheme } from "@/lib/theme-server";
import { SiteHeader } from "@/components/layout/site-header";
import { VisitCounter } from "@/components/layout/visit-counter";
import { SiteFooter } from "@/components/layout/site-footer";
import { HideOnAdmin } from "@/components/layout/hide-on-admin";
import { SocialSection } from "@/components/home/social-section";
import { DemoBanner } from "@/components/layout/demo-banner";
import { resolveSiteBaseUrl } from "@/lib/site-url";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

const SITE_COPY = {
  ru: {
    title: "MARRA — Лига вузов и компаний Узбекистана",
    description:
      "Лига вузов и компаний Узбекистана: расписание, счёт и рейтинг каждой команды в одном месте.",
    ogLocale: "ru_RU",
    ogAlternate: "uz_UZ",
  },
  uz: {
    title: "MARRA — Özbekiston universitetlari va kompaniyalari ligasi",
    description:
      "Özbekiston universitetlari va kompaniyalari ligasi: jadval, hisob va har bir jamoaning reytingi — bir joyda.",
    ogLocale: "uz_UZ",
    ogAlternate: "ru_RU",
  },
} as const;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getServerI18n();
  const copy = SITE_COPY[locale];
  return {
    metadataBase: resolveSiteBaseUrl(),
    applicationName: "MARRA",
    title: {
      default: copy.title,
      template: "%s — MARRA",
    },
    description: copy.description,
    // Bing Webmaster Tools ownership (public code). Bing's index feeds
    // ChatGPT search and Copilot.
    verification: {
      other: { "msvalidate.01": "88586C81506ABF057A7A8A913B3383F4" },
    },
    icons: {
      icon: [
        { url: "/brand/marra-favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/brand/marra-favicon-64.png", sizes: "64x64", type: "image/png" },
        // Yandex and Google show search-result icons best from 120px+.
        { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      ],
      apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    },
    openGraph: {
      title: copy.title,
      description: copy.description,
      siteName: "MARRA",
      locale: copy.ogLocale,
      alternateLocale: [copy.ogAlternate],
      type: "website",
      images: [
        {
          url: "/brand/marra-og.png",
          width: 1200,
          height: 630,
          alt: copy.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: copy.title,
      description: copy.description,
      images: ["/brand/marra-og.png"],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [{ locale, t }, user, theme] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
    getServerTheme(),
  ]);
  const isDemoMode = process.env.BSL_DEMO_MODE === "true";
  const counterToken = process.env.CF_WEB_ANALYTICS_TOKEN;

  return (
    <html
      lang={locale}
      data-theme={theme}
      style={{ colorScheme: theme }}
      className={`${manrope.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <a href="#main-content" className="skip-link">
          {locale === "uz" ? "Asosiy tarkibga ötiş" : "Перейти к основному содержимому"}
        </a>
        {isDemoMode ? <DemoBanner t={t} /> : null}
        <SiteHeader locale={locale} t={t} user={user} theme={theme} />
        <main id="main-content" className="flex-1">
          {children}
          <HideOnAdmin>
            <SocialSection t={t} />
          </HideOnAdmin>
        </main>
        <SiteFooter locale={locale} t={t} />
        <ConfirmPulse />
        {/* Signed-in people are not counted. */}
        {counterToken && !user ? <VisitCounter token={counterToken} /> : null}
      </body>
    </html>
  );
}
