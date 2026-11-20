export type RoleCode = "SUPER_ADMIN" | "ORGANIZER" | "BANK_MANAGER" | "GUEST";

export type BankStatus = "PENDING" | "VERIFIED" | "SUSPENDED" | "REJECTED";
export type BankApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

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
  | "GROUP"
  | "QUARTERFINAL"
  | "SEMIFINAL"
  | "THIRD_PLACE"
  | "FINAL";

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

export interface RankingPolicy {
  champion: number;
  runnerUp: number;
  thirdPlace: number;
  fourthPlace: number;
  participant: number;
  maxCountedTeamsPerBank: number;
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
  bankId: string | null;
  bankName: string | null;
  bankSlug: string | null;
  bankStatus: BankStatus | null;
}

export interface BankRecord {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  licenseNumber: string | null;
  city: string;
  websiteUrl: string | null;
  logoUrl: string | null;
  descriptionRu: string;
  descriptionUz: string;
  status: BankStatus;
  verifiedAt: string | null;
  createdAt: string;
}

export interface TeamRecord {
  id: string;
  bankId: string;
  bankName?: string;
  bankShortName?: string;
  bankSlug?: string;
  sportId: string;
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
  tournamentId: string;
  tournamentName: string;
  tournamentSlug: string;
  groupId: string | null;
  groupCode: string | null;
  groupName: string | null;
  stage: MatchStage;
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
