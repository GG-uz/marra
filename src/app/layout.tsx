import type { Metadata } from "next";
import { Golos_Text, JetBrains_Mono, Tektur } from "next/font/google";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { DemoBanner } from "@/components/layout/demo-banner";
import "./globals.css";

const tektur = Tektur({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["600", "700"],
  variable: "--font-tektur",
  display: "swap",
});

const golos = Golos_Text({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-golos",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Bank Sports League — Межбанковская спортивная лига Узбекистана",
    template: "%s — Bank Sports League",
  },
  description:
    "Официальная цифровая экосистема межбанковских спортивных турниров Узбекистана: верифицированные банки, команды, расписание, таблицы и сезонный рейтинг.",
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
      className={`${tektur.variable} ${golos.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <a href="#main-content" className="skip-link">
          {locale === "uz" ? "Asosiy tarkibga o'tish" : "Перейти к основному содержимому"}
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
