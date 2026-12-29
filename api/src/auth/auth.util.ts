import { createHash } from 'crypto';
import { isIP } from 'net';

/** SHA-256 as Uint8Array<ArrayBuffer>, the type Prisma's Bytes columns accept. */
export const sha256 = (value: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(createHash('sha256').update(value).digest());

/** Only valid IPs go into the inet column; anything else becomes null. */
export const validIp = (ip: string | undefined): string | null =>
  ip && isIP(ip) ? ip : null;

export const isUniqueViolation = (e: unknown): boolean =>
  (e as { code?: string } | null)?.code === 'P2002';

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  Buffer.from(a).equals(Buffer.from(b));
