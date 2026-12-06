import type { OrganizationType, TournamentDivision } from "@/types/domain";

/**
 * Division rules (single source of truth):
 * - A UNIVERSITY / CORPORATE / SCHOOL tournament accepts only organizations of that type.
 * - An OPEN tournament accepts everyone, but is an exhibition event and is never rated.
 * - A match between organizations of different types is never rated, so each
 *   division keeps its own clean Elo table.
 */
export function divisionAcceptsOrganization(
  division: TournamentDivision,
  organizationType: OrganizationType | string
): boolean {
  return division === "OPEN" || division === organizationType;
}

export function isCrossDivisionMatch(
  homeOrganizationType: OrganizationType | string,
  awayOrganizationType: OrganizationType | string
): boolean {
  return homeOrganizationType !== awayOrganizationType;
}

export function resolveTournamentIsRated(
  division: TournamentDivision,
  requestedIsRated: boolean
): boolean {
  return division === "OPEN" ? false : requestedIsRated;
}
