import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/**
 * Minimal read-only liveness & database connectivity probe for container/proxy health checks.
 * Never exposes database credentials, hostnames, internal versions, or stack traces.
 */
export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    await query("SELECT 1");
    return NextResponse.json(
      { status: "ok", db: "ok", timestamp },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const code =
      typeof (error as { code?: unknown })?.code === "string"
        ? (error as { code: string }).code
        : "DB_UNAVAILABLE";
    console.error("[MARRA Health Check Failed]", { code });
    return NextResponse.json(
      { status: "degraded", db: "unavailable", timestamp },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
