import { NextResponse } from "next/server";
import { listSeasonsWithStats } from "@/lib/db/queries";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const seasons = await listSeasonsWithStats();
    return NextResponse.json({ seasons });
  } catch (error) {
    return handleApiError(error);
  }
}
