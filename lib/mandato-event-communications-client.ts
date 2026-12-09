import { httpsCallable } from 'firebase/functions';

export type EventCommunicationService = 'events' | 'media' | 'notices' | 'surveys' | 'feedback';
export type EventCommunicationQuery = (service: EventCommunicationService,
  input: { version: 1; action: string; [key: string]: unknown }) => Promise<unknown>;

const callables: Record<EventCommunicationService, string> = {
  events: 'mandatoEvents', media: 'mandatoEventMedia', notices: 'mandatoEventNotices',
  surveys: 'mandatoEventSurveys', feedback: 'mandatoFeedback',
};
export const queryEventCommunications: EventCommunicationQuery = async (service, input) => {
  const [{ functions }, { ensureAppCheck }] = await Promise.all([import('./firebase'), import('./firebase-app-check')]);
  ensureAppCheck();
  return (await httpsCallable(functions, callables[service])(input)).data;
};

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const label = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export type EventItem = { id: string; title: string; active: boolean; startsAt: string; location: string };
export type RegistrationItem = { id: string; name: string; state: string };
export type SurveyItem = { surveyId: string; state: string; activeResponses: number; statisticsState: string };
export type FormItem = { formId: string; title: string; kind: 'survey' | 'feedback'; state: string; activeResponses: number };
export type Page<T> = { items: T[]; nextAfterId: string | null };

function page<T>(value: unknown, item: (value: unknown) => value is T): Page<T> {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.items) || value.items.length > 20 ||
      !value.items.every(item) || (value.nextAfterId !== null && !id(value.nextAfterId)))
    throw Error('Resposta de comunicação incompatível.');
  return { items: value.items, nextAfterId: value.nextAfterId as string | null };
}
export const parseEventPage = (value: unknown) => {
  const result = page<EventItem>(value, (row): row is EventItem =>
  record(row) && id(row.id) && label(row.title) && typeof row.active === 'boolean' &&
  typeof row.startsAt === 'string' && Number.isFinite(Date.parse(row.startsAt)) &&
  typeof row.location === 'string' && row.location.length <= 300);
  return { ...result, items: result.items.map(row => ({ id: row.id, title: row.title,
    active: row.active, startsAt: row.startsAt, location: row.location })) };
};
export const parseRegistrationPage = (value: unknown) => {
  const result = page<RegistrationItem>(value, (row): row is RegistrationItem =>
  record(row) && id(row.id) && label(row.name) && ['registered', 'withdrawn'].includes(row.state as string));
  return { ...result, items: result.items.map(row => ({ id: row.id, name: row.name, state: row.state })) };
};
export const parseSurveyPage = (value: unknown) => {
  const result = page<SurveyItem>(value, (row): row is SurveyItem =>
  record(row) && id(row.surveyId) && ['draft', 'open', 'closed'].includes(row.state as string) &&
  count(row.activeResponses) && ['available', 'insufficient_responses'].includes(row.statisticsState as string));
  return { ...result, items: result.items.map(row => ({ surveyId: row.surveyId, state: row.state,
    activeResponses: row.activeResponses, statisticsState: row.statisticsState })) };
};
export const parseFormPage = (value: unknown) => {
  const result = page<FormItem>(value, (row): row is FormItem =>
  record(row) && id(row.formId) && label(row.title) && ['survey', 'feedback'].includes(row.kind as string) &&
  ['draft', 'open', 'closed'].includes(row.state as string) && count(row.activeResponses));
  return { ...result, items: result.items.map(row => ({ formId: row.formId, title: row.title,
    kind: row.kind, state: row.state, activeResponses: row.activeResponses })) };
};

export type NoticeProjection = { noticeId: string; state: string; channel: 'email' | 'whatsapp';
  transport: 'not_configured'; counts: { eligible: number; consent_unavailable: number;
    contact_unavailable: number; ownership_unverified: number } };
export function parseNotice(value: unknown): NoticeProjection {
  if (!record(value) || value.version !== 1 || typeof value.noticeId !== 'string' ||
      !/^[a-f0-9]{64}$/.test(value.noticeId) || !['prepared', 'cancelled'].includes(value.state as string) ||
      !['email', 'whatsapp'].includes(value.channel as string) || value.transport !== 'not_configured' ||
      !record(value.counts) || !['eligible', 'consent_unavailable', 'contact_unavailable', 'ownership_unverified']
        .every(key => count((value.counts as Record<string, unknown>)[key])))
    throw Error('Resposta de aviso incompatível.');
  const counts = value.counts as NoticeProjection['counts'];
  return { noticeId: value.noticeId, state: value.state as string,
    channel: value.channel as NoticeProjection['channel'], transport: 'not_configured',
    counts: { eligible: counts.eligible, consent_unavailable: counts.consent_unavailable,
      contact_unavailable: counts.contact_unavailable,
      ownership_unverified: counts.ownership_unverified } };
}
