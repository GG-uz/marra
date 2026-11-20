import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { assertBankScope, requireAuth } from "@/lib/auth/session";
import { getBankUploadDir, validateSafeImageBytes } from "@/lib/security/upload";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireAuth();
    const { id } = await context.params;
    assertBankScope(actor, id);

    const ip = getClientIp(request);
    const rl = checkRateLimit(`logo-upload:${actor.id}:${ip}`, 10, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many upload attempts. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new HttpError("Image file is required", 400);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateSafeImageBytes(bytes);
    if (!validated.ok) {
      throw new HttpError(validated.error, 400);
    }

    const uploadDir = getBankUploadDir();
    fs.mkdirSync(uploadDir, { recursive: true });

    const safeFileName = `${crypto.randomUUID()}.${validated.data.extension}`;
    const fullPath = path.join(uploadDir, safeFileName);
    fs.writeFileSync(fullPath, validated.data.bytes);

    // Served via hardened dynamic route handler so uploads work reliably in `next start`
    const publicUrl = `/api/uploads/banks/${safeFileName}`;
    await query(
      "UPDATE banks SET logo_url = $2, updated_at = NOW() WHERE id = $1",
      [id, publicUrl]
    );

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "BANK_LOGO_UPLOADED",
      entityType: "bank",
      entityId: id,
      after: { logoUrl: publicUrl, format: validated.data.format },
      ipAddress: ip,
    });

    return NextResponse.json({ logoUrl: publicUrl }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
