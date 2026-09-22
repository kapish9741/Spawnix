import crypto from "node:crypto";

const STREAM_KEY_PREFIX = "spx_live_";
const ALGORITHM = "aes-256-gcm";

/**
 * Generates a cryptographically secure, unpredictable stream key.
 * Format: spx_live_<48 hex chars> (192 bits of cryptographic entropy)
 */
export function generateStreamKey(): string {
  const randomEntropy = crypto.randomBytes(24).toString("hex");
  return `${STREAM_KEY_PREFIX}${randomEntropy}`;
}

/**
 * Computes a SHA-256 hash of the stream key for rapid indexed lookups by the media server.
 */
export function hashStreamKey(streamKey: string): string {
  return crypto.createHash("sha256").update(streamKey.trim()).digest("hex");
}

function deriveEncryptionKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret).digest();
}

/**
 * Encrypts the stream key using AES-256-GCM so it can be stored securely at rest
 * while allowing the authenticated creator to view/copy it.
 */
export function encryptStreamKey(streamKey: string, secret: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(streamKey, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");
  return `${iv.toString("hex")}:${authTag}:${encrypted}`;
}

/**
 * Decrypts an AES-256-GCM encrypted stream key.
 */
export function decryptStreamKey(encryptedPayload: string, secret: string): string {
  const [ivHex, authTagHex, encryptedHex] = encryptedPayload.split(":");
  if (!ivHex || !authTagHex || !encryptedHex) {
    throw new Error("Invalid encrypted payload format");
  }

  const key = deriveEncryptionKey(secret);
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedHex, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}
