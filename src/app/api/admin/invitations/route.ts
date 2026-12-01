import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { generateSecureToken, hashToken } from "@/lib/auth/password";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import {
  getAppBaseUrl,
  isSmtpTransportEnabled,
  sendInvitationEmail,
} from "@/lib/mail/mailer";
import { createInvitationSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`admin-invite:${actor.id}`, 30, 60_000);
    if (!rl.allowed) {
      throw new HttpError("Too many invitation requests", 429);
    }

    const input = createInvitationSchema.parse(await readBoundedJson(request));

    if (input.roleCode === "ORG_MANAGER" && !input.bankId) {
      throw new HttpError("ORG_MANAGER invitation requires organizationId/bankId", 400);
    }

    const rawToken = generateSecureToken(24);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const created = await withTenantTransaction(actor, async (tx) => {
      const existingUser = await tx.query<{ id: string }>(
        "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
        [input.email]
      );
      if (existingUser.rows.length > 0) {
        throw new HttpError("A user account with this email already exists", 409);
      }

      const roleRes = await tx.query<{ id: string }>(
        "SELECT id FROM roles WHERE code = $1 LIMIT 1",
        [input.roleCode]
      );
      const roleId = roleRes.rows[0]?.id;
      if (!roleId) throw new HttpError("Role not found", 400);

      let bankName: string | null = null;
      if (input.bankId) {
        const bankRes = await tx.query<{
          id: string;
          name: string;
          status: string;
        }>("SELECT id, name, status FROM organizations WHERE id = $1 LIMIT 1", [
          input.bankId,
        ]);
        const bank = bankRes.rows[0];
        if (!bank) throw new HttpError("Target organization not found", 404);
        if (input.roleCode === "ORG_MANAGER" && bank.status !== "VERIFIED") {
          throw new HttpError(
            "Cannot issue ORG_MANAGER invitation for an unverified or suspended organization",
            409
          );
        }
        bankName = bank.name;
      }

      // Expire any prior unaccepted invitations for the same email before issuing a fresh link
      await tx.query(
        `UPDATE invitations
         SET expires_at = NOW()
         WHERE LOWER(email) = LOWER($1)
           AND accepted_at IS NULL
           AND expires_at > NOW()`,
        [input.email]
      );

      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO invitations (email, full_name, role_id, organization_id, token_hash, invited_by, expires_at)
         VALUES (LOWER($1), $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          input.email,
          input.fullName,
          roleId,
          input.bankId ?? null,
          tokenHash,
          actor.id,
          expiresAt.toISOString(),
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "INVITATION_CREATED",
          entityType: "invitation",
          entityId: inserted.rows[0]!.id,
          after: {
            email: input.email.toLowerCase(),
            roleCode: input.roleCode,
            bankId: input.bankId ?? null,
            expiresAt: expiresAt.toISOString(),
          },
          ipAddress: ip,
        },
        tx
      );

      return { id: inserted.rows[0]!.id, bankName };
    });

    const inviteUrl = `${getAppBaseUrl(request)}/invite/${rawToken}`;
    let delivery;
    try {
      delivery = await sendInvitationEmail({
        to: input.email.toLowerCase(),
        fullName: input.fullName,
        roleCode: input.roleCode,
        bankName: created.bankName,
        inviteUrl,
        expiresAt,
      });
    } catch (mailErr) {
      const errCode = (mailErr as { code?: string })?.code ?? "SMTP_ERROR";
      console.error("[MARRA Invitation Mail Error]", { code: errCode });
      // Expire the undelivered invitation immediately so it cannot linger as Active
      await withTenantTransaction(actor, (tx) =>
        tx.query(
          "UPDATE invitations SET expires_at = NOW() WHERE id = $1 AND accepted_at IS NULL",
          [created.id]
        )
      ).catch(() => {});
      throw new HttpError(
        "Email delivery failed; invitation was not issued. Verify SMTP configuration and retry.",
        503
      );
    }

    const allowDevInvitePath =
      !isSmtpTransportEnabled() &&
      (process.env.NODE_ENV !== "production" ||
        process.env.BSL_DEMO_MODE === "true");

    return NextResponse.json(
      {
        id: created.id,
        expiresAt: expiresAt.toISOString(),
        deliveryTransport: delivery.transport,
        // Expose one-time invite path ONLY in non-production / explicit demo mode when using local sink
        ...(allowDevInvitePath ? { invitePath: `/invite/${rawToken}` } : {}),
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
