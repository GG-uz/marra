export type RoleCode = "SUPER_ADMIN" | "ORGANIZER" | "ORG_MANAGER" | "GUEST";

export type OrganizationType = "UNIVERSITY" | "SCHOOL" | "CORPORATE";
export type OrganizationStatus = "PENDING" | "VERIFIED" | "SUSPENDED" | "REJECTED";
export type OrganizationApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

/** Backward-compatible aliases kept during Stage 1 migration */
export type BankStatus = OrganizationStatus;
export type BankApplicationStatus = OrganizationApplicationStatus;

export type DisciplineCategory = "SPORTS" | "ACADEMICS";
export type ScoringMode = "ELO" | "NON_ELO";
export type TournamentTier = "LOCAL" | "CITY" | "NATIONAL";
/** Competition division: UNIVERSITY / CORPORATE accept only that org type; OPEN is unrated and open to all. */
export type TournamentDivision = "UNIVERSITY" | "CORPORATE" | "SCHOOL" | "OPEN";
/** Only for CORPORATE organizations: bank vs. regular business. */
export type CorporateKind = "BANK" | "COMPANY";

export type TournamentFormat = "GROUP_AND_KNOCKOUT" | "LEAGUE" | "KNOCKOUT";
export type TournamentStatus =
  | "UPCOMING"
  | "REGISTRATION_OPEN"
  | "REGISTRATION_CLOSED"
  | "ACTIVE"
  | "COMPLETED"
  | "CANCELLED";

export type EntryStatus = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";

export type MatchStage =
  | "QUALIFICATION"
  | "GROUP"
  | "PLAY_IN"
  | "ROUND_OF_64"
  | "ROUND_OF_32"
  | "ROUND_OF_16"
  | "QUARTERFINAL"
  | "SEMIFINAL"
  | "THIRD_PLACE"
  | "FINAL";

export type MatchType = "FRIENDLY" | "QUALIFICATION" | "CHAMPIONSHIP";

export type MatchStatus =
  | "SCHEDULED"
  | "LIVE"
  | "FINISHED"
  | "POSTPONED"
  | "CANCELLED";

export type MatchEventType =
  | "GOAL"
  | "OWN_GOAL"
  | "PENALTY_GOAL"
  | "YELLOW_CARD"
  | "RED_CARD"
  | "ASSIST"
  | "PENALTY_SHOOTOUT_SCORED"
  | "PENALTY_SHOOTOUT_MISSED";

export type PlayerPosition =
  | "GOALKEEPER"
  | "DEFENDER"
  | "MIDFIELDER"
  | "FORWARD"
  | "UNIVERSAL";

export type RatingLedgerSourceType =
  | "ELO_MATCH"
  | "NON_ELO_TOURNAMENT"
  | "SEASON_RESET"
  | "MANUAL_ADJUSTMENT";

export type MarraRankTier =
  | "Bronze"
  | "Silver"
  | "Gold"
  | "Platinum"
  | "Diamond"
  | "Legend";

export interface RankingPolicy {
  champion: number;
  runnerUp: number;
  thirdPlace: number;
  fourthPlace: number;
  participant: number;
  maxCountedTeamsPerBank: number;
  tier?: TournamentTier;
  isPilotPolicy: boolean;
}

export const DEFAULT_PILOT_RANKING_POLICY: RankingPolicy = {
  champion: 100,
  runnerUp: 70,
  thirdPlace: 50,
  fourthPlace: 30,
  participant: 10,
  maxCountedTeamsPerBank: 1,
  isPilotPolicy: true,
};

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleCode;
  /** Organization ID (canonical MARRA v2 field) */
  organizationId?: string | null;
  /** Compatibility mirror of organizationId for Stage 1 UI/API stability */
  bankId: string | null;
  bankName: string | null;
  bankSlug: string | null;
  bankStatus: OrganizationStatus | null;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  type?: OrganizationType;
  licenseNumber: string | null;
  city: string;
  websiteUrl: string | null;
  logoUrl: string | null;
  descriptionRu: string;
  descriptionUz: string;
  status: OrganizationStatus;
  verifiedAt: string | null;
  createdAt: string;
}

/** Backward-compatible alias */
export type BankRecord = OrganizationRecord;

export interface DisciplineRecord {
  id: string;
  slug: string;
  nameRu: string;
  nameUz: string;
  category: DisciplineCategory;
  defaultScoringMode: ScoringMode;
  isActive: boolean;
  rulesSummaryRu: string;
  rulesSummaryUz: string;
}

