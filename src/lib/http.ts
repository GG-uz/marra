import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthorizationError } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";

const DEFAULT_MAX_JSON_BYTES = 64 * 1024; // 64 KB safeguard against oversized collection DoS

export class HttpError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function assertSameOrigin(request: Request): void {
  if (!verifySameOrigin(request)) {
    throw new HttpError("Cross-origin mutation request blocked", 403);
  }
}

/**
 * Safely parses a JSON request body with strict byte-size bounds and clean 400/413 responses.
 * Mitigates oversized collection / memory exhaustion payloads (e.g. CWE-770 / Zod DoS vectors).
 */
export async function readBoundedJson<T = unknown>(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES
): Promise<T> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError("Request payload exceeds allowed size limit", 413);
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new HttpError("Unable to read request body", 400);
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new HttpError("Request payload exceeds allowed size limit", 413);
  }

  if (!rawText.trim()) {
    throw new HttpError("Request body is empty", 400);
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new HttpError("Invalid JSON request body", 400);
  }
}

const DB_UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "ECONNRESET",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08006", // connection_failure
]);

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode }
    );
  }
  if (error instanceof HttpError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode }
    );
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: error.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  // Handle PostgreSQL unique / FK / check / availability errors cleanly
  const pgErr = error as { code?: string; constraint?: string; name?: string };
  if (pgErr?.code && DB_UNAVAILABLE_CODES.has(pgErr.code)) {
    console.error("[BSL DB Unavailable]", { code: pgErr.code });
    return NextResponse.json(
      { error: "Service temporarily unavailable. Please try again shortly." },
      { status: 503 }
    );
  }
  if (pgErr?.code === "23505") {
    return NextResponse.json(
      {
        error: "Duplicate record conflict",
        constraint: pgErr.constraint ?? null,
      },
      { status: 409 }
    );
  }
  if (pgErr?.code === "23503") {
    return NextResponse.json(
      { error: "Referenced entity does not exist" },
      { status: 400 }
    );
  }
  if (pgErr?.code === "23514") {
    return NextResponse.json(
      { error: "Database constraint validation failed" },
      { status: 400 }
    );
  }
  if (pgErr?.code === "22P02") {
    return NextResponse.json(
      { error: "Invalid identifier format" },
      { status: 400 }
    );
  }
  if (pgErr?.code === "42501") {
    return NextResponse.json(
      { error: "Access denied by database security policy" },
      { status: 403 }
    );
  }

  // Log only sanitized error metadata (never dump full error objects containing credentials/PII)
  const errName = error instanceof Error ? error.name : "UnknownError";
  const errCode = typeof pgErr?.code === "string" ? pgErr.code : null;
  console.error("[BSL API Error]", { name: errName, code: errCode });
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}
