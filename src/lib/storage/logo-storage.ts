import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { del as blobDel, get as blobGet, put as blobPut } from "@vercel/blob";
import { getBankUploadDir } from "@/lib/security/upload";

export const SAFE_LOGO_FILENAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

export function isSafeLogoFilename(filename: string): boolean {
  return SAFE_LOGO_FILENAME.test(filename);
}

export function getLogoMimeType(filename: string): string | null {
  if (!isSafeLogoFilename(filename)) return null;
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? null;
}

export function extractManagedLogoFilename(
  logoUrl: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (!logoUrl) return null;
  const prefix = "/api/uploads/banks/";
  if (logoUrl.startsWith(prefix)) {
    const candidate = logoUrl.slice(prefix.length);
    return isSafeLogoFilename(candidate) ? candidate : null;
  }

  const s3PublicBase = env.BSL_S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (s3PublicBase && logoUrl.startsWith(`${s3PublicBase}/`)) {
    const s3Prefix = (env.BSL_S3_KEY_PREFIX?.trim() || "banks").replace(
      /^\/+|\/+$/g,
      ""
    );
    const expectedBase = s3Prefix
      ? `${s3PublicBase}/${s3Prefix}/`
      : `${s3PublicBase}/`;
    if (logoUrl.startsWith(expectedBase)) {
      const candidate = logoUrl.slice(expectedBase.length);
      return isSafeLogoFilename(candidate) ? candidate : null;
    }
  }

  return null;
}

export interface StoredLogoObject {
  bytes: Uint8Array;
  contentType: string;
}

export interface LogoStorageAdapter {
  readonly driver: "local" | "s3" | "vercel-blob";
  put(
    filename: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<{ filename: string; publicUrl: string }>;
  get(filename: string): Promise<StoredLogoObject | null>;
  delete(filename: string): Promise<void>;
}

/**
 * Persistent local filesystem logo storage (VPS persistent volume, e.g. `/var/lib/bsl/uploads/banks`).
 * Enforces strict UUID filename validation, directory containment checks, and atomic temp-file writes.
 */
export class LocalPersistentLogoStorage implements LogoStorageAdapter {
  readonly driver = "local" as const;
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = path.resolve(baseDir || getBankUploadDir());
  }

  private resolveSafePath(filename: string): string {
    if (!isSafeLogoFilename(filename)) {
      throw new Error("Invalid logo filename");
    }
    const resolved = path.resolve(this.baseDir, filename);
    const expectedPrefix = this.baseDir.endsWith(path.sep)
      ? this.baseDir
      : `${this.baseDir}${path.sep}`;
    if (!resolved.startsWith(expectedPrefix)) {
      throw new Error("Path traversal rejected");
    }
    return resolved;
  }