export interface TeamRecord {
  id: string;
  bankId: string;
  organizationId?: string;
  bankName?: string;
  bankShortName?: string;
  bankSlug?: string;
  sportId: string;
  disciplineId?: string;
  sportSlug?: string;
  name: string;
  shortCode: string;
  captainName: string | null;
  coachName: string | null;
  primaryColor: string | null;
  isActive: boolean;
}

export interface StandingRow {
  teamId: string;
  teamName: string;
  shortCode: string;
  bankId: string;
  bankName: string;
  bankSlug: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  rank: number;
  manualTiebreakRank: number | null;
  needsOrganizerTiebreak: boolean;
}

export interface MatchSummary {
  id: string;
  tournamentId: string | null;
  tournamentName: string;
  tournamentSlug: string;
  disciplineId?: string;
  seasonId?: string;
  groupId: string | null;
  groupCode: string | null;
  groupName: string | null;
  stage: MatchStage;
  matchType?: MatchType;
  isRated?: boolean;
  roundName: string;
  matchNumber: number;
  bracketSlot: string | null;
  homeTeamId: string | null;
  homeTeamName: string | null;
  homeTeamCode: string | null;
  homeBankSlug: string | null;
  awayTeamId: string | null;
  awayTeamName: string | null;
  awayTeamCode: string | null;
  awayBankSlug: string | null;
  homePlaceholder: string | null;
  awayPlaceholder: string | null;
  venueId: string | null;
  venueName: string | null;
  venueCity: string | null;
  /** Referee's first and last name, when the organizer stated it (match page only). */
  refereeName?: string | null;
  scheduledAt: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  homePenalties: number | null;
  awayPenalties: number | null;
  winnerTeamId: string | null;
  nextMatchId: string | null;
  nextMatchSlot: "HOME" | "AWAY" | null;
  loserNextMatchId: string | null;
  loserNextMatchSlot: "HOME" | "AWAY" | null;
  resultConfirmedAt: string | null;
}

export interface BankRankingRow {
  rank: number;
  bankId: string;
  bankName: string;
  shortName: string;
  bankSlug: string;
  logoUrl: string | null;
  totalPoints: number;
  tournamentsPlayed: number;
  championships: number;
  podiums: number;
}

export interface OrganizationDisciplineRatingRecord {
  id: string;
  seasonId: string;
  organizationId: string;
  disciplineId: string;
  ratingM: number;
  peakRatingM: number;
  ratedEventsCount: number;
  wins: number;
  draws: number;
  losses: number;
  updatedAt: string;
}

export interface RatingLedgerRecord {
  id: string;
  seasonId: string;
  organizationId: string;
  disciplineId: string;
  sourceType: RatingLedgerSourceType;
  sourceId: string | null;
  ratingBefore: number;
  delta: number;
  ratingAfter: number;
  metaJson: Record<string, unknown>;
  createdAt: string;
}

export interface CompetitionPlacementRecord {
  id: string;
  tournamentId: string;
  organizationId: string;
  teamId: string | null;
  placement: number;
  score: number | null;
  createdAt: string;
}

export type MatchChallengeStatus =
  | "PENDING"
  | "ACCEPTED"
  | "DECLINED"
  | "CANCELLED";

export interface MatchChallengeRecord {
  id: string;
  seasonId: string;
  seasonName: string;
  disciplineId: string;
  disciplineSlug: string;
  disciplineNameRu: string;
  disciplineNameUz: string;
  challengerOrgId: string;
  challengerOrgName: string;
  challengerOrgShortName: string;
  challengerOrgSlug: string;
  challengerTeamId: string;
  challengerTeamName: string;
  challengerTeamCode: string;
  opponentOrgId: string;
  opponentOrgName: string;
  opponentOrgShortName: string;
  opponentOrgSlug: string;
  opponentTeamId: string | null;
  opponentTeamName: string | null;
  opponentTeamCode: string | null;
  isRated: boolean;
  proposedAt: string;
  venue: string | null;
  note: string | null;
  status: MatchChallengeStatus;
  resultingMatchId: string | null;
  resultingMatchStatus: MatchStatus | null;
  resultingHomeScore: number | null;
  resultingAwayScore: number | null;
  /** Friendly score dispute open (both teams sent different scores). */
  resultingMatchDisputed: boolean;
  /** The viewer's own score report for the resulting match, if sent. */
  myScoreReport: { homeScore: number; awayScore: number } | null;
  /** A school in the match has not allowed photos: report without a photo. */
  photosBlocked: boolean;
  createdBy: string;
  respondedBy: string | null;
  createdAt: string;
  updatedAt: string;
}
