import type { Metadata } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { DemoBanner } from "@/components/layout/demo-banner";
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

function resolveMetadataBase(): URL {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed;
      }
    } catch {
      // fall through to safe local default
    }
  }
  const vercelHost =
    process.env.VERCEL_BRANCH_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    try {
      return new URL(
        vercelHost.startsWith("http") ? vercelHost : `https://${vercelHost}`
      );
    } catch {
      // fall through
    }
  }
  return new URL("http://127.0.0.1:3000");
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "MARRA",
  title: {
    default: "MARRA — Платформа спортивных соревнований",
    template: "%s — MARRA",
  },
  description:
    "MARRA — платформа спортивных соревнований. Официальные корпоративные и межбанковские турниры Узбекистана: команды, расписание, таблицы и сезонный рейтинг.",
  icons: {
    icon: [
      { url: "/brand/marra-favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/marra-favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "MARRA — Платформа спортивных соревнований",
    description:
      "MARRA — платформа спортивных соревнований. Официальные корпоративные и межбанковские турниры Узбекистана: команды, расписание, таблицы и сезонный рейтинг.",
    siteName: "MARRA",
    locale: "ru_RU",
    alternateLocale: ["uz_UZ"],
    type: "website",
    images: [
      {
        url: "/brand/marra-og.png",
        width: 1200,
        height: 630,
        alt: "MARRA — Платформа спортивных соревнований",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MARRA — Платформа спортивных соревнований",
    description:
      "MARRA — платформа спортивных соревнований. Официальные корпоративные и межбанковские турниры Узбекистана.",
    images: ["/brand/marra-og.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [{ locale, t }, user] = await Promise.all([
    getServerI18n(),
    getCurrentUser(),
  ]);
  const isDemoMode = process.env.BSL_DEMO_MODE === "true";

  return (
    <html
      lang={locale}
      className={`${manrope.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <a href="#main-content" className="skip-link">
          {locale === "uz" ? "Asosiy tarkibga ötiş" : "Перейти к основному содержимому"}
        </a>
        {isDemoMode ? <DemoBanner t={t} /> : null}
        <SiteHeader locale={locale} t={t} user={user} />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <SiteFooter locale={locale} t={t} />
      </body>
    </html>
  );
}
