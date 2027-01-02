import { describe, expect, it } from 'vitest'
import { loginBody, signUpBody } from './payloads'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}
const base = {
  firstName: 'Pat', lastName: 'Doe', email: 'pat@example.com', birthDate: '1999-05-17',
  handle: 'pat', password: 'Str0ng!pass', tosAccepted: 'on',
}

describe('request bodies', () => {
  it('sends exactly the sign-up DTO fields and omits empty optional ones', () => {
    const body = signUpBody(form({ ...base, phone: '  ', confirm: 'extra' }), 'en', 'Asia/Beirut')
    expect(body).toEqual({ ...base, tosAccepted: true, language: 'en', timezone: 'Asia/Beirut' })
  })

  it('includes phone and address when filled', () => {
    const body = signUpBody(form({ ...base, phone: '+961 70 123 456', address: 'Beirut' }), 'fr', 'UTC')
    expect(body).toMatchObject({ phone: '+961 70 123 456', address: 'Beirut', language: 'fr' })
  })

  it('sends only email and password to sign in', () => {
    expect(loginBody(form(base))).toEqual({ email: base.email, password: base.password })
  })
})