import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthorizationError } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";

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
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  // Handle PostgreSQL unique / FK / check constraint errors cleanly
  const pgErr = error as { code?: string; constraint?: string; detail?: string };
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

  console.error("[BSL API Error]", error);
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}
