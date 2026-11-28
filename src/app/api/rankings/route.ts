import { NextResponse } from "next/server";
import {
  getMarraRankings,
  type MarraOrgTypeFilter,
  type MarraRankingsMode,
} from "@/lib/db/queries";
import { handleApiError, HttpError } from "@/lib/http";

const VALID_MODES = new Set<MarraRankingsMode>([
  "overall",
  "sports",
  "academics",
  "discipline",
]);

const VALID_ORG_TYPES = new Set<MarraOrgTypeFilter>([
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
  "ALL",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawMode = (searchParams.get("mode") ?? "overall").trim().toLowerCase();
    if (!VALID_MODES.has(rawMode as MarraRankingsMode)) {
      throw new HttpError(
        "Invalid mode parameter. Expected one of: overall, sports, academics, discipline",
        400
      );
    }
    const mode = rawMode as MarraRankingsMode;

    const rawOrgType = (searchParams.get("orgType") ?? "UNIVERSITY")
      .trim()
      .toUpperCase();
    if (!VALID_ORG_TYPES.has(rawOrgType as MarraOrgTypeFilter)) {
      throw new HttpError(
        "Invalid orgType parameter. Expected one of: UNIVERSITY, CORPORATE, SCHOOL, ALL",
        400
      );
    }
    const orgType = rawOrgType as MarraOrgTypeFilter;

    const disciplineId =
      searchParams.get("disciplineId") ??
      searchParams.get("discipline") ??
      undefined;
    if (mode === "discipline" && !disciplineId?.trim()) {
      throw new HttpError(
        "disciplineId query parameter is required when mode=discipline",
        400
      );
    }

    const seasonId =
      searchParams.get("seasonId") ??
      searchParams.get("season") ??
      undefined;

    const data = await getMarraRankings({
      mode,
      disciplineId,
      seasonId,
      orgType,
    });

    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
