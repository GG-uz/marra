import { z } from "zod";

/**
 * Validates that an optional website URL uses strictly `http://` or `https://` protocol,
 * blocking `javascript:`, `data:`, `vbscript:`, and other dangerous URI schemes (Stored XSS).
 */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const safeOptionalHttpUrlSchema = z
  .string()
  .trim()
  .max(200)
  .refine((val) => val === "" || isSafeHttpUrl(val), {
    message: "Website URL must use http:// or https://",
  })
  .optional();

/**
 * Normalizes blank strings `""` to `null` while leaving `undefined` untouched
 * so partial PATCH updates don't wipe fields and clearing a form input doesn't fail validation.
 */
export const optionalHemisStudentIdSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  },
  z.string().max(64).nullable().optional()
);

export const optionalHttpsCertificateUrlSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  },
  z
    .string()
    .max(500)
    .refine((val) => isSafeHttpsUrl(val), {
      message: "HEMIS certificate URL must use https://",
    })
    .nullable()
    .optional()
);

export const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
});

export const bankApplicationSchema = z.object({
  organizationType: z.enum(["UNIVERSITY", "CORPORATE", "SCHOOL"]),
  // Only for CORPORATE: bank vs. regular business. Ignored for universities.
  corporateKind: z.enum(["BANK", "COMPANY"]).optional().nullable(),
  bankName: z.string().trim().min(2).max(140),
  shortName: z.string().trim().min(2).max(40),
  licenseNumber: z.string().trim().max(60).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(80).default("Tashkent"),
  websiteUrl: safeOptionalHttpUrlSchema,
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  applicantName: z.string().trim().min(2).max(120),
  applicantEmail: z.string().trim().email().max(160),
  applicantPhone: z.string().trim().min(7).max(32),
  applicantTitle: z.string().trim().min(2).max(100),
  password: z.string().min(8).max(128),
  // Terms + privacy policy + personal-data consent (checkbox on the form). Enforced here, not only in the UI.
  acceptedLegal: z.literal(true),
});

export const reviewBankApplicationSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNotes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const updateBankProfileSchema = z.object({
  descriptionRu: z.string().trim().max(1500).optional(),
  descriptionUz: z.string().trim().max(1500).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  websiteUrl: safeOptionalHttpUrlSchema,
  // Schools only: allow photos of their matches (the school confirms it holds
  // the parents' consent). Rejected for other organization types.
  allowMatchPhotos: z.boolean().optional(),
});

export const createTeamSchema = z.object({
  sportSlug: z.string().trim().min(2).max(40).default("football"),
  name: z.string().trim().min(2).max(100),
  shortCode: z
    .string()
    .trim()
    .min(2)
    .max(6)
    .regex(/^[A-Za-z0-9]+$/, "Short code must be alphanumeric"),
  captainName: z.string().trim().max(120).optional().or(z.literal("")),
  coachName: z.string().trim().max(120).optional().or(z.literal("")),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional()
    .or(z.literal("")),
});

/** A pupil's class, e.g. "9А", "11 B", "7-V". School players only. */
export const schoolClassSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/^[0-9]{1,2}[\s-]?[\p{L}]{0,3}$/u, "Invalid school class");

export const createPlayerSchema = z.object({
  teamId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  position: z.enum([
    "GOALKEEPER",
    "DEFENDER",
    "MIDFIELDER",
    "FORWARD",
    "UNIVERSAL",
  ]),
  jerseyNumber: z.coerce.number().int().min(1).max(99).nullable().optional(),
  birthYear: z.coerce.number().int().min(1950).max(2012).nullable().optional(),
  isCaptain: z.boolean().optional().default(false),
  hemisStudentId: optionalHemisStudentIdSchema,
  hemisCertificateUrl: optionalHttpsCertificateUrlSchema,
  // School players only (required there, ignored elsewhere; enforced in createPlayerTx).
  schoolClass: schoolClassSchema.optional(),
  guardianConsent: z.boolean().optional(),
});

