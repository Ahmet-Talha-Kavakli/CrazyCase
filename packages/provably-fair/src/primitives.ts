/**
 * WebCrypto-based Provably Fair primitives. Runs in Node 18+ and Cloudflare Workers.
 * Output is deterministic given (serverSeed, clientSeed, nonce). Same inputs always
 * produce the same hex output — this is what makes verification possible.
 */

const encoder = new TextEncoder();

function hexFromBytes(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesFromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error('Invalid hex string: odd length');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function createServerSeed(): Promise<string> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return hexFromBytes(bytes);
}

export async function hashServerSeed(serverSeed: string): Promise<string> {
  const data = encoder.encode(serverSeed);
  const digest = await crypto.subtle.digest('SHA-256', toBuffer(data));
  return hexFromBytes(new Uint8Array(digest));
}

export async function computeHMAC(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
): Promise<string> {
  const keyBytes = bytesFromHex(serverSeed);
  const key = await crypto.subtle.importKey(
    'raw',
    toBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const message = encoder.encode(`${clientSeed}:${nonce}`);
  const signature = await crypto.subtle.sign('HMAC', key, toBuffer(message));
  return hexFromBytes(new Uint8Array(signature));
}

/**
 * Extract an unsigned integer from a hex slice. Used by game-specific mappers
 * to turn HMAC output into bounded random values.
 *
 * Example: rngHex = "a3f1b2..." (64 chars), bytesToInt(rngHex, 0, 4) reads the
 * first 4 bytes (8 hex chars) as a uint32.
 */
export function bytesToInt(hex: string, offset: number, length: number): number {
  let value = 0;
  for (let i = 0; i < length; i++) {
    const byte = parseInt(hex.slice((offset + i) * 2, (offset + i) * 2 + 2), 16);
    value = value * 256 + byte;
  }
  return value;
}

/**
 * Map a hex slice into a uniform float in [0, 1). Uses 4 bytes (uint32).
 */
export function bytesToFloat(hex: string, offset: number): number {
  const intValue = bytesToInt(hex, offset, 4);
  return intValue / 0x100000000;
}
