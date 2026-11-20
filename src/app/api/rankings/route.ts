import { NextResponse } from "next/server";
import { getBankRankings } from "@/lib/db/queries";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getBankRankings({
      seasonSlug: searchParams.get("season") ?? undefined,
      sportSlug: searchParams.get("sport") ?? undefined,
    });
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
