import type { CookieOptions, Request, Response } from 'express';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
const ACCESS_PATH = '/api';
const REFRESH_PATH = '/api/v1/auth'; // the refresh token is only ever sent to auth routes

const base = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
});

export function setAccessCookie(res: Response, access: string) {
  res.cookie(ACCESS_COOKIE, access, {
    ...base(),
    path: ACCESS_PATH,
    maxAge: 30 * 60 * 1000,
  });
}

export function setAuthCookies(res: Response, access: string, refresh: string) {
  setAccessCookie(res, access);
  res.cookie(REFRESH_COOKIE, refresh, {
    ...base(),
    path: REFRESH_PATH,
    maxAge: 60 * 24 * 60 * 60 * 1000,
  });
}

export function readCookie(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  return cookies?.[name];
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...base(), path: ACCESS_PATH });
  res.clearCookie(REFRESH_COOKIE, { ...base(), path: REFRESH_PATH });
}
