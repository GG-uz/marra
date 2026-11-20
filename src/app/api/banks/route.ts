import { NextResponse } from "next/server";
import { listPublicBanks } from "@/lib/db/queries";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const banks = await listPublicBanks(q);
    return NextResponse.json({ banks });
  } catch (error) {
    return handleApiError(error);
  }
}
