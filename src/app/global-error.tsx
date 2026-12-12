"use client";

import { useEffect, useSyncExternalStore } from "react";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { ErrorScreen, useClientLocale } from "@/components/layout/error-screen";
import { THEME_COOKIE_NAME, normalizeTheme, type Theme } from "@/lib/theme";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["700"],
  variable: "--font-jetbrains",
  display: "swap",
});

const noopSubscribe = () => () => {};

function readClientTheme(): Theme {
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${THEME_COOKIE_NAME}=([^;]*)`),
  );
  return normalizeTheme(match?.[1]);
}

/**
 * Last-resort screen when the root layout itself fails. It replaces the whole
 * document, so it brings its own <html>, styles, fonts and theme.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // Loaded on demand so Sentry stays out of the first bundle.
    void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error));
  }, [error]);

  const locale = useClientLocale();
  const theme = useSyncExternalStore<Theme>(noopSubscribe, readClientTheme, () => "dark");
  const digest =
    error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <html
      lang={locale}
      data-theme={theme}
      style={{ colorScheme: theme }}
      className={`${manrope.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <title>MARRA</title>
        <main className="flex-1">
          <ErrorScreen digest={digest} onRetry={retry} />
        </main>
      </body>
    </html>
  );
}
