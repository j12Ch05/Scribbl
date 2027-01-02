/**
 * Every JSON body the auth pages send. The API rejects unknown fields,
 * so these names must match the DTOs exactly.
 */
const str = (data: FormData, name: string) => String(data.get(name) ?? '')

// api/src/auth/dto/sign-up.dto.ts
export function signUpBody(data: FormData, language: string, timezone: string) {
  const optional = (name: 'phone' | 'address') => {
    const value = str(data, name).trim()
    return value ? { [name]: value } : {}
  }
  return {
    firstName: str(data, 'firstName'),
    lastName: str(data, 'lastName'),
    email: str(data, 'email'),
    birthDate: str(data, 'birthDate'),
    handle: str(data, 'handle'),
    password: str(data, 'password'),
    tosAccepted: data.get('tosAccepted') === 'on',
    language: language === 'fr' ? 'fr' : 'en',
    timezone,
    ...optional('phone'),
    ...optional('address'),
  }
}

// api/src/auth/dto/login.dto.ts
export const loginBody = (data: FormData) => ({
  email: str(data, 'email'),
  password: str(data, 'password'),
})

// api/src/auth/dto/recovery.dto.ts
export const forgotBody = (email: string) => ({ email })
export const resetBody = (email: string, code: string, newPassword: string) => ({
  email,
  code,
  newPassword,
})
export const verifyBody = (userId: string, token: string) => ({ userId, token })