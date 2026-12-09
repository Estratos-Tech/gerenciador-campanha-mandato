import { createHmac, timingSafeEqual } from 'node:crypto';

type CursorScope = readonly (string | boolean | null)[];

export function isCursorToken(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{2,172}\.[\w-]{43}$/.test(value);
}

export function isCursorDocumentId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function signature(key: Uint8Array, scope: CursorScope, encodedId: string) {
  return createHmac('sha256', key).update(JSON.stringify([...scope, encodedId])).digest();
}

export function encodeScopedCursor(id: string, key: Uint8Array, scope: CursorScope): string {
  const encodedId = Buffer.from(id).toString('base64url');
  return `${encodedId}.${signature(key, scope, encodedId).toString('base64url')}`;
}

export function decodeScopedCursor(token: string, key: Uint8Array, scope: CursorScope): string | undefined {
  if (!isCursorToken(token)) return undefined;
  const [encodedId, encodedSignature] = token.split('.');
  const actual = Buffer.from(encodedSignature, 'base64url');
  const expected = signature(key, scope, encodedId);
  if (actual.length !== expected.length || actual.toString('base64url') !== encodedSignature ||
      !timingSafeEqual(actual, expected)) return undefined;
  const id = Buffer.from(encodedId, 'base64url').toString('utf8');
  return isCursorDocumentId(id) && Buffer.from(id).toString('base64url') === encodedId ? id : undefined;
}
