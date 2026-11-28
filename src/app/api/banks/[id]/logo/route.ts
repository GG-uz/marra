import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireAuth } from "@/lib/auth/session";
import { validateSafeImageBytes } from "@/lib/security/upload";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import {
  extractManagedLogoFilename,
  getLogoStorage,
} from "@/lib/storage/logo-storage";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedBytes,
} from "@/lib/http";

const MAX_MULTIPART_LOGO_ENVELOPE_BYTES = 1536 * 1024; // 1.5 MB stream cap (1 MB image + multipart headers)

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
    const rl = await checkRateLimitAsync(
      `logo-upload:${actor.id}`,
      10,
      10 * 60_000
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many upload attempts. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("multipart/form-data")) {
      throw new HttpError("Expected multipart/form-data upload", 415);
    }

    // Stream-bound raw multipart payload BEFORE buffering formData() to prevent chunked OOM DoS
    const boundedRawBody = await readBoundedBytes(
      request,
      MAX_MULTIPART_LOGO_ENVELOPE_BYTES
    );
    if (boundedRawBody.byteLength === 0) {
      throw new HttpError("Image file is required", 400);
    }

    const boundedRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: Buffer.from(boundedRawBody),
    });

    let formData: FormData;
    try {
      formData = await boundedRequest.formData();
    } catch {
      throw new HttpError("Invalid multipart form payload", 400);
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new HttpError("Image file is required", 400);
    }
    if (file.size > 1024 * 1024) {
      throw new HttpError("File exceeds 1 MB limit", 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateSafeImageBytes(bytes);
    if (!validated.ok) {
      throw new HttpError(validated.error, 400);
    }

    const storage = getLogoStorage();
    const safeFileName = `${crypto.randomUUID()}.${validated.data.extension}`;
    const stored = await storage.put(
      safeFileName,
      validated.data.bytes,
      validated.data.mimeType
    );

    let previousLogoUrl: string | null = null;
    try {
      previousLogoUrl = await withTenantTransaction(actor, async (tx) => {
        const beforeRes = await tx.query<{ logo_url: string | null }>(
          "SELECT logo_url FROM organizations WHERE id = $1 FOR UPDATE",
          [id]
        );
        if (beforeRes.rows.length === 0) {
          throw new HttpError("Organization not found", 404);
        }

        const updated = await tx.query(
          "UPDATE organizations SET logo_url = $2, updated_at = NOW() WHERE id = $1",
          [id, stored.publicUrl]
        );
        if (updated.rowCount === 0) {
          throw new HttpError("Access denied for this organization record", 403);
        }

        await writeAuditLog(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "BANK_LOGO_UPLOADED",
            entityType: "bank",
            entityId: id,
            after: {
              logoUrl: stored.publicUrl,
              format: validated.data.format,
              storageDriver: storage.driver,
            },
            ipAddress: ip,
          },
          tx
        );

        return beforeRes.rows[0]?.logo_url ?? null;
      });
    } catch (dbErr) {
      // Roll back newly stored file if DB transaction failed
      await storage.delete(safeFileName).catch(() => {});
      throw dbErr;
    }

    // Best-effort cleanup of replaced managed logo file (local, Vercel Blob, or S3)
    const previousFile = extractManagedLogoFilename(previousLogoUrl);
    if (previousFile && previousFile !== safeFileName) {
      await storage.delete(previousFile).catch(() => {});
    }

    return NextResponse.json({ logoUrl: stored.publicUrl }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
