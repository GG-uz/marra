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
  acceptInvitationSchema,
  applyTournamentSchema,
  bankApplicationSchema,
  confirmMatchResultSchema,
  createInvitationSchema,
  createMatchEventSchema,
  createMatchSchema,
  createPlayerSchema,
  createSeasonSchema,
  createTeamSchema,
  createTournamentSchema,
  createVenueSchema,
  isSafeHttpUrl,
  loginSchema,
  resetPasswordSchema,
  tournamentLifecycleSchema,
  updateBankProfileSchema,
  updateTiebreakSchema,
  updateTournamentSchema,
} from "@/lib/validation/schemas";
import { verifyPassword } from "@/lib/auth/password";
import { getAppBaseUrl } from "@/lib/mail/mailer";
import { getSupportTelegramConfig } from "@/lib/config/support";
import { handleApiError, readBoundedJson } from "@/lib/http";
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
        organizationType: "CORPORATE",
        bankName: "Tashkent Bank",
        shortName: "TB",
        city: "Tashkent",
        applicantName: "Alisher",
        applicantEmail: "rep@tb.uz",
        applicantPhone: "+998901234567",
        applicantTitle: "Lead",
        password: "Password2026!",
        acceptedLegal: true,
      }).success
    ).toBe(true);
    expect(
      bankApplicationSchema.safeParse({
        bankName: "Missing Type Org",
        shortName: "MT",
        city: "Tashkent",
        applicantName: "Alisher",
        applicantEmail: "rep2@tb.uz",
        applicantPhone: "+998901234567",
        applicantTitle: "Lead",
        password: "Password2026!",
      }).success
    ).toBe(false);
    expect(
      bankApplicationSchema.safeParse({
        organizationType: "INVALID_TYPE",
        bankName: "Bad Type Org",
        shortName: "BT",
        city: "Tashkent",
        applicantName: "Alisher",
        applicantEmail: "rep3@tb.uz",
        applicantPhone: "+998901234567",
        applicantTitle: "Lead",
        password: "Password2026!",
      }).success
    ).toBe(false);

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

describe("Mission 13 Security Hardening — XSS URLs, Host Header Injection, Bounded JSON & Error Handling", () => {
  it("blocks javascript:, data:, vbscript:, and file: URLs in websiteUrl fields (Stored XSS prevention)", () => {
    expect(isSafeHttpUrl("https://bank.uz")).toBe(true);
    expect(isSafeHttpUrl("http://bank.uz/sports")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHttpUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);

    expect(
      updateBankProfileSchema.safeParse({
        websiteUrl: "javascript:alert(document.cookie)",
      }).success
    ).toBe(false);
    expect(
      updateBankProfileSchema.safeParse({
        websiteUrl: "https://tcb.example",
      }).success
    ).toBe(true);
    expect(
      updateBankProfileSchema.safeParse({
        websiteUrl: "",
      }).success
    ).toBe(true);
  });

  it("prevents Host header injection in getAppBaseUrl during production when APP_URL is unset", () => {
    const spoofedReq = new Request("https://attacker.example/api/auth/forgot-password");
    expect(() =>
      getAppBaseUrl(spoofedReq, { NODE_ENV: "production" } as NodeJS.ProcessEnv)
    ).toThrow(/APP_URL must be explicitly configured/i);

    expect(
      getAppBaseUrl(spoofedReq, {
        NODE_ENV: "production",
        APP_URL: "https://bsl.uz/extra-path",
      } as NodeJS.ProcessEnv)
    ).toBe("https://bsl.uz");

    const localReq = new Request("http://127.0.0.1:3000/api/auth/forgot-password");
    expect(
      getAppBaseUrl(localReq, { NODE_ENV: "production" } as NodeJS.ProcessEnv)
    ).toBe("http://127.0.0.1:3000");
  });

  it("enforces bounded JSON payloads (413), rejects malformed JSON (400), bounds scrypt cost, and maps DB outage to 503", async () => {
    const oversized = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.uz", password: "x".repeat(70_000) }),
    });
    await expect(readBoundedJson(oversized, 64 * 1024)).rejects.toMatchObject({
      statusCode: 413,
    });

    const malformed = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
      body: "{bad-json",
    });
    await expect(readBoundedJson(malformed)).rejects.toMatchObject({
      statusCode: 400,
    });

    // Rejects excessive or malformed scrypt parameters without crashing
    expect(
      verifyPassword("Password2026!", "scrypt$1048576$8$1$salt$001122")
    ).toBe(false);
    expect(
      verifyPassword("Password2026!", "scrypt$16384$8$1$salt$not-valid-hex!")
    ).toBe(false);

    // Maps PostgreSQL connection failure to 503 without leaking internal details
    const outageRes = handleApiError({ code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:5432" });
    expect(outageRes.status).toBe(503);
    const outageBody = await outageRes.json();
    expect(outageBody.error).not.toContain("5432");
  });
});