export const updatePlayerSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  position: z
    .enum(["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD", "UNIVERSAL"])
    .optional(),
  jerseyNumber: z.coerce.number().int().min(1).max(99).nullable().optional(),
  birthYear: z.coerce.number().int().min(1950).max(2012).nullable().optional(),
  hemisStudentId: optionalHemisStudentIdSchema,
  hemisCertificateUrl: optionalHttpsCertificateUrlSchema,
  schoolClass: schoolClassSchema.optional(),
});

export const verifyHemisSchema = z.object({
  verified: z.boolean(),
});

export const createTournamentSchema = z
  .object({
    seasonId: z.string().uuid(),
    sportSlug: z.string().trim().default("football"),
    name: z.string().trim().min(3).max(160),
    descriptionRu: z.string().trim().max(2000).optional().default(""),
    descriptionUz: z.string().trim().max(2000).optional().default(""),
    rulesRu: z.string().trim().max(3000).optional().default(""),
    rulesUz: z.string().trim().max(3000).optional().default(""),
    format: z
      .enum(["GROUP_AND_KNOCKOUT", "LEAGUE", "KNOCKOUT"])
      .default("GROUP_AND_KNOCKOUT"),
    scoringMode: z.enum(["ELO", "NON_ELO"]).optional(),
    tier: z.enum(["LOCAL", "CITY", "NATIONAL"]).default("LOCAL"),
    isRated: z.boolean().default(true),
    // UNIVERSITY / CORPORATE / SCHOOL tournaments accept only that organization type;
    // OPEN accepts everyone and is never rated.
    division: z
      .enum(["UNIVERSITY", "CORPORATE", "SCHOOL", "OPEN"])
      .default("UNIVERSITY"),
    status: z
      .enum([
        "UPCOMING",
        "REGISTRATION_OPEN",
        "REGISTRATION_CLOSED",
        "ACTIVE",
      ])
      .default("REGISTRATION_OPEN"),
    maxTeams: z.coerce.number().int().min(2).max(64).default(16),
    minRosterSize: z.coerce.number().int().min(1).max(30).default(5),
    maxRosterSize: z.coerce.number().int().min(1).max(40).default(22),
    startsAt: z.string().datetime().optional().nullable(),
    endsAt: z.string().datetime().optional().nullable(),
    organizerId: z.string().uuid().optional().nullable(),
  })
  .refine((d) => d.minRosterSize <= d.maxRosterSize, {
    message: "Minimum roster size cannot exceed maximum roster size",
    path: ["minRosterSize"],
  })
  .refine(
    (d) =>
      !d.startsAt ||
      !d.endsAt ||
      new Date(d.startsAt).getTime() <= new Date(d.endsAt).getTime(),
    {
      message: "Tournament end date cannot be earlier than start date",
      path: ["endsAt"],
    }
  );

export const updateTournamentSchema = z
  .object({
    name: z.string().trim().min(3).max(160).optional(),
    status: z
      .enum([
        "UPCOMING",
        "REGISTRATION_OPEN",
        "REGISTRATION_CLOSED",
        "ACTIVE",
      ])
      .optional(),
    rulesRu: z.string().trim().max(3000).optional(),
    rulesUz: z.string().trim().max(3000).optional(),
    descriptionRu: z.string().trim().max(2000).optional(),
    descriptionUz: z.string().trim().max(2000).optional(),
    maxTeams: z.coerce.number().int().min(2).max(64).optional(),
    minRosterSize: z.coerce.number().int().min(1).max(30).optional(),
    maxRosterSize: z.coerce.number().int().min(1).max(40).optional(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (d) =>
      d.minRosterSize === undefined ||
      d.maxRosterSize === undefined ||
      d.minRosterSize <= d.maxRosterSize,
    {
      message: "Minimum roster size cannot exceed maximum roster size",
      path: ["minRosterSize"],
    }
  )
  .refine(
    (d) =>
      !d.startsAt ||
      !d.endsAt ||
      new Date(d.startsAt).getTime() <= new Date(d.endsAt).getTime(),
    {
      message: "Tournament end date cannot be earlier than start date",
      path: ["endsAt"],
    }
  );

export const applyTournamentSchema = z.object({
  teamId: z.string().uuid(),
  playerIds: z.array(z.string().uuid()).min(1).max(40),
  // The organization confirms every listed player agreed to the processing and
  // publication of their name, roster, results and match photos.
  playersConsent: z.literal(true),
});

export const reviewEntrySchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNotes: z.string().trim().max(400).optional().or(z.literal("")),
});

