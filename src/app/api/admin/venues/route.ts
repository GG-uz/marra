import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createVenueSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN", "ORGANIZER"]);
    const input = createVenueSchema.parse(await request.json());

    const inserted = await query<{ id: string; name: string; city: string }>(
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

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "VENUE_CREATED",
      entityType: "venue",
      entityId: inserted.rows[0]!.id,
      after: inserted.rows[0],
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ venue: inserted.rows[0] }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
