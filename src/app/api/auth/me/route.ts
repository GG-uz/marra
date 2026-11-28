import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { handleApiError, HttpError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`auth-me:${ip}`, 120, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many requests. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const user = await getCurrentUser();
    return NextResponse.json(
      { user },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
