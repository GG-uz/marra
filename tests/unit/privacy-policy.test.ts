import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL, PRIVACY_POLICY } from "@/content/privacy-policy";

const text = (locale: "ru" | "uz") => JSON.stringify(PRIVACY_POLICY[locale]);

describe("privacy policy", () => {
  it("has the same structure in Russian and Uzbek", () => {
    const shape = (locale: "ru" | "uz") =>
      PRIVACY_POLICY[locale].sections.map((s) =>
        s.blocks.map((b) => (typeof b === "string" ? "p" : b.length))
      );
    expect(shape("uz")).toEqual(shape("ru"));
  });

  it("names every outside service the site sends personal data to", () => {
    // Undisclosed recipients are a breach of ZRU-547 (articles 22, 23, 31).
    const services: [string, string, RegExp][] = [
      ["package.json", "@sentry/nextjs", /Sentry/],
      ["src/lib/security/turnstile.ts", "challenges.cloudflare.com", /Cloudflare Turnstile/],
      ["src/components/layout/visit-counter.tsx", "static.cloudflareinsights.com", /Cloudflare Web Analytics/],
      ["package.json", "@vercel/blob", /Vercel/],
    ];
    for (const [file, marker, name] of services) {
      expect(fs.readFileSync(file, "utf8"), file).toContain(marker);
      expect(text("ru")).toMatch(name);
      expect(text("uz")).toMatch(name);
    }
    for (const name of ["Render", "Neon", "Resend", "Telegram"]) {
      expect(text("ru")).toContain(name);
      expect(text("uz")).toContain(name);
    }
  });

  it("gives a contact address and uses the current Uzbek alphabet", () => {
    expect(text("ru")).toContain(CONTACT_EMAIL);
    expect(text("uz")).toContain(CONTACT_EMAIL);
    expect(text("uz")).not.toMatch(/[og][‘’ʻ]/i);
  });
});
