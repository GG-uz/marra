import { NextResponse } from "next/server";
import { getOrganizationProfile } from "@/lib/db/queries";
import { handleApiError, HttpError } from "@/lib/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const { searchParams } = new URL(request.url);
    const seasonId =
      searchParams.get("seasonId") ?? searchParams.get("season") ?? undefined;

    const profile = await getOrganizationProfile(slug, seasonId);
    if (!profile) {
      throw new HttpError("Organization not found", 404);
    }

    return NextResponse.json(profile);
  } catch (error) {
    return handleApiError(error);
  }
}
