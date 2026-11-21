import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELIZATION = 1;
const HEX_RE = /^[0-9a-f]+$/i;

// Precomputed valid scrypt hash used for constant-time dummy verification on unknown emails
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$00112233445566778899aabbccddeeff$" + "00".repeat(SCRYPT_KEYLEN);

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

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const [, costStr, blockStr, parallelStr, salt, expectedHex] = parts;
  if (!costStr || !blockStr || !parallelStr || !salt || !expectedHex) {
    return false;
  }
  if (!HEX_RE.test(expectedHex) || expectedHex.length % 2 !== 0) {
    return false;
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
    return false;
  }

  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN, { N, r, p });
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Performs a dummy scrypt verification to equalize response timing when an email does not exist,
 * resisting timing-based account enumeration.
 */
export function dummyVerifyPassword(plain: string): void {
  verifyPassword(plain, DUMMY_PASSWORD_HASH);
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
