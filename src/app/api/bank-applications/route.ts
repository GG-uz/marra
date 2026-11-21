import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { bankApplicationSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import { slugify } from "@/lib/format";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`bank-app:${ip}`, 10, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many submissions. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const input = bankApplicationSchema.parse(await readBoundedJson(request));

    const bankSlug = slugify(input.bankName) || `bank-${Date.now().toString(36)}`;
    const passwordHash = hashPassword(input.password);
    const applicationId = crypto.randomUUID();

    await withTenantTransaction(null, async (tx) => {
      const existingUser = await tx.query<{ id: string }>(
        "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
        [input.applicantEmail]
      );
      if (existingUser.rows.length > 0) {
        throw new HttpError(
          "An account with this email already exists. Please sign in instead.",
          409
        );
      }

      // Note: Do NOT use RETURNING here — under RLS (`bsl_app_runtime`), GUEST can INSERT PENDING
      // rows into bank_applications, while SELECT is strictly SUPER_ADMIN-only.
      await tx.query(
        `INSERT INTO bank_applications (
           id, bank_name, short_name, bank_slug, license_number, city, website_url, description,
           applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, LOWER($10), $11, $12, $13, 'PENDING')`,
        [
          applicationId,
          input.bankName,
          input.shortName,
          bankSlug,
          input.licenseNumber || null,
          input.city,
          input.websiteUrl || null,
          input.description || "",
          input.applicantName,
          input.applicantEmail,
          input.applicantPhone,
          input.applicantTitle,
          passwordHash,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: null,
          actorRole: "GUEST",
          action: "BANK_APPLICATION_SUBMITTED",
          entityType: "bank_application",
          entityId: applicationId,
          after: {
            bankName: input.bankName,
            city: input.city,
            applicantEmail: input.applicantEmail.toLowerCase(),
          },
          ipAddress: ip,
        },
        tx
      );
    });

    return NextResponse.json(
      { id: applicationId, status: "PENDING" },
      { status: 201 }
    );
  } catch (error) {
    const pgErr = error as { code?: string; constraint?: string };
    if (
      pgErr?.code === "23505" &&
      pgErr?.constraint === "bank_applications_pending_email_unique_idx"
    ) {
      return handleApiError(
        new HttpError(
          "A pending bank verification application with this email already exists.",
          409
        )
      );
    }
    return handleApiError(error);
  }
}
