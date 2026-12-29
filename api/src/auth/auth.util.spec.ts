import { isUniqueViolation, sha256, validIp } from './auth.util';

describe('auth.util', () => {
  it('sha256 is 32 bytes and deterministic', () => {
    expect(sha256('abc')).toHaveLength(32);
    expect(Buffer.from(sha256('abc')).equals(Buffer.from(sha256('abc')))).toBe(
      true,
    );
    expect(Buffer.from(sha256('abc')).equals(Buffer.from(sha256('abd')))).toBe(
      false,
    );
  });

  it('validIp keeps real addresses and nulls everything else', () => {
    expect(validIp('1.2.3.4')).toBe('1.2.3.4');
    expect(validIp('::ffff:1.2.3.4')).toBe('::ffff:1.2.3.4');
    expect(validIp('unknown')).toBeNull();
    expect(validIp(undefined)).toBeNull();
  });

  it('isUniqueViolation recognises Prisma P2002 only', () => {
    expect(isUniqueViolation({ code: 'P2002' })).toBe(true);
    expect(isUniqueViolation({ code: 'P2003' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