export const createGroupSchema = z.object({
  code: z.string().trim().min(1).max(8),
  name: z.string().trim().min(2).max(60),
  advancingCount: z.coerce.number().int().min(1).max(8).default(2),
});

export const assignGroupTeamSchema = z.object({
  groupId: z.string().uuid(),
  teamId: z.string().uuid(),
});

export const createMatchSchema = z.object({
  groupId: z.string().uuid().nullable().optional(),
  stage: z.enum([
    "QUALIFICATION",
    "GROUP",
    "PLAY_IN",
    "ROUND_OF_64",
    "ROUND_OF_32",
    "ROUND_OF_16",
    "QUARTERFINAL",
    "SEMIFINAL",
    "THIRD_PLACE",
    "FINAL",
  ]),
  matchType: z
    .enum(["FRIENDLY", "QUALIFICATION", "CHAMPIONSHIP"])
    .optional(),
  isRated: z.boolean().optional(),
  roundName: z.string().trim().min(1).max(80),
  matchNumber: z.coerce.number().int().min(1).max(500).default(1),
  bracketSlot: z.string().trim().max(40).nullable().optional(),
  homeTeamId: z.string().uuid().nullable().optional(),
  awayTeamId: z.string().uuid().nullable().optional(),
  homePlaceholder: z.string().trim().max(80).nullable().optional(),
  awayPlaceholder: z.string().trim().max(80).nullable().optional(),
  venueId: z.string().uuid().nullable().optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  nextMatchId: z.string().uuid().nullable().optional(),
  nextMatchSlot: z.enum(["HOME", "AWAY"]).nullable().optional(),
  loserNextMatchId: z.string().uuid().nullable().optional(),
  loserNextMatchSlot: z.enum(["HOME", "AWAY"]).nullable().optional(),
});

export const updateMatchStatusSchema = z.object({
  status: z.enum(["SCHEDULED", "LIVE", "POSTPONED", "CANCELLED"]),
  scheduledAt: z.string().datetime().nullable().optional(),
  venueId: z.string().uuid().nullable().optional(),
});

export const confirmMatchResultSchema = z.object({
  homeScore: z.coerce.number().int().min(0).max(50),
  awayScore: z.coerce.number().int().min(0).max(50),
  homePenalties: z.coerce.number().int().min(0).max(30).nullable().optional(),
  awayPenalties: z.coerce.number().int().min(0).max(30).nullable().optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  // Who refereed: first and last name only, shown on the public match page.
  refereeName: z.string().trim().min(2).max(120).optional().or(z.literal("")),
});

export const createMatchEventSchema = z.object({
  teamId: z.string().uuid(),
  playerId: z.string().uuid().nullable().optional(),
  eventType: z.enum([
    "GOAL",
    "OWN_GOAL",
    "PENALTY_GOAL",
    "YELLOW_CARD",
    "RED_CARD",
    "ASSIST",
    "PENALTY_SHOOTOUT_SCORED",
    "PENALTY_SHOOTOUT_MISSED",
  ]),
  minute: z.coerce.number().int().min(0).max(150),
  extraMinute: z.coerce.number().int().min(1).max(30).nullable().optional(),
  note: z.string().trim().max(200).optional().or(z.literal("")),
});

