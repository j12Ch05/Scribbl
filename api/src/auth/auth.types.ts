import type { Request } from 'express';

export type AccessPayload = { sub: string; sid: string };
export type AuthContext = {
  userId: string;
  sessionId: string;
  emailVerified: boolean;
};
export type AuthedRequest = Request & { auth: AuthContext };
export type ClientMeta = { ip: string | null; userAgent: string | null };
