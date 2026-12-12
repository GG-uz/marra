"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/layout/error-screen";

/** Errors inside a page: header and footer stay, the page area shows this. */
export default function Error({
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

  const digest =
    error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return <ErrorScreen digest={digest} onRetry={retry} />;
}
