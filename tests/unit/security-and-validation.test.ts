import { describe, expect, it } from "vitest";
import { verifySameOrigin } from "@/lib/security/csrf";
import {
  buildSessionCookieOptions,
  shouldUseSecureCookie,
} from "@/lib/auth/session";
import {
  formatTashkentDate,
  formatTashkentDateTime,
  formatTashkentTime,
  slugify,
} from "@/lib/format";
import {
  bankApplicationSchema,
  confirmMatchResultSchema,
  createTeamSchema,
  createTournamentSchema,
  loginSchema,
  updateTournamentSchema,
} from "@/lib/validation/schemas";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";

describe("Security — CSRF Origin Verification", () => {
  it("allows safe GET methods and same-origin POST requests", () => {
    expect(verifySameOrigin(new Request("http://localhost:3000/api/banks"))).toBe(
      true
    );
    const sameOriginPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(verifySameOrigin(sameOriginPost)).toBe(true);
  });

  it("blocks cross-origin, null-origin, cross-site fetch metadata, and cross-origin referer requests", () => {
    const evilPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://attacker.example",
      },
    });
    expect(verifySameOrigin(evilPost)).toBe(false);

    const nullOriginPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "null",
      },
    });
    expect(verifySameOrigin(nullOriginPost)).toBe(false);

    const crossSiteMetaPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(verifySameOrigin(crossSiteMetaPost)).toBe(false);

    const crossOriginRefererPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        referer: "https://attacker.example/csrf.html",
      },
    });
    expect(verifySameOrigin(crossOriginRefererPost)).toBe(false);

    const sameOriginRefererPost = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        referer: "http://localhost:3000/dashboard",
      },
    });
    expect(verifySameOrigin(sameOriginRefererPost)).toBe(true);
  });

  it("sets Secure cookie flag strictly on HTTPS or X-Forwarded-Proto=https, never on plain HTTP local demo", () => {
    const httpLocal = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
    });
    expect(shouldUseSecureCookie(httpLocal)).toBe(false);
    expect(
      buildSessionCookieOptions(new Date(Date.now() + 60_000), httpLocal).secure
    ).toBe(false);

    const httpsDirect = new Request("https://bsl.uz/api/auth/login", {
      method: "POST",
    });
    expect(shouldUseSecureCookie(httpsDirect)).toBe(true);
    expect(
      buildSessionCookieOptions(new Date(Date.now() + 60_000), httpsDirect).secure
    ).toBe(true);

    const httpsBehindProxy = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
      headers: { "x-forwarded-proto": "https" },
    });
    expect(shouldUseSecureCookie(httpsBehindProxy)).toBe(true);
  });
});

describe("Formatting — Asia/Tashkent & Transliteration", () => {
  it("formats UTC timestamps into Asia/Tashkent (UTC+5) for RU and UZ", () => {
    const iso = "2026-05-15T14:00:00Z"; // 19:00 Tashkent
    expect(formatTashkentTime(iso, "ru")).toContain("19:00");
    expect(formatTashkentDate(iso, "uz")).toContain("2026");
    expect(formatTashkentDateTime(iso, "ru")).toContain("19:00");
    expect(formatTashkentDateTime(null, "ru")).toBe("Будет объявлено");
    expect(formatTashkentDateTime(null, "uz")).toBe("E'lon qilinadi");
  });

  it("transliterates Cyrillic bank and tournament names cleanly", () => {
    expect(slugify("Банк Ташкент 2026")).toBe("bank-tashkent-2026");
  });
});

