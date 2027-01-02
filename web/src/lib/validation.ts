// Mirrors api/src/auth/dto/sign-up.dto.ts. The server is the real check.
export const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/
export const PHONE_PATTERN = '\\+?[0-9 \\(\\)\\-]{6,20}'