import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenantTransaction } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, HttpError, readBoundedJson } from "@/lib/http";
import { slugify } from "@/lib/format";
import { safeOptionalHttpUrlSchema } from "@/lib/validation/schemas";

const adminCreateBankSchema = z.object({
  name: z.string().trim().min(2).max(140),
  shortName: z.string().trim().min(2).max(40),
  nameUz: z.string().trim().max(140).optional().or(z.literal("")),
  shortNameUz: z.string().trim().max(40).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(80).default("Tashkent"),
  licenseNumber: z.string().trim().max(60).optional().or(z.literal("")),
  websiteUrl: safeOptionalHttpUrlSchema,
  descriptionRu: z.string().trim().max(1500).optional().default(""),
  descriptionUz: z.string().trim().max(1500).optional().default(""),
  representative: z
    .object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().min(7).max(32).optional().or(z.literal("")),
      password: z.string().min(8).max(128),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const input = adminCreateBankSchema.parse(await readBoundedJson(request));

    const created = await withTenantTransaction(actor, async (tx) => {
      let slug = slugify(input.name) || `bank-${Date.now().toString(36)}`;
      const exists = await tx.query<{ id: string }>(
        "SELECT id FROM organizations WHERE slug = $1 LIMIT 1",
        [slug]
      );
      if (exists.rows.length > 0) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }

      const bankRes = await tx.query<{ id: string; slug: string; name: string }>(
        `INSERT INTO organizations (
           name, short_name, slug, license_number, city, website_url,
           description_ru, description_uz, status, verified_at, verified_by,
           name_uz, short_name_uz
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'VERIFIED', NOW(), $9, $10, $11)
         RETURNING id, slug, name`,
        [
          input.name,
          input.shortName,
          slug,
          input.licenseNumber || null,
          input.city,
          input.websiteUrl || null,
          input.descriptionRu,
          input.descriptionUz || input.descriptionRu,
          actor.id,
          input.nameUz || null,
          input.shortNameUz || null,
        ]
      );
      const bank = bankRes.rows[0]!;

      let representativeUserId: string | null = null;
      if (input.representative) {
        const dup = await tx.query<{ id: string }>(
          "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
          [input.representative.email]
        );
        if (dup.rows.length > 0) {
          throw new HttpError("Representative email is already registered", 409);
        }
        const roleRes = await tx.query<{ id: string }>(
          "SELECT id FROM roles WHERE code = 'ORG_MANAGER' LIMIT 1"
        );
        const roleId = roleRes.rows[0]?.id;
        if (!roleId) throw new Error("ORG_MANAGER role missing");

        const userRes = await tx.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, phone, role_id, organization_id, is_active, email_verified_at)
           VALUES (LOWER($1), $2, $3, $4, $5, $6, TRUE, NOW())
           RETURNING id`,
          [
            input.representative.email,
            hashPassword(input.representative.password),
            input.representative.fullName,
            input.representative.phone || null,
            roleId,
            bank.id,
          ]
        );
        representativeUserId = userRes.rows[0]!.id;
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "BANK_CREATED_AND_VERIFIED",
          entityType: "bank",
          entityId: bank.id,
          after: {
            name: bank.name,
            slug: bank.slug,
            status: "VERIFIED",
            representativeUserId,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return { bank, representativeUserId };
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