describe("Mission 13.1 — Zod 4.6.7 Compatibility, Contracts & GHSA-mrhx-c7xc-m3w5 Regression Tests", () => {
  const validUuidA = "11111111-1111-4111-8111-111111111111";
  const validUuidB = "22222222-2222-4222-8222-222222222222";

  it("rejects oversized constrained collections quickly without O(N) element issue amplification (GHSA-mrhx-c7xc-m3w5)", () => {
    const hugeInvalidArray = Array.from({ length: 100_000 }, () => "not-a-uuid");

    const t0 = performance.now();
    const entryRes = applyTournamentSchema.safeParse({
      teamId: validUuidA,
      playerIds: hugeInvalidArray,
    });
    const entryElapsedMs = performance.now() - t0;

    expect(entryRes.success).toBe(false);
    expect(entryElapsedMs).toBeLessThan(500);
    if (!entryRes.success) {
      // Patched Zod 4.6.7 stops on collection size constraint rather than allocating 100k per-item issues
      expect(entryRes.error.issues.length).toBeLessThanOrEqual(5);
    }

    const t1 = performance.now();
    const tiebreakRes = updateTiebreakSchema.safeParse({
      groupId: validUuidA,
      orderedTeamIds: hugeInvalidArray,
    });
    const tiebreakElapsedMs = performance.now() - t1;

    expect(tiebreakRes.success).toBe(false);
    expect(tiebreakElapsedMs).toBeLessThan(500);
    if (!tiebreakRes.success) {
      expect(tiebreakRes.error.issues.length).toBeLessThanOrEqual(5);
    }

    // Valid bounded collections still succeed
    expect(
      applyTournamentSchema.safeParse({
        teamId: validUuidA,
        playerIds: [validUuidA, validUuidB],
        playersConsent: true,
      }).success
    ).toBe(true);
    expect(
      updateTiebreakSchema.safeParse({
        groupId: validUuidA,
        orderedTeamIds: [validUuidA, validUuidB],
      }).success
    ).toBe(true);
  });

  it("preserves trimming, coercion, nullable/optional handling, defaults, and tournament refinements in Zod 4", () => {
    // Email trimming before format validation
    const trimmedLogin = loginSchema.parse({
      email: "  manager.tcb@bsl.uz  ",
      password: "Password2026!",
    });
    expect(trimmedLogin.email).toBe("manager.tcb@bsl.uz");

    // Coerced nullable/optional player numeric fields & boolean defaults
    const playerNulls = createPlayerSchema.parse({
      teamId: validUuidA,
      fullName: "  Jasur Karimov  ",
      position: "FORWARD",
      jerseyNumber: null,
      birthYear: null,
    });
    expect(playerNulls.fullName).toBe("Jasur Karimov");
    expect(playerNulls.jerseyNumber).toBeNull();
    expect(playerNulls.birthYear).toBeNull();
    expect(playerNulls.isCaptain).toBe(false);

    const playerCoerced = createPlayerSchema.parse({
      teamId: validUuidA,
      fullName: "Azizbek Alimov",
      position: "GOALKEEPER",
      jerseyNumber: "1",
      birthYear: "1994",
    });
    expect(playerCoerced.jerseyNumber).toBe(1);
    expect(playerCoerced.birthYear).toBe(1994);

    // Optional literal empty strings preserved
    expect(
      createTeamSchema.safeParse({
        name: "Capital FC",
        shortCode: "CFC",
        primaryColor: "",
        captainName: "",
      }).success
    ).toBe(true);
    expect(
      createTeamSchema.safeParse({
        name: "Capital FC",
        shortCode: "CFC",
        primaryColor: "not-a-hex",
      }).success
    ).toBe(false);

    // Tournament defaults, ISO datetime parsing & exact custom refinement paths/messages
    const tournamentDefaults = createTournamentSchema.parse({
      seasonId: validUuidA,
      name: "Interbank Cup 2026",
      startsAt: "2026-06-01T10:00:00Z",
      endsAt: "2026-06-30T18:00:00.000Z",
    });
    expect(tournamentDefaults.sportSlug).toBe("football");
    expect(tournamentDefaults.format).toBe("GROUP_AND_KNOCKOUT");
    expect(tournamentDefaults.status).toBe("REGISTRATION_OPEN");
    expect(tournamentDefaults.maxTeams).toBe(16);
    expect(tournamentDefaults.minRosterSize).toBe(5);
    expect(tournamentDefaults.maxRosterSize).toBe(22);

    const badRoster = createTournamentSchema.safeParse({
      seasonId: validUuidA,
      name: "Bad Roster Cup",
      minRosterSize: 20,
      maxRosterSize: 10,
    });
    expect(badRoster.success).toBe(false);
    if (!badRoster.success) {
      expect(badRoster.error.issues[0]?.path).toEqual(["minRosterSize"]);
      expect(badRoster.error.issues[0]?.message).toBe(
        "Minimum roster size cannot exceed maximum roster size"
      );
    }

    const badDates = updateTournamentSchema.safeParse({
      startsAt: "2026-07-10T10:00:00Z",
      endsAt: "2026-07-01T10:00:00Z",
    });
    expect(badDates.success).toBe(false);
    if (!badDates.success) {
      expect(badDates.error.issues[0]?.path).toEqual(["endsAt"]);
      expect(badDates.error.issues[0]?.message).toBe(
        "Tournament end date cannot be earlier than start date"
      );
    }

    // Match, event, onboarding, season & venue schemas remain intact
    expect(
      createMatchSchema.safeParse({
        stage: "GROUP",
        roundName: "Matchday 1",
        homeTeamId: validUuidA,
        awayTeamId: validUuidB,
        scheduledAt: "2026-06-05T14:00:00Z",
      }).success
    ).toBe(true);
    expect(
      createMatchEventSchema.safeParse({
        teamId: validUuidA,
        playerId: null,
        eventType: "GOAL",
        minute: "45",
        extraMinute: "2",
      }).success
    ).toBe(true);
    expect(
      createInvitationSchema.safeParse({
        email: "  org@bsl.uz ",
        fullName: "Organizer Test",
        roleCode: "ORGANIZER",
        bankId: null,
      }).success
    ).toBe(true);
    expect(
      acceptInvitationSchema.safeParse({
        token: "a".repeat(48),
        password: "StrongPassword2026!",
        phone: "",
      }).success
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        token: "b".repeat(48),
        password: "StrongPassword2026!",
      }).success
    ).toBe(true);
    expect(
      createSeasonSchema.safeParse({
        name: "Season 2027",
        year: "2027",
        startsAt: "2027-03-01T00:00:00Z",
        endsAt: "2027-12-20T23:59:59Z",
      }).success
    ).toBe(true);
    expect(
      createVenueSchema.safeParse({
        name: "Tashkent Arena",
        address: "Chilonzor 12",
        capacity: null,
      }).success
    ).toBe(true);
  });

  it("preserves exact HTTP 400 API response contract from handleApiError(ZodError)", async () => {
    const parsed = applyTournamentSchema.safeParse({
      teamId: "bad-uuid",
      playerIds: ["bad-player-uuid"],
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const res = handleApiError(parsed.error);
      expect(res.status).toBe(400);
      const body = (await res.json()) as {
        error: string;
        details: Array<{ path: string; message: string }>;
      };
      expect(body.error).toBe("Validation failed");
      expect(Array.isArray(body.details)).toBe(true);
      expect(body.details.map((d) => d.path)).toContain("teamId");
      expect(body.details.map((d) => d.path)).toContain("playerIds.0");
      expect(body.details.every((d) => typeof d.message === "string" && d.message.length > 0)).toBe(true);
    }

    // Mission 14.1 tournamentLifecycleSchema validation
    expect(
      tournamentLifecycleSchema.safeParse({ action: "ARCHIVE", reason: "Season ended" }).success
    ).toBe(true);
    expect(
      tournamentLifecycleSchema.safeParse({ action: "CANCEL" }).success
    ).toBe(true);
    expect(
      tournamentLifecycleSchema.safeParse({ action: "RESTORE" }).success
    ).toBe(true);
    expect(
      tournamentLifecycleSchema.safeParse({ action: "DROP_ALL" }).success
    ).toBe(false);
  });

  it("Mission 14.2: resolves configurable Telegram support handle safely and rejects URL/XSS injection", () => {
    expect(getSupportTelegramConfig(undefined)).toEqual({
      username: "Xabibullayev_007",
      handle: "@Xabibullayev_007",
      url: "https://t.me/Xabibullayev_007",
    });
    expect(getSupportTelegramConfig("@bsl_support_team")).toEqual({
      username: "bsl_support_team",
      handle: "@bsl_support_team",
      url: "https://t.me/bsl_support_team",
    });
    expect(getSupportTelegramConfig("https://t.me/bsl_helpdesk?start=1")).toEqual({
      username: "bsl_helpdesk",
      handle: "@bsl_helpdesk",
      url: "https://t.me/bsl_helpdesk",
    });
    // Unsafe or too-short values fall back strictly to default
    expect(getSupportTelegramConfig("javascript:alert(1)").username).toBe(
      "Xabibullayev_007"
    );
    expect(getSupportTelegramConfig("../evil").username).toBe(
      "Xabibullayev_007"
    );
    expect(getSupportTelegramConfig("ab").username).toBe("Xabibullayev_007");
  });
});
