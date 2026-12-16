import { isCursorDocumentId, isCursorToken } from './mandato-page-cursor';

export type Assignment = { personType: 'leader' | 'supporter'; personId: string; function: 'music' | 'instrument' | 'video' | 'general' };
export type MobilizationRequest = { version: 1 } & (
  | { action: 'getAssignments'; eventId: string }
  | { action: 'rosterPage'; eventId: string; query: string; limit: number; cursor?: string }
  | { action: 'suggest'; eventId: string; quantity: number; collaborationFilter: 'all' | 'paid' | 'volunteer' }
  | { action: 'saveAssignments'; eventId: string; operationId: string; expectedRevision: string; assignments: Assignment[] }
  | { action: 'inspectOperation'; operationId: string }
);
export class MobilizationContractError extends Error { constructor() { super('Requisição de mobilização inválida.'); } }
const fail = (): never => { throw new MobilizationContractError(); };
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail();
  return value as Record<string, unknown>;
}
function only(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).some(key => !keys.includes(key))) fail();
}
function id(value: unknown): string { return isCursorDocumentId(value) ? value : fail(); }
function uuid(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : fail();
}
function revision(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,256}$/.test(value) ? value : fail();
}
export function parseMobilizationRequest(value: unknown): MobilizationRequest {
  const v = object(value);
  if (v.version !== 1) fail();
  const base = ['version', 'action'];
  if (v.action === 'inspectOperation') {
    only(v, [...base, 'operationId']);
    return { version: 1, action: v.action, operationId: uuid(v.operationId) };
  }
  const eventId = id(v.eventId);
  if (v.action === 'getAssignments') {
    only(v, [...base, 'eventId']);
    return { version: 1, action: v.action, eventId };
  }
  if (v.action === 'rosterPage') {
    only(v, [...base, 'eventId', 'query', 'limit', 'cursor']);
    const query = v.query === undefined ? '' : v.query;
    const limit = v.limit === undefined ? 25 : v.limit;
    if (typeof query !== 'string' || query.length > 80 || [...query].some(char => char.charCodeAt(0) < 32) ||
        typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
        (v.cursor !== undefined && !isCursorToken(v.cursor))) fail();
    return { version: 1, action: v.action, eventId, query: (query as string).trim(), limit: limit as number,
      ...(v.cursor === undefined ? {} : { cursor: v.cursor as string }) };
  }
  if (v.action === 'suggest') {
    only(v, [...base, 'eventId', 'quantity', 'collaborationFilter']);
    if (typeof v.quantity !== 'number' || !Number.isInteger(v.quantity) || v.quantity < 1 || v.quantity > 30 ||
        !['all', 'paid', 'volunteer'].includes(v.collaborationFilter as string)) fail();
    return { version: 1, action: v.action, eventId, quantity: v.quantity as number,
      collaborationFilter: v.collaborationFilter as 'all' | 'paid' | 'volunteer' };
  }
  if (v.action === 'saveAssignments') {
    only(v, [...base, 'eventId', 'operationId', 'expectedRevision', 'assignments']);
    if (!Array.isArray(v.assignments) || v.assignments.length > 50) fail();
    const seen = new Set<string>();
    const assignments = (v.assignments as unknown[]).map((item: unknown) => {
      const row = object(item);
      only(row, ['personType', 'personId', 'function']);
      if (row.personType !== 'leader' && row.personType !== 'supporter') fail();
      if (!['music', 'instrument', 'video', 'general'].includes(row.function as string)) fail();
      const personId = id(row.personId), key = `${row.personType}:${personId}`;
      if (seen.has(key)) fail();
      seen.add(key);
      return { personType: row.personType as Assignment['personType'], personId,
        function: row.function as Assignment['function'] };
    });
    return { version: 1, action: v.action, eventId, operationId: uuid(v.operationId),
      expectedRevision: revision(v.expectedRevision), assignments };
  }
  return fail();
}
