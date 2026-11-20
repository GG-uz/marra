import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { bankApplicationSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";
import { slugify } from "@/lib/format";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`bank-app:${ip}`, 10, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many submissions. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const input = bankApplicationSchema.parse(await request.json());

    const existingUser = await query<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [input.applicantEmail]
    );
    if (existingUser.rows.length > 0) {
      throw new HttpError(
        "An account with this email already exists. Please sign in instead.",
        409
      );
    }

    const bankSlug = slugify(input.bankName) || `bank-${Date.now().toString(36)}`;
    const passwordHash = hashPassword(input.password);

    const inserted = await query<{ id: string; status: string }>(
      `INSERT INTO bank_applications (
         bank_name, short_name, bank_slug, license_number, city, website_url, description,
         applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, LOWER($9), $10, $11, $12, 'PENDING')
       RETURNING id, status`,
      [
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

    const app = inserted.rows[0]!;
    await writeAuditLog({
      actorUserId: null,
      actorRole: "GUEST",
      action: "BANK_APPLICATION_SUBMITTED",
      entityType: "bank_application",
      entityId: app.id,
      after: {
        bankName: input.bankName,
        city: input.city,
        applicantEmail: input.applicantEmail.toLowerCase(),
      },
      ipAddress: ip,
    });

    return NextResponse.json(
      { id: app.id, status: app.status },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
