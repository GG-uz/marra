import crypto from "node:crypto";
import { validateSafeImageBytes } from "@/lib/security/upload";
import { getLogoStorage } from "@/lib/storage/logo-storage";
import { HttpError, readBoundedBytes } from "@/lib/http";

const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB per image (same limit as organization logos)
const MAX_MULTIPART_ENVELOPE_BYTES = 1536 * 1024; // image + multipart headers

export interface ParsedImageForm {
  fields: FormData;
  image: { bytes: Uint8Array; mimeType: string; extension: string; format: string } | null;
}

/**
 * Reads a size-bounded multipart/form-data request and validates the optional
 * `file` image by its magic bytes (never by the client-supplied type).
 */
export async function readImageMultipart(
  request: Request,
  options: { requireImage: boolean }
): Promise<ParsedImageForm> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("multipart/form-data")) {
    throw new HttpError("Expected multipart/form-data upload", 415);
  }

  const raw = await readBoundedBytes(request, MAX_MULTIPART_ENVELOPE_BYTES);
  if (raw.byteLength === 0) {
    throw new HttpError("Request body is empty", 400);
  }

  let fields: FormData;
  try {
    fields = await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: Buffer.from(raw),
    }).formData();
  } catch {
    throw new HttpError("Invalid multipart form payload", 400);
  }

  const file = fields.get("file");
  if (!(file instanceof File) || file.size === 0) {
    if (options.requireImage) throw new HttpError("Image file is required", 400);
    return { fields, image: null };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new HttpError("File exceeds 1 MB limit", 413);
  }

  const validated = validateSafeImageBytes(new Uint8Array(await file.arrayBuffer()));
  if (!validated.ok) {
    throw new HttpError(validated.error, 400);
  }
  return { fields, image: validated.data };
}

/** Stores a validated image under a random name in the configured storage driver. */
export async function storeValidatedImage(image: NonNullable<ParsedImageForm["image"]>) {
  const storage = getLogoStorage();
  const fileName = `${crypto.randomUUID()}.${image.extension}`;
  const stored = await storage.put(fileName, image.bytes, image.mimeType);
  return { storage, fileName, publicUrl: stored.publicUrl };
}
