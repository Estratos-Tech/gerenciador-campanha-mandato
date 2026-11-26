import { randomUUID } from 'node:crypto';
import { defineSecret } from 'firebase-functions/params';
import type { BulletinTransport } from './mandate-bulletins';

const HML_PROJECT_ID = 'campanha-ulissis-lima-hml';
const PRODUCTION_PROJECT_ID = 'campanha-ulissis-lima';
const gmailOAuth = defineSecret('MANDATE_BULLETIN_GMAIL_OAUTH');
export const mandateGmailSecretBindings = [gmailOAuth];

export type GmailBulletinConfig = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  senderAddress: string;
  testRecipient?: string;
};

const validAddress = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 254 && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);

async function readConfig(): Promise<GmailBulletinConfig> {
  const raw = gmailOAuth.value();
  return JSON.parse(raw) as GmailBulletinConfig;
}

function mimeMessage(input: { from: string; to: string; subject: string; text: string; html: string }): string {
  const boundary = `mandato-${randomUUID()}`;
  const subject = `=?UTF-8?B?${Buffer.from(input.subject).toString('base64')}?=`;
  return [
    `From: Mandato Prime <${input.from}>`,
    `To: ${input.to}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(input.text, 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(input.html, 'utf8').toString('base64'),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

async function jsonOrEmpty(response: Response): Promise<Record<string, any>> {
  try { return await response.json() as Record<string, any>; } catch { return {}; }
}

export function createGmailBulletinTransport(options: {
  getConfig?: () => Promise<GmailBulletinConfig>;
  fetchImpl?: typeof fetch;
  projectId?: string;
} = {}): BulletinTransport {
  const getConfig = options.getConfig ?? readConfig;
  const fetchImpl = options.fetchImpl ?? fetch;
  const projectId = options.projectId ?? process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? '';

  return {
    async send(message) {
      if (projectId !== HML_PROJECT_ID && projectId !== PRODUCTION_PROJECT_ID) {
        return { status: 'failed', code: 'mail-project-unsupported' };
      }
      let config: GmailBulletinConfig;
      try { config = await getConfig(); }
      catch { return { status: 'retryable', code: 'mail-config-unavailable' }; }
      if (!config || config.enabled !== true || !config.clientId || !config.clientSecret || !config.refreshToken || !validAddress(config.senderAddress)) {
        return { status: 'failed', code: 'mail-config-invalid' };
      }
      if (projectId === HML_PROJECT_ID && !validAddress(config.testRecipient)) {
        return { status: 'failed', code: 'test-recipient-required' };
      }
      if (!validAddress(message.to)) return { status: 'failed', code: 'recipient-invalid' };
      const to = projectId === HML_PROJECT_ID ? config.testRecipient! : message.to;

      let tokenResponse: Response;
      try {
        tokenResponse = await fetchImpl('https://oauth2.googleapis.com/token', {
          method: 'POST',
          signal: AbortSignal.timeout(20_000),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: config.clientId,
            client_secret: config.clientSecret,
            refresh_token: config.refreshToken,
            grant_type: 'refresh_token',
          }),
        });
      } catch { return { status: 'retryable', code: 'gmail-token-unavailable' }; }
      if (!tokenResponse.ok) {
        return tokenResponse.status === 429 || tokenResponse.status >= 500
          ? { status: 'retryable', code: 'gmail-token-throttled' }
          : { status: 'failed', code: 'gmail-token-rejected' };
      }
      const token = await jsonOrEmpty(tokenResponse);
      if (typeof token.access_token !== 'string' || !token.access_token) return { status: 'failed', code: 'gmail-token-invalid' };

      let sendResponse: Response;
      try {
        sendResponse = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          signal: AbortSignal.timeout(20_000),
          headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: Buffer.from(mimeMessage({ ...message, to, from: config.senderAddress }), 'utf8').toString('base64url') }),
        });
      } catch { return { status: 'uncertain', code: 'gmail-send-response-unknown' }; }
      if (sendResponse.status === 429) return { status: 'retryable', code: 'gmail-send-throttled' };
      if (sendResponse.status >= 500 || sendResponse.status === 408) return { status: 'uncertain', code: 'gmail-send-response-unknown' };
      if (!sendResponse.ok) {
        const failure = await jsonOrEmpty(sendResponse);
        const reason = String(failure.error?.errors?.[0]?.reason ?? '');
        return ['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded'].includes(reason)
          ? { status: 'retryable', code: 'gmail-send-throttled' }
          : { status: 'failed', code: 'gmail-send-rejected' };
      }
      const sent = await jsonOrEmpty(sendResponse);
      return typeof sent.id === 'string' && sent.id
        ? { status: 'accepted', providerMessageId: sent.id }
        : { status: 'uncertain', code: 'gmail-send-response-unknown' };
    },
  };
}
