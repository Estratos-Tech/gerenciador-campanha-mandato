/** C02 Agenda Oficial v1 request validation. No Callable or grants are activated here. */
import { isCursorDocumentId, isCursorToken } from './mandato-page-cursor';

type JsonObject = Record<string, unknown>;
export type OfficialAgendaSource = 'camara' | 'senado' | 'stf';
export type OfficialAgendaFields = {
  title: string;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  address: string;
  calendarType: 'ulissis' | 'team_coverage';
  status: 'scheduled' | 'completed' | 'canceled';
  churchCommunityId: string | null;
  churchType: string | null;
  churchName: string | null;
  churchAddress: string | null;
  churchRegion: string | null;
  notes: string | null;
  needsFilmmaker: boolean;
  needsCoverageTeam: boolean;
};
export type OfficialAgendaRequest = { version: 1 } & (
  | { action: 'listCommitments'; start: string; end: string; limit: number; cursor?: string }
  | { action: 'getCommitment'; id: string }
  | { action: 'saveCommitment'; id: string | null; operationId: string; expectedRevision: string | null; fields: OfficialAgendaFields }
  | { action: 'inspectOperation'; operationId: string }
  | { action: 'publicAgenda'; source: OfficialAgendaSource; date: string; days: 1 | 7 }
);

export class OfficialAgendaContractError extends Error {
  readonly reason = 'INVALID_REQUEST';
  constructor() { super('Requisição de agenda inválida.'); }
}
const fail = (): never => { throw new OfficialAgendaContractError(); };
function object(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail();
  return value as JsonObject;
}
function only(value: JsonObject, allowed: readonly string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) fail();
}
function string(value: unknown, max: number, nullable = false): string | null {
  if (nullable && value === null) return null;
  if (typeof value !== 'string' || value.length > max || !value.trim() ||
      [...value].some((char) => char.charCodeAt(0) < 32)) fail();
  return (value as string).trim();
}
function enumValue<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== 'string' || !options.includes(value as T)) fail();
  return value as T;
}
function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') fail();
  return value as boolean;
}
function civilDay(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:19|[2-9]\d)\d{2}-\d{2}-\d{2}$/.test(value)) fail();
  const date = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail();
  return value as string;
}
function instant(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:19|[2-9]\d)\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) fail();
  const date = new Date(value as string);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) fail();
  return value as string;
}
function nullableInstant(value: unknown): string | null {
  return value === null ? null : instant(value);
}
function id(value: unknown): string {
  if (!isCursorDocumentId(value)) fail();
  return value as string;
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) fail();
  return (value as string).toLowerCase();
}
function revision(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{16,256}$/.test(value)) fail();
  return value as string;
}
function fields(value: unknown): OfficialAgendaFields {
  const v = object(value);
  only(v, ['title', 'startsAt', 'endsAt', 'allDay', 'address', 'calendarType', 'status',
    'churchCommunityId', 'churchType', 'churchName', 'churchAddress', 'churchRegion',
    'notes', 'needsFilmmaker', 'needsCoverageTeam']);
  const result: OfficialAgendaFields = {
    title: string(v.title, 200) as string,
    startsAt: instant(v.startsAt),
    endsAt: nullableInstant(v.endsAt),
    allDay: bool(v.allDay),
    address: string(v.address, 500) as string,
    calendarType: enumValue(v.calendarType, ['ulissis', 'team_coverage']),
    status: enumValue(v.status, ['scheduled', 'completed', 'canceled']),
    churchCommunityId: string(v.churchCommunityId, 128, true),
    churchType: string(v.churchType, 80, true),
    churchName: string(v.churchName, 200, true),
    churchAddress: string(v.churchAddress, 500, true),
    churchRegion: string(v.churchRegion, 160, true),
    notes: string(v.notes, 2000, true),
    needsFilmmaker: bool(v.needsFilmmaker),
    needsCoverageTeam: bool(v.needsCoverageTeam),
  };
  if (result.endsAt !== null && result.endsAt <= result.startsAt) fail();
  return result;
}

export function parseOfficialAgendaRequest(value: unknown): OfficialAgendaRequest {
  const v = object(value);
  if (v.version !== 1) fail();
  const common = ['version', 'action'];
  if (v.action === 'listCommitments') {
    only(v, [...common, 'start', 'end', 'limit', 'cursor']);
    const start = civilDay(v.start), end = civilDay(v.end);
    const span = (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000;
    if (span < 0 || span >= 31) fail();
    const limit = v.limit === undefined ? 50 : v.limit;
    if (!Number.isInteger(limit) || typeof limit !== 'number' || limit < 1 || limit > 100) fail();
    if (v.cursor !== undefined && !isCursorToken(v.cursor)) fail();
    return { version: 1, action: v.action, start, end, limit: limit as number, ...(v.cursor === undefined ? {} : { cursor: v.cursor as string }) };
  }
  if (v.action === 'getCommitment') {
    only(v, [...common, 'id']);
    return { version: 1, action: v.action, id: id(v.id) };
  }
  if (v.action === 'saveCommitment') {
    only(v, [...common, 'id', 'operationId', 'expectedRevision', 'fields']);
    const commitmentId = v.id === undefined ? null : id(v.id);
    const expectedRevision = revision(v.expectedRevision);
    if ((commitmentId === null) !== (expectedRevision === null)) fail();
    return { version: 1, action: v.action, id: commitmentId,
      operationId: uuid(v.operationId), expectedRevision, fields: fields(v.fields) };
  }
  if (v.action === 'inspectOperation') {
    only(v, [...common, 'operationId']);
    return { version: 1, action: v.action, operationId: uuid(v.operationId) };
  }
  if (v.action === 'publicAgenda') {
    only(v, [...common, 'source', 'date', 'days']);
    const days = v.days;
    if (days !== 1 && days !== 7) fail();
    return { version: 1, action: v.action,
      source: enumValue(v.source, ['camara', 'senado', 'stf']), date: civilDay(v.date), days: days as 1 | 7 };
  }
  return fail();
}