  async put(
    filename: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<{ filename: string; publicUrl: string }> {
    const expectedMime = getLogoMimeType(filename);
    if (!expectedMime || expectedMime !== contentType) {
      throw new Error("Logo filename extension does not match validated content type");
    }
    const targetPath = this.resolveSafePath(filename);
    fs.mkdirSync(this.baseDir, { recursive: true });

    // Atomic write via temp file + rename so partial uploads are never served
    const tmpPath = `${targetPath}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    try {
      fs.writeFileSync(tmpPath, bytes, { mode: 0o640 });
      fs.renameSync(tmpPath, targetPath);
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
      }
      throw err;
    }

    return {
      filename,
      publicUrl: `/api/uploads/banks/${filename}`,
    };
  }

  async get(filename: string): Promise<StoredLogoObject | null> {
    if (!isSafeLogoFilename(filename)) return null;
    const contentType = getLogoMimeType(filename);
    if (!contentType) return null;

    const fullPath = this.resolveSafePath(filename);
    if (!fs.existsSync(fullPath)) return null;

    const buffer = fs.readFileSync(fullPath);
    return {
      bytes: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength),
      contentType,
    };
  }

  async delete(filename: string): Promise<void> {
    if (!isSafeLogoFilename(filename)) return;
    const fullPath = this.resolveSafePath(filename);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }
}

export interface S3LogoStorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix?: string;
  publicBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * S3-compatible object storage adapter (MinIO, local UZ S3, Cloudflare R2, AWS S3)
 * using zero-dependency AWS Signature Version 4 (`AWS4-HMAC-SHA256`).
 */
export class S3CompatibleLogoStorage implements LogoStorageAdapter {
  readonly driver = "s3" as const;
  private readonly cfg: Required<
    Pick<
      S3LogoStorageConfig,
      "endpoint" | "bucket" | "region" | "accessKeyId" | "secretAccessKey"
    >
  > & {
    keyPrefix: string;
    publicBaseUrl?: string;
    fetchImpl: typeof fetch;
  };

  constructor(config: S3LogoStorageConfig) {
    if (
      !config.endpoint ||
      !config.bucket ||
      !config.accessKeyId ||
      !config.secretAccessKey
    ) {
      throw new Error(
        "S3 logo storage requires BSL_S3_ENDPOINT, BSL_S3_BUCKET, BSL_S3_ACCESS_KEY_ID, and BSL_S3_SECRET_ACCESS_KEY"
      );
    }
    this.cfg = {
      endpoint: config.endpoint.replace(/\/+$/, ""),
      bucket: config.bucket,
      region: config.region || "us-east-1",
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      keyPrefix: (config.keyPrefix ?? "banks").replace(/^\/+|\/+$/g, ""),
      publicBaseUrl: config.publicBaseUrl?.replace(/\/+$/, ""),
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private buildObjectUrl(filename: string): { url: URL; objectKey: string } {
    if (!isSafeLogoFilename(filename)) {
      throw new Error("Invalid logo filename");
    }
    const objectKey = this.cfg.keyPrefix
      ? `${this.cfg.keyPrefix}/${filename}`
      : filename;
    const url = new URL(`${this.cfg.endpoint}/${this.cfg.bucket}/${objectKey}`);
    return { url, objectKey };
  }

  private signRequest(
    method: "GET" | "PUT" | "DELETE",
    url: URL,
    payloadHash: string,
    extraHeaders: Record<string, string> = {}
  ): Record<string, string> {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);

    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...extraHeaders,
    };

    const sortedKeys = Object.keys(headers)
      .map((k) => k.toLowerCase())
      .sort();
    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      normalizedHeaders[k.toLowerCase()] = v.trim();
    }

    const canonicalHeaders = sortedKeys
      .map((k) => `${k}:${normalizedHeaders[k]}\n`)
      .join("");
    const signedHeaders = sortedKeys.join(";");
    const canonicalRequest = [
      method,
      url.pathname,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const credentialScope = `${dateStamp}/${this.cfg.region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.cfg.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.cfg.region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = crypto
      .createHmac("sha256", kSigning)
      .update(stringToSign, "utf8")
      .digest("hex");

    return {
      ...normalizedHeaders,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  async put(
    filename: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<{ filename: string; publicUrl: string }> {
    const expectedMime = getLogoMimeType(filename);
    if (!expectedMime || expectedMime !== contentType) {
      throw new Error("Logo filename extension does not match validated content type");
    }
    const { url, objectKey } = this.buildObjectUrl(filename);
    const payloadHash = sha256Hex(bytes);
    const headers = this.signRequest("PUT", url, payloadHash, {
      "content-type": contentType,
      "content-disposition": "inline",
      "cache-control": "public, max-age=3600",
    });
    const res = await this.cfg.fetchImpl(url.toString(), {
      method: "PUT",
      headers,
      body: Buffer.from(bytes),
    });
    if (!res.ok) {
      throw new Error(`S3 logo upload failed with status ${res.status}`);
    }
    return {
      filename,
      publicUrl: this.cfg.publicBaseUrl
        ? `${this.cfg.publicBaseUrl}/${objectKey}`
        : `/api/uploads/banks/${filename}`,
    };
  }

  async get(filename: string): Promise<StoredLogoObject | null> {
    if (!isSafeLogoFilename(filename)) return null;
    const expectedMime = getLogoMimeType(filename);
    if (!expectedMime) return null;

    const { url } = this.buildObjectUrl(filename);
    const headers = this.signRequest("GET", url, sha256Hex(""));
    const res = await this.cfg.fetchImpl(url.toString(), {
      method: "GET",
      headers,
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`S3 logo retrieval failed with status ${res.status}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return {
      bytes: new Uint8Array(arrayBuffer),
      contentType: expectedMime,
    };
  }

  async delete(filename: string): Promise<void> {
    if (!isSafeLogoFilename(filename)) return;
    const { url } = this.buildObjectUrl(filename);
    const headers = this.signRequest("DELETE", url, sha256Hex(""));
    const res = await this.cfg.fetchImpl(url.toString(), {
      method: "DELETE",
      headers,
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`S3 logo delete failed with status ${res.status}`);
    }
  }
}

/**
 * Vercel Blob object storage adapter (private store, streamed via `/api/uploads/banks/[filename]`).
 * Supports both OIDC (`BLOB_STORE_ID`) and token (`BLOB_READ_WRITE_TOKEN`) credentials.
 */
export class VercelBlobLogoStorage implements LogoStorageAdapter {
  readonly driver = "vercel-blob" as const;
  private readonly keyPrefix: string;

  constructor(keyPrefix = "banks") {
    this.keyPrefix = keyPrefix.replace(/^\/+|\/+$/g, "");
  }

  private buildPathname(filename: string): string {
    if (!isSafeLogoFilename(filename)) {
      throw new Error("Invalid logo filename");
    }
    return this.keyPrefix ? `${this.keyPrefix}/${filename}` : filename;
  }

  async put(
    filename: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<{ filename: string; publicUrl: string }> {
    const expectedMime = getLogoMimeType(filename);
    if (!expectedMime || expectedMime !== contentType) {
      throw new Error("Logo filename extension does not match validated content type");
    }
    const pathname = this.buildPathname(filename);
    await blobPut(pathname, Buffer.from(bytes), {
      access: "private",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return {
      filename,
      publicUrl: `/api/uploads/banks/${filename}`,
    };
  }

  async get(filename: string): Promise<StoredLogoObject | null> {
    if (!isSafeLogoFilename(filename)) return null;
    const expectedMime = getLogoMimeType(filename);
    if (!expectedMime) return null;

    const pathname = this.buildPathname(filename);
    const result = await blobGet(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const arrayBuffer = await new Response(result.stream).arrayBuffer();
    return {
      bytes: new Uint8Array(arrayBuffer),
      contentType: expectedMime,
    };
  }

  async delete(filename: string): Promise<void> {
    if (!isSafeLogoFilename(filename)) return;
    const pathname = this.buildPathname(filename);
    await blobDel(pathname);
  }
}

export function createLogoStorageFromEnv(
  env: NodeJS.ProcessEnv = process.env
): LogoStorageAdapter {
  const configuredDriver = env.BSL_STORAGE_DRIVER?.trim().toLowerCase();
  const hasVercelBlobEnv = Boolean(
    env.BLOB_READ_WRITE_TOKEN?.trim() || env.BLOB_STORE_ID?.trim()
  );
  const driver = (
    configuredDriver || (hasVercelBlobEnv ? "vercel-blob" : "local")
  ) as "local" | "s3" | "vercel-blob";

  if (driver === "vercel-blob") {
    return new VercelBlobLogoStorage(env.BSL_BLOB_KEY_PREFIX?.trim() || "banks");
  }

  if (driver === "s3") {
    return new S3CompatibleLogoStorage({
      endpoint: env.BSL_S3_ENDPOINT?.trim() || "",
      bucket: env.BSL_S3_BUCKET?.trim() || "",
      region: env.BSL_S3_REGION?.trim() || "us-east-1",
      accessKeyId: env.BSL_S3_ACCESS_KEY_ID?.trim() || "",
      secretAccessKey: env.BSL_S3_SECRET_ACCESS_KEY?.trim() || "",
      keyPrefix: env.BSL_S3_KEY_PREFIX?.trim() || "banks",
      publicBaseUrl: env.BSL_S3_PUBLIC_BASE_URL?.trim() || undefined,
    });
  }

  return new LocalPersistentLogoStorage(env.BSL_UPLOAD_DIR?.trim() || undefined);
}

export function getLogoStorage(): LogoStorageAdapter {
  return createLogoStorageFromEnv(process.env);
}
