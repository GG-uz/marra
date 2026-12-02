import type { Metadata } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerTheme } from "@/lib/theme-server";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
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

export const metadata: Metadata = {
  metadataBase: resolveSiteBaseUrl(),
  applicationName: "MARRA",
  title: {
    default: "MARRA — Единая соревновательная платформа для организаций",
    template: "%s — MARRA",
  },
  description:
    "MARRA — единая соревновательная платформа для университетов, компаний, банков и школ: официальные спортивные лиги (Elo), академические олимпиады, турниры и прозрачный M-рейтинг.",
  icons: {
    icon: [
      { url: "/brand/marra-favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/marra-favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "MARRA — Единая соревновательная платформа для организаций",
    description:
      "Официальные спортивные и академические соревнования для университетов, компаний, банков и школ под единым прозрачным M-рейтингом.",
    siteName: "MARRA",
    locale: "ru_RU",
    alternateLocale: ["uz_UZ"],
    type: "website",
    images: [
      {
        url: "/brand/marra-og.png",
        width: 1200,
        height: 630,
        alt: "MARRA — Единая соревновательная платформа для организаций",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MARRA — Единая соревновательная платформа для организаций",
    description:
      "Единая соревновательная платформа для университетов, компаний, банков и школ: спорт, академические олимпиады и M-рейтинг.",
    images: ["/brand/marra-og.png"],
  },
};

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
        </main>
        <SiteFooter locale={locale} t={t} theme={theme} />
      </body>
    </html>
  );
}
