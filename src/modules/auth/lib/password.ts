import bcrypt from "bcryptjs";
import crypto from "crypto";

const BCRYPT_SALT_ROUNDS = 12;
const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$/;

/**
 * Returns true if the stored password is already a bcrypt hash.
 */
export function isBcryptHash(value: string): boolean {
  return BCRYPT_HASH_REGEX.test(value);
}

/**
 * Hashes a plain-text password using bcryptjs.
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_SALT_ROUNDS);
}

/**
 * Verifies a password against a stored bcrypt hash or legacy plain-text value.
 * Uses constant-time SHA-256 comparison for legacy plain-text values and signals
 * whether the stored password should be upgraded to bcrypt.
 */
export async function verifyPassword(
  plain: string,
  stored: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (isBcryptHash(stored)) {
    const valid = await bcrypt.compare(plain, stored);
    return { valid, needsRehash: false };
  }

  const plainDigest = crypto.createHash("sha256").update(plain).digest();
  const storedDigest = crypto.createHash("sha256").update(stored).digest();
  const valid = crypto.timingSafeEqual(plainDigest, storedDigest);
  return { valid, needsRehash: valid };
}
