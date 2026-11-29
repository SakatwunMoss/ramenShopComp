import { createHash } from "node:crypto";

/**
 * 新規店舗の id を hotpepper_id から決定的に生成するための UUID v5 名前空間。
 * 既存店は前回 JSON の id を優先するため、この関数は「前回に無い店」専用。
 */
export const SHOP_ID_NAMESPACE = "c8f3a2e1-4b5d-6e7f-8091-a2b3c4d5e6f7";

function uuidToBytes(uuid: string): Buffer {
  const hex = uuid.replace(/-/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error(`Invalid UUID namespace: ${uuid}`);
  }
  return Buffer.from(hex, "hex");
}

function bytesToUuid(bytes: Buffer): string {
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

/** RFC 4122 UUID version 5 */
export function uuidv5(name: string, namespace: string): string {
  const hash = createHash("sha1");
  hash.update(uuidToBytes(namespace));
  hash.update(name, "utf8");
  const bytes = Buffer.from(hash.digest().subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytesToUuid(bytes);
}

export function shopIdFromHotpepperId(hotpepperId: string): string {
  return uuidv5(hotpepperId, SHOP_ID_NAMESPACE);
}
