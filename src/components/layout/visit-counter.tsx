"use client";

import { useEffect } from "react";
import { shouldCountVisit } from "@/lib/visit-counter";

/**
 * Cloudflare Web Analytics, without cookies. Decided once per document load:
 * a document that was opened on a secret link never loads the counter, even
 * after moving on to a public page, because the script reads the first URL.
 * `spa: false` keeps it from following in-app navigation into the dashboard.
 */
export function VisitCounter({ token }: { token: string }) {
  useEffect(() => {
    const { pathname, origin } = window.location;
    if (!shouldCountVisit(pathname, document.referrer, origin)) return;
    if (document.querySelector("script[data-cf-beacon]")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://static.cloudflareinsights.com/beacon.min.js";
    script.dataset.cfBeacon = JSON.stringify({ token, spa: false });
    document.body.append(script);
  }, [token]);
  return null;
}
