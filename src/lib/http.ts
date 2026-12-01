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
 * Incrementally reads a request body stream up to `maxBytes`, aborting immediately
 * if cumulative chunk length exceeds `maxBytes` even when `Content-Length` is omitted
 * or forged (chunked transfer encoding DoS defense).
 */
export async function readBoundedBytes(
  request: Request,
  maxBytes: number
): Promise<Uint8Array> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError("Request payload exceeds allowed size limit", 413);
    }
  }

  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new HttpError("Request payload exceeds allowed size limit", 413);
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError("Unable to read request body", 400);
  } finally {
    reader.releaseLock();
  }

  if (chunks.length === 0) {
    return new Uint8Array(0);
  }
  if (chunks.length === 1) {
    return chunks[0]!;
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Safely parses a JSON request body with strict streaming byte-size bounds,
 * Content-Type validation against HTML form CSRF encodings, and clean 400/413/415 responses.
 */
export async function readBoundedJson<T = unknown>(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES
): Promise<T> {
  const rawContentType = request.headers.get("content-type")?.trim().toLowerCase();
  if (rawContentType) {
    const mediaType = rawContentType.split(";")[0]?.trim() ?? "";
    const isJsonMediaType =
      mediaType === "application/json" || mediaType.endsWith("+json");

    if (
      mediaType === "application/x-www-form-urlencoded" ||
      mediaType === "multipart/form-data"
    ) {
      throw new HttpError("Expected application/json content type", 415);
    }

    const isBrowserContext = Boolean(
      request.headers.get("origin") ||
        request.headers.get("sec-fetch-site") ||
        request.headers.get("cookie")?.includes("bsl_session=")
    );
    if (!isJsonMediaType && isBrowserContext) {
      throw new HttpError("Expected application/json content type", 415);
    }
  }

  const rawBytes = await readBoundedBytes(request, maxBytes);
  if (rawBytes.byteLength === 0) {
    throw new HttpError("Request body is empty", 400);
  }

  const rawText = new TextDecoder("utf-8", { fatal: false }).decode(rawBytes);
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
    console.error("[MARRA DB Unavailable]", { code: pgErr.code });
    return NextResponse.json(
      { error: "Service temporarily unavailable. Please try again shortly." },
      { status: 503 }
    );
  }
  if (pgErr?.code === "23505") {
    return NextResponse.json(
      process.env.NODE_ENV === "production"
        ? { error: "Duplicate record conflict" }
        : {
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
  console.error("[MARRA API Error]", { name: errName, code: errCode });
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}
