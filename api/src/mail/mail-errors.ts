export type MailErrorKind = 'limit' | 'auth' | 'permanent' | 'retry';

type SmtpError = {
  code?: string;
  responseCode?: number;
  response?: string;
  message?: string;
};

export function classifyMailError(e: unknown): MailErrorKind {
  const err = (e ?? {}) as SmtpError;
  const text = `${err.response ?? ''} ${err.message ?? ''}`;

  if (err.code === 'EAUTH' || err.responseCode === 535) return 'auth';
  if (
    /5\.4\.5|daily (user )?sending limit|sending limit exceeded|quota/i.test(
      text,
    )
  )
    return 'limit';
  if (typeof err.responseCode === 'number' && err.responseCode >= 500)
    return 'permanent';
  return 'retry'; // network errors, timeouts, 4xx such as "try again later"
}

/** A short description that is safe to log: no credentials, no recipient. */
export function describeMailError(e: unknown): string {
  const err = (e ?? {}) as SmtpError;
  const parts = [
    err.code,
    err.responseCode,
    err.response?.slice(0, 160),
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : 'unknown error';
}
