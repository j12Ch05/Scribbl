import { describe, expect, it } from 'vitest'
import { PASSWORD_RE, PHONE_PATTERN } from './validation'

describe('validation', () => {
  it('applies the password rule', () => {
    expect(PASSWORD_RE.test('Str0ng!pass')).toBe(true)
    for (const p of ['Password1', 'str0ng!pass', 'STR0NG!PASS', 'Strong!pass', 'St0!aaa']) {
      expect(PASSWORD_RE.test(p)).toBe(false)
    }
  })

  it('has a phone pattern browsers can compile', () => {
    const re = new RegExp(`^(?:${PHONE_PATTERN})$`, 'v')
    expect(re.test('+961 70 123 456')).toBe(true)
    expect(re.test('abc')).toBe(false)
  })
})