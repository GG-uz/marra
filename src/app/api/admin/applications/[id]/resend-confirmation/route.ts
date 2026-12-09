import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { withTenantTransaction } from "@/lib/db/client";
import {
  applicationConfirmUrl,
  createApplicationEmailToken,
} from "@/lib/auth/application-email";
import { getAppBaseUrl, sendApplicationSubmittedEmail } from "@/lib/mail/mailer";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

/**
 * Super-admin re-sends the "confirm your email" link of a pending application
 * (lost email, expired link, or applications filed before confirmation existed).
 * A new token replaces the old one, so earlier links stop working.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id } = await context.params;
    const emailToken = createApplicationEmailToken();

    const app = await withTenantTransaction(actor, async (tx) => {
      const res = await tx.query<{
        id: string;
        status: string;
        email_confirmed_at: string | null;
        bank_name: string;
        organization_type: string;
        applicant_name: string;
        applicant_email: string;
        city: string;
      }>(
        `SELECT id, status, email_confirmed_at, bank_name, organization_type,
                applicant_name, applicant_email, city
         FROM organization_applications WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const row = res.rows[0];
      if (!row) throw new HttpError("Organization application not found", 404);
      if (row.status !== "PENDING") {
        throw new HttpError("Application has already been reviewed", 409);
      }
      if (row.email_confirmed_at) {
        throw new HttpError("Application email is already confirmed", 409);
      }
      await tx.query(
        `UPDATE organization_applications
         SET email_confirm_token_hash = $2, email_confirm_expires_at = $3, updated_at = NOW()
         WHERE id = $1`,
        [row.id, emailToken.tokenHash, emailToken.expiresAt.toISOString()]
      );
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "APPLICATION_EMAIL_CONFIRMATION_RESENT",
          entityType: "bank_application",
          entityId: row.id,
          ipAddress: getClientIp(request),
        },
        tx
      );
      return row;
    });

    // Sent inline: the admin should know right away if the mail did not go out.
    await sendApplicationSubmittedEmail({
      to: app.applicant_email,
      applicantName: app.applicant_name,
      organizationName: app.bank_name,
      organizationType: app.organization_type,
      applicationId: app.id,
      city: app.city,
      confirmUrl: applicationConfirmUrl(getAppBaseUrl(request), emailToken.token),
      confirmExpiresAt: emailToken.expiresAt,
      resend: true,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