describe("Zod Validation Schemas", () => {
  it("validates login, bank applications, teams, and match results", () => {
    expect(
      loginSchema.safeParse({ email: "a@b.uz", password: "password123" }).success
    ).toBe(true);
    expect(loginSchema.safeParse({ email: "invalid", password: "123" }).success).toBe(
      false
    );

    expect(
      createTeamSchema.safeParse({
        sportSlug: "football",
        name: "Capital United",
        shortCode: "CAP",
      }).success
    ).toBe(true);
    expect(
      createTeamSchema.safeParse({
        sportSlug: "football",
        name: "Bad Code",
        shortCode: "A!",
      }).success
    ).toBe(false);

    expect(
      confirmMatchResultSchema.safeParse({ homeScore: 2, awayScore: 1 }).success
    ).toBe(true);
    expect(
      confirmMatchResultSchema.safeParse({ homeScore: -1, awayScore: 1 }).success
    ).toBe(false);

    expect(
      bankApplicationSchema.safeParse({
        bankName: "Tashkent Bank",
        shortName: "TB",
        city: "Tashkent",
        applicantName: "Alisher",
        applicantEmail: "rep@tb.uz",
        applicantPhone: "+998901234567",
        applicantTitle: "Lead",
        password: "Password2026!",
      }).success
    ).toBe(true);

    // Tournament roster & date bounds validation
    const validSeasonUuid = "11111111-1111-4111-8111-111111111111";
    expect(
      createTournamentSchema.safeParse({
        seasonId: validSeasonUuid,
        name: "BSL Cup 2026",
        minRosterSize: 15,
        maxRosterSize: 10,
      }).success
    ).toBe(false);
    expect(
      createTournamentSchema.safeParse({
        seasonId: validSeasonUuid,
        name: "BSL Cup 2026",
        startsAt: "2026-10-10T10:00:00Z",
        endsAt: "2026-10-01T10:00:00Z",
      }).success
    ).toBe(false);
    expect(
      updateTournamentSchema.safeParse({
        minRosterSize: 12,
        maxRosterSize: 8,
      }).success
    ).toBe(false);
    expect(
      updateTournamentSchema.safeParse({
        name: "BSL Updated Cup",
        minRosterSize: 5,
        maxRosterSize: 22,
        startsAt: "2026-10-01T10:00:00Z",
        endsAt: "2026-10-15T10:00:00Z",
      }).success
    ).toBe(true);
  });
});

function collectStringLeaves(node: unknown, prefix = ""): Array<{ path: string; value: string }> {
  if (typeof node === "string") {
    return [{ path: prefix, value: node }];
  }
  if (Array.isArray(node)) {
    return node.flatMap((item, index) => collectStringLeaves(item, `${prefix}[${index}]`));
  }
  if (node && typeof node === "object") {
    return Object.entries(node).flatMap(([key, val]) =>
      collectStringLeaves(val, prefix ? `${prefix}.${key}` : key)
    );
  }
  return [];
}

describe("Uzbek Localization — Law O'RQ-1184 Alphabet & Tutuq Preservation", () => {
  const uzEntries = collectStringLeaves(uz);
  const ruEntries = collectStringLeaves(ru);

  it("maintains 1:1 dictionary key parity between uz and ru", () => {
    expect(uzEntries.map((e) => e.path)).toEqual(ruEntries.map((e) => e.path));
  });

  it("replaces all legacy O'/o'/G'/g' and Sh/sh/Ch/ch digraphs with Ö/ö, Ğ/ğ, Ş/ş, Ç/ç", () => {
    for (const entry of uzEntries) {
      // Allow English tagline and IANA timezone identifier
      if (entry.path === "brand.taglineEn") continue;
      const sanitized = entry.value.replaceAll("Asia/Tashkent", "");

      expect(
        /[OoGg]['‘’]/.test(sanitized),
        `Found legacy o'/g' digraph at ${entry.path}: "${entry.value}"`
      ).toBe(false);
      expect(
        /(sh|ch)/i.test(sanitized),
        `Found legacy sh/ch digraph at ${entry.path}: "${entry.value}"`
      ).toBe(false);
      expect(
        /[İı]/.test(sanitized),
        `Found non-Uzbek dotted/dotless I at ${entry.path}: "${entry.value}"`
      ).toBe(false);
    }

    const joined = uzEntries.map((e) => e.value).join(" ");
    for (const letter of ["Ö", "ö", "Ğ", "ğ", "Ş", "ş", "Ç", "ç"]) {
      expect(joined).toContain(letter);
    }
  });

  it("preserves the independent tutuq sign (') in words like E'lon, ma'lumot, ma'muriyat, sun'iy", () => {
    const joined = uzEntries.map((e) => e.value).join(" ");
    expect(joined).toContain("E'lon");
    expect(joined).toContain("ma'lumot");
    expect(joined).toContain("ma'muriyati");
    expect(joined).toContain("sun'iy");
  });
});
