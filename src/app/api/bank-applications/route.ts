import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { hashPasswordAsync } from "@/lib/auth/password";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { assertTurnstile } from "@/lib/security/turnstile";
import { writeAuditLog } from "@/lib/security/audit";
import { bankApplicationSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import { slugify } from "@/lib/format";
import { notifyApplicationSubmitted } from "@/lib/notifications/events";
import { getAppBaseUrl } from "@/lib/mail/mailer";
import {
  applicationConfirmUrl,
  createApplicationEmailToken,
} from "@/lib/auth/application-email";

const UNIFORM_EMAIL_CONFLICT_MESSAGE =
  "An organization application or account with this email already exists.";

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

    const body = await readBoundedJson(request);
    await assertTurnstile(body, ip, "register");
    const input = bankApplicationSchema.parse(body);
    const normalizedEmail = input.applicantEmail.toLowerCase();
    const corporateKind =
      input.organizationType === "CORPORATE" ? (input.corporateKind ?? "COMPANY") : null;

    // Pre-check email availability BEFORE running scrypt KDF to prevent CPU exhaustion on duplicates,
    // returning a uniform 409 message across both existing users and pending applications (anti-enumeration).
    const emailUnavailable = await withTenantTransaction(null, async (tx) => {
      const checkRes = await tx.query<{ unavailable: boolean }>(
        "SELECT public.bsl_email_unavailable_for_application($1) AS unavailable",
        [normalizedEmail]
      );
      return Boolean(checkRes.rows[0]?.unavailable);
    });

    if (emailUnavailable) {
      throw new HttpError(UNIFORM_EMAIL_CONFLICT_MESSAGE, 409);
    }

    const bankSlug = slugify(input.bankName) || `bank-${Date.now().toString(36)}`;
    const passwordHash = await hashPasswordAsync(input.password);
    const applicationId = crypto.randomUUID();
    // Proof of email ownership: approval is refused until this link is opened.
    const emailToken = createApplicationEmailToken();
    const confirmUrl = applicationConfirmUrl(getAppBaseUrl(request), emailToken.token);

    await withTenantTransaction(null, async (tx) => {
      const recheckRes = await tx.query<{ unavailable: boolean }>(
        "SELECT public.bsl_email_unavailable_for_application($1) AS unavailable",
        [normalizedEmail]
      );
      if (recheckRes.rows[0]?.unavailable) {
        throw new HttpError(UNIFORM_EMAIL_CONFLICT_MESSAGE, 409);
      }

      // Note: Do NOT use RETURNING here — under RLS (`bsl_app_runtime`), GUEST can INSERT PENDING
      // rows into organization_applications, while SELECT is strictly SUPER_ADMIN-only.
      await tx.query(
        `INSERT INTO organization_applications (
           id, organization_type, bank_name, short_name, bank_slug, license_number, city, website_url, description,
           applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status, corporate_kind,
           email_confirm_token_hash, email_confirm_expires_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, LOWER($11), $12, $13, $14, 'PENDING', $15, $16, $17)`,
        [
          applicationId,
          input.organizationType,
          input.bankName,
          input.shortName,
          bankSlug,
          input.licenseNumber || null,
          input.city,
          input.websiteUrl || null,
          input.description || "",
          input.applicantName,
          normalizedEmail,
          input.applicantPhone,
          input.applicantTitle,
          passwordHash,
          corporateKind,
          emailToken.tokenHash,
          emailToken.expiresAt.toISOString(),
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
            organizationType: input.organizationType,
            corporateKind,
            bankName: input.bankName,
            city: input.city,
            applicantEmail: normalizedEmail,
            acceptedLegal: true,
          },
          ipAddress: ip,
        },
        tx
      );
    });

    // Non-blocking: confirmation email + SMS to the applicant and an optional
    // admin alert. Gateway failures must never affect this HTTP 201 response.
    notifyApplicationSubmitted({
      applicationId,
      organizationName: input.bankName,
      organizationType: input.organizationType,
      applicantName: input.applicantName,
      applicantEmail: normalizedEmail,
      applicantPhone: input.applicantPhone,
      city: input.city,
      confirmUrl,
      confirmExpiresAt: emailToken.expiresAt,
    });

    return NextResponse.json(
      {
        id: applicationId,
        status: "PENDING",
        organizationType: input.organizationType,
      },
      { status: 201 }
    );
  } catch (error) {
    const pgErr = error as { code?: string; constraint?: string };
    if (
      pgErr?.code === "23505" &&
      pgErr?.constraint === "bank_applications_pending_email_unique_idx"
    ) {
      return handleApiError(new HttpError(UNIFORM_EMAIL_CONFLICT_MESSAGE, 409));
    }
    return handleApiError(error);
  }
}
