import path from "node:path";

const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

export function getBankUploadDir(): string {
  return (
    process.env.BSL_UPLOAD_DIR ||
    path.join(process.cwd(), ".data", "uploads", "banks")
  );
}

export type AllowedImageFormat = "png" | "jpeg" | "webp";

export interface ValidatedImageUpload {
  format: AllowedImageFormat;
  mimeType: string;
  extension: string;
  bytes: Uint8Array;
}

/**
 * Validates bank logo uploads strictly via magic bytes (PNG, JPEG, WebP only).
 * SVG is explicitly rejected to eliminate stored XSS risks.
 */
export function validateSafeImageBytes(
  bytes: Uint8Array
): { ok: true; data: ValidatedImageUpload } | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "File is empty" };
  }
  if (bytes.byteLength > MAX_LOGO_BYTES) {
    return { ok: false, error: "File exceeds 1 MB limit" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return {
      ok: true,
      data: { format: "png", mimeType: "image/png", extension: "png", bytes },
    };
  }

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return {
      ok: true,
      data: { format: "jpeg", mimeType: "image/jpeg", extension: "jpg", bytes },
    };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return {
      ok: true,
      data: { format: "webp", mimeType: "image/webp", extension: "webp", bytes },
    };
  }

  return {
    ok: false,
    error: "Unsupported image format. Only PNG, JPEG, and WebP files are permitted.",
  };
}
