import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type RecaptchaAction = 'signup' | 'login' | 'forgot_password';
export type RecaptchaResult = 'pass' | 'fail' | 'unreachable';

interface AssessmentResponse {
  tokenProperties?: { valid?: boolean; action?: string };
  riskAnalysis?: { score?: number };
}

const ENDPOINT = 'https://recaptchaenterprise.googleapis.com/v1';
const TIMEOUT_MS = 3000;

@Injectable()
export class RecaptchaService {
  private readonly log = new Logger(RecaptchaService.name);
  private readonly enabled: boolean;
  private readonly project;
  private readonly apiKey;
  private readonly siteKey;
  private readonly minScore: number = 0.5;

  constructor(private readonly config: ConfigService) {
    this.enabled = this.config.get<string>('RECAPTCHA_MODE') !== 'off';
    if (!this.enabled) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('RECAPTCHA_MODE=off is not allowed in production');
      }
      this.log.warn('reCAPTCHA is OFF (development only)');
      return;
    }
    this.project = this.config.getOrThrow<string>('GCP_PROJECT_ID');
    this.apiKey = this.config.getOrThrow<string>('RECAPTCHA_API_KEY');
    this.siteKey = this.config.getOrThrow<string>('RECAPTCHA_SITE_KEY');
    const min = Number(this.config.get<string>('RECAPTCHA_MIN_SCORE') ?? '0.5');
    this.minScore = Number.isFinite(min) ? min : 0.5;
  }

  async assess(
    token: string | undefined,
    action: RecaptchaAction,
  ): Promise<RecaptchaResult> {
    if (!this.enabled) return 'pass';
    if (!token) return 'fail';
    try {
      const res = await fetch(
        `${ENDPOINT}/projects/${this.project}/assessments?key=${this.apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: { token, siteKey: this.siteKey, expectedAction: action },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!res.ok) {
        // 5xx, 429 (quota) and a bad key all count as "unreachable" (M7).
        // Never log the URL: it contains the API key.
        this.log.error(`reCAPTCHA HTTP ${res.status}`);
        return 'unreachable';
      }
      const body = (await res.json()) as AssessmentResponse;
      if (
        !body.tokenProperties?.valid ||
        body.tokenProperties.action !== action
      ) {
        return 'fail';
      }
      return (body.riskAnalysis?.score ?? 0) >= this.minScore ? 'pass' : 'fail';
    } catch (err) {
      this.log.error(
        `reCAPTCHA unreachable: ${err instanceof Error ? err.name : 'error'}`,
      );
      return 'unreachable';
    }
  }
}
