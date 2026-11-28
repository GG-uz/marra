import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createVenueSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  readBoundedJson,
} from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN", "ORGANIZER"]);
    const input = createVenueSchema.parse(await readBoundedJson(request));

    const venue = await withTenantTransaction(actor, async (tx) => {
      const inserted = await tx.query<{ id: string; name: string; city: string }>(
        `INSERT INTO venues (name, city, address, surface_type, capacity)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, city`,
        [
          input.name,
          input.city,
          input.address,
          input.surfaceType,
          input.capacity ?? null,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "VENUE_CREATED",
          entityType: "venue",
          entityId: inserted.rows[0]!.id,
          after: inserted.rows[0],
          ipAddress: getClientIp(request),
        },
        tx
      );
      return inserted.rows[0]!;
    });

    return NextResponse.json({ venue }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
