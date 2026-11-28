import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createSeasonSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  readBoundedJson,
} from "@/lib/http";
import { slugify } from "@/lib/format";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const input = createSeasonSchema.parse(await readBoundedJson(request));

    const season = await withTenantTransaction(actor, async (tx) => {
      if (input.isActive) {
        await tx.query("UPDATE seasons SET is_active = FALSE WHERE is_active = TRUE");
      }
      const slug = slugify(input.name) || `season-${input.year}`;
      const inserted = await tx.query<{ id: string; slug: string; name: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, slug, name`,
        [
          input.name,
          slug,
          input.year,
          input.startsAt,
          input.endsAt,
          input.isActive,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "SEASON_CREATED",
          entityType: "season",
          entityId: inserted.rows[0]!.id,
          after: inserted.rows[0],
          ipAddress: getClientIp(request),
        },
        tx
      );
      return inserted.rows[0]!;
    });

    return NextResponse.json({ season }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
