import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELIZATION = 1;
const HEX_RE = /^[0-9a-f]+$/i;

// Precomputed valid scrypt hash used for constant-time dummy verification on unknown emails
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$00112233445566778899aabbccddeeff$" + "00".repeat(SCRYPT_KEYLEN);

function scryptAsyncBuffer(
  plain: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(plain, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function parseStoredScryptHash(storedHash: string): {
  N: number;
  r: number;
  p: number;
  salt: string;
  expected: Buffer;
} | null {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return null;
  }
  const [, costStr, blockStr, parallelStr, salt, expectedHex] = parts;
  if (!costStr || !blockStr || !parallelStr || !salt || !expectedHex) {
    return null;
  }
  if (!HEX_RE.test(expectedHex) || expectedHex.length % 2 !== 0) {
    return null;
  }

  const N = Number(costStr);
  const r = Number(blockStr);
  const p = Number(parallelStr);
  if (
    !Number.isInteger(N) ||
    N < 1024 ||
    N > 65536 ||
    !Number.isInteger(r) ||
    r < 1 ||
    r > 16 ||
    !Number.isInteger(p) ||
    p < 1 ||
    p > 4
  ) {
    return null;
  }

  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length !== SCRYPT_KEYLEN) {
    return null;
  }

  return { N, r, p, salt, expected };
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(plain, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_COST,
      r: SCRYPT_BLOCK_SIZE,
      p: SCRYPT_PARALLELIZATION,
    })
    .toString("hex");
  return `scrypt$${SCRYPT_COST}$${SCRYPT_BLOCK_SIZE}$${SCRYPT_PARALLELIZATION}$${salt}$${derived}`;
}

/**
 * Non-blocking scrypt KDF executed on Node's libuv worker threadpool so concurrent
 * registrations, resets, or logins never stall the main JavaScript event loop.
 */
export async function hashPasswordAsync(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsyncBuffer(plain, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
  });
  return `scrypt$${SCRYPT_COST}$${SCRYPT_BLOCK_SIZE}$${SCRYPT_PARALLELIZATION}$${salt}$${derived.toString("hex")}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parsed = parseStoredScryptHash(storedHash);
  if (!parsed) return false;
  const derived = crypto.scryptSync(plain, parsed.salt, SCRYPT_KEYLEN, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
  });
  if (derived.length !== parsed.expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, parsed.expected);
}

export async function verifyPasswordAsync(
  plain: string,
  storedHash: string
): Promise<boolean> {
  const parsed = parseStoredScryptHash(storedHash);
  if (!parsed) return false;
  const derived = await scryptAsyncBuffer(plain, parsed.salt, SCRYPT_KEYLEN, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
  });
  if (derived.length !== parsed.expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, parsed.expected);
}

/**
 * Performs a dummy scrypt verification to equalize response timing when an email does not exist,
 * resisting timing-based account enumeration.
 */
export function dummyVerifyPassword(plain: string): void {
  verifyPassword(plain, DUMMY_PASSWORD_HASH);
}

export async function dummyVerifyPasswordAsync(plain: string): Promise<void> {
  await verifyPasswordAsync(plain, DUMMY_PASSWORD_HASH);
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
