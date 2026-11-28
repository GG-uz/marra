import path from "node:path";

const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB
const MAX_IMAGE_DIMENSION = 4096;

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

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) >>> 0) +
    ((bytes[offset + 1]! << 16) >>> 0) +
    ((bytes[offset + 2]! << 8) >>> 0) +
    (bytes[offset + 3]! >>> 0)
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! >>> 0) +
    ((bytes[offset + 1]! << 8) >>> 0) +
    ((bytes[offset + 2]! << 16) >>> 0) +
    ((bytes[offset + 3]! << 24) >>> 0)
  );
}

function containsEmbeddedHtmlPolyglot(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.byteLength, 16 * 1024);
  const ascii = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    sampleLen
  ).toString("latin1").toLowerCase();
  return (
    ascii.includes("<script") ||
    ascii.includes("<svg") ||
    ascii.includes("<!doctype html") ||
    ascii.includes("<html")
  );
}

function isStructurallyValidPng(bytes: Uint8Array): boolean {
  // Minimum PNG: 8-byte signature + 25-byte IHDR + 12-byte IEND = 45 bytes
  if (bytes.length < 45) return false;
  // Chunk 1 must be IHDR (length 13 at offset 8..11, "IHDR" at offset 12..15)
  const ihdrLen = readUint32BE(bytes, 8);
  if (
    ihdrLen !== 13 ||
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return false;
  }
  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    return false;
  }

  // Must terminate with canonical 12-byte IEND chunk (00 00 00 00 49 45 4E 44 AE 42 60 82)
  const end = bytes.length;
  return (
    bytes[end - 8] === 0x49 &&
    bytes[end - 7] === 0x45 &&
    bytes[end - 6] === 0x4e &&
    bytes[end - 5] === 0x44 &&
    bytes[end - 4] === 0xae &&
    bytes[end - 3] === 0x42 &&
    bytes[end - 2] === 0x60 &&
    bytes[end - 1] === 0x82
  );
}

function isStructurallyValidJpeg(bytes: Uint8Array): boolean {
  // Require SOI (FF D8 FF) and trailing EOI (FF D9) with at least minimal segment data
  if (bytes.length < 20) return false;
  const end = bytes.length;
  return bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9;
}

function isStructurallyValidWebp(bytes: Uint8Array): boolean {
  // RIFF (0..3) + fileSizeLE (4..7) + WEBP (8..11) + VP8/VP8L/VP8X (12..15)
  if (bytes.length < 20) return false;
  const riffSize = readUint32LE(bytes, 4);
  if (riffSize + 8 > bytes.length) {
    return false;
  }
  const isVp8Chunk =
    bytes[12] === 0x56 &&
    bytes[13] === 0x50 &&
    bytes[14] === 0x38 &&
    (bytes[15] === 0x20 || bytes[15] === 0x4c || bytes[15] === 0x58);
  return isVp8Chunk;
}

/**
 * Validates organization logo uploads via magic bytes, structural container checks
 * (IHDR/IEND/EOI/VP8 + dimension bounds), and HTML/SVG polyglot rejection.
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
  if (containsEmbeddedHtmlPolyglot(bytes)) {
    return {
      ok: false,
      error: "Rejected image containing embedded HTML or script markup",
    };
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
    if (!isStructurallyValidPng(bytes)) {
      return {
        ok: false,
        error: "Malformed or truncated PNG image file",
      };
    }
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
    if (!isStructurallyValidJpeg(bytes)) {
      return {
        ok: false,
        error: "Malformed or truncated JPEG image file",
      };
    }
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
    if (!isStructurallyValidWebp(bytes)) {
      return {
        ok: false,
        error: "Malformed or truncated WebP image file",
      };
    }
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