export const updateTiebreakSchema = z.object({
  groupId: z.string().uuid(),
  orderedTeamIds: z.array(z.string().uuid()).min(2).max(64),
});

export const updateUserRoleSchema = z.object({
  roleCode: z.enum(["SUPER_ADMIN", "ORGANIZER", "ORG_MANAGER", "GUEST"]),
  bankId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email().max(160),
  fullName: z.string().trim().min(2).max(120),
  roleCode: z.enum(["ORGANIZER", "ORG_MANAGER", "SUPER_ADMIN"]),
  bankId: z.string().uuid().nullable().optional(),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(32).max(128),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(32).optional().or(z.literal("")),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(128),
  password: z.string().min(8).max(128),
});

export const createSeasonSchema = z.object({
  name: z.string().trim().min(2).max(80),
  year: z.coerce.number().int().min(2024).max(2100),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  isActive: z.boolean().default(true),
});

export const createVenueSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80).default("Tashkent"),
  address: z.string().trim().min(3).max(200),
  surfaceType: z.string().trim().max(60).default("artificial_turf"),
  capacity: z.coerce.number().int().min(0).max(100000).nullable().optional(),
});

export const tournamentLifecycleSchema = z.object({
  action: z.enum(["CANCEL", "ARCHIVE", "RESTORE"]),
  reason: z.string().trim().max(300).optional().or(z.literal("")),
});

export const createStandaloneMatchSchema = z
  .object({
    disciplineId: z.string().uuid(),
    seasonId: z.string().uuid().optional(),
    homeTeamId: z.string().uuid(),
    awayTeamId: z.string().uuid(),
    matchType: z
      .enum(["FRIENDLY", "QUALIFICATION", "CHAMPIONSHIP"])
      .default("FRIENDLY"),
    isRated: z.boolean().optional(),
    stage: z
      .enum(["QUALIFICATION", "GROUP"])
      .optional(),
    roundName: z.string().trim().min(1).max(80).default("Rated Match"),
    venueId: z.string().uuid().nullable().optional(),
    scheduledAt: z.string().datetime().nullable().optional(),
    notes: z.string().trim().max(500).optional().or(z.literal("")),
  })
  .refine((d) => d.homeTeamId !== d.awayTeamId, {
    message: "Home and away teams must be different",
    path: ["awayTeamId"],
  });

export const academicPlacementsSchema = z.object({
  placements: z
    .array(
      z.object({
        organizationId: z.string().uuid(),
        teamId: z.string().uuid().nullable().optional(),
        placement: z.coerce.number().int().min(1).max(500),
        score: z.coerce.number().nullable().optional(),
      })
    )
    .min(1)
    .max(200)
    .refine(
      (items) =>
        new Set(items.map((item) => item.organizationId)).size === items.length,
      {
        message: "Duplicate organization entries are not allowed",
      }
    )
    .refine(
      (items) =>
        new Set(items.map((item) => item.placement)).size === items.length,
      {
        message: "Duplicate placement ranks are not allowed",
      }
    ),
});

export const resetSeasonSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: z.string().trim().min(2).max(80).optional(),
    year: z.coerce.number().int().min(2024).max(2100),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
  })
  .refine(
    (d) => new Date(d.endsAt).getTime() > new Date(d.startsAt).getTime(),
    {
      message: "Season end date must be after start date",
      path: ["endsAt"],
    }
  );

export const createChallengeSchema = z.object({
  disciplineId: z.string().uuid(),
  challengerTeamId: z.string().uuid(),
  opponentOrgId: z.string().uuid(),
  isRated: z.boolean().default(true),
  proposedAt: z.string().datetime(),
  venue: z.string().trim().max(200).optional().or(z.literal("")),
  note: z.string().trim().max(500).optional().or(z.literal("")),
});

export const respondChallengeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ACCEPT"),
    opponentTeamId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("DECLINE"),
  }),
  z.object({
    action: z.literal("CANCEL"),
  }),
]);
