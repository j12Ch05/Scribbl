import type { ConfigService } from '@nestjs/config';
import { RecaptchaService } from './recaptcha.service';

function config(overrides: Record<string, string> = {}): ConfigService {
  const values: Record<string, string> = {
    GCP_PROJECT_ID: 'proj',
    RECAPTCHA_API_KEY: 'key',
    RECAPTCHA_SITE_KEY: 'site',
    ...overrides,
  };
  return {
    get: (name: string) => values[name],
    getOrThrow: (name: string) => {
      const value = values[name];
      if (value === undefined) throw new Error(`Missing ${name}`);
      return value;
    },
  } as unknown as ConfigService;
}

const realFetch = globalThis.fetch;
function stubFetch(impl: () => Promise<Response>): void {
  globalThis.fetch = impl;
}
function assessment(valid: boolean, action: string, score: number): Response {
  return new Response(
    JSON.stringify({
      tokenProperties: { valid, action },
      riskAnalysis: { score },
    }),
    { status: 200 },
  );
}

describe('RecaptchaService', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('passes a valid token with a good score', async () => {
    stubFetch(() => Promise.resolve(assessment(true, 'signup', 0.9)));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('pass');
  });

  it('fails a low score', async () => {
    stubFetch(() => Promise.resolve(assessment(true, 'signup', 0.2)));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('fail');
  });

  it('fails an invalid token', async () => {
    stubFetch(() => Promise.resolve(assessment(false, 'signup', 0.9)));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('fail');
  });

  it('fails when the action does not match', async () => {
    stubFetch(() => Promise.resolve(assessment(true, 'login', 0.9)));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('fail');
  });

  it('fails without a token and does not call Google', async () => {
    let called = false;
    stubFetch(() => {
      called = true;
      return Promise.resolve(assessment(true, 'signup', 0.9));
    });
    await expect(
      new RecaptchaService(config()).assess(undefined, 'signup'),
    ).resolves.toBe('fail');
    expect(called).toBe(false);
  });

  it('is unreachable on HTTP 503', async () => {
    stubFetch(() => Promise.resolve(new Response('{}', { status: 503 })));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('unreachable');
  });

  it('is unreachable on HTTP 429 (quota)', async () => {
    stubFetch(() => Promise.resolve(new Response('{}', { status: 429 })));
    await expect(
      new RecaptchaService(config()).assess('tok', 'login'),
    ).resolves.toBe('unreachable');
  });

  it('is unreachable when the request fails or times out', async () => {
    stubFetch(() => Promise.reject(new Error('network')));
    await expect(
      new RecaptchaService(config()).assess('tok', 'signup'),
    ).resolves.toBe('unreachable');
  });

  it('passes without calling Google when mode is off', async () => {
    let called = false;
    stubFetch(() => {
      called = true;
      return Promise.resolve(assessment(true, 'signup', 0.9));
    });
    const service = new RecaptchaService(config({ RECAPTCHA_MODE: 'off' }));
    await expect(service.assess('anything', 'signup')).resolves.toBe('pass');
    expect(called).toBe(false);
  });

  it('refuses mode off in production', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect(
        () => new RecaptchaService(config({ RECAPTCHA_MODE: 'off' })),
      ).toThrow();
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
