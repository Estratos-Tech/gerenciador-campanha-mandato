import { callCallable } from "./backend/callables";

export type Publication = {
  id: string;
  title: string;
  source: string;
  publisher: string;
  publishedAt: string;
  summary: string;
  evidence: string;
  url: string;
  read: boolean;
};
export type Source = {
  source: string;
  status: string;
  baselineComplete: boolean;
  lastSuccessAt: string | null;
};
export type Preferences = { emailOfficial: boolean; emailNews: boolean; revision: number };
export type Delivery = {
  id: string;
  channel: string;
  outcome: string;
  createdAt: string;
  deliveryConfirmed: boolean;
};
export type WebRow = Pick<Publication, "title" | "url" | "publisher" | "publishedAt">;
export type Responses = {
  publicationPage: { events: Publication[]; nextCursor: string | null };
  state: { unread: number; sources: Source[] };
  preferences: { preferences: Preferences };
  deliveries: { channels: Record<string, string>; items: Delivery[] };
  searchLogs: { logs: { source: string; createdAt: string; status: string; attempts: number }[] };
  webNews: { rows: WebRow[]; checkedAt: string; scope: string };
  savePreferences: { preferences: Preferences };
  runNow: { queued: number };
  backfillPeriod: { queued: number };
  read: { read: boolean };
  readAll: { marked: number };
};
export type Params = Record<string, string | number | boolean>;
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function newsToday() {
  return calendar.format(new Date());
}
export function initialNewsFilters() {
  const end = newsToday();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  return { start: start.toISOString().slice(0, 10), end, category: "", source: "", archive: false };
}

type NewsRequest = <K extends keyof Responses>(action: K, params?: Params) => Promise<Responses[K]>;
const readNews: NewsRequest = (action, params = {}) =>
  callCallable("mandatoNews", { version: 1, action, ...params });

export function newsPublicationOptions(
  scope: unknown[], filters: ReturnType<typeof initialNewsFilters>, cursor: string | null,
  request: NewsRequest = readNews,
) {
  const { start, end, category, source, archive } = filters;
  return {
    queryKey: [...scope, "publicationPage", filters, cursor],
    queryFn: () => request("publicationPage", { start, end, archive, ...(category && { category }), ...(source && { source }), ...(cursor && { cursor }) }),
    staleTime: 30_000,
  };
}

export function newsStateOptions(scope: unknown[], request: NewsRequest = readNews) {
  return {
    queryKey: [...scope, "state"],
    queryFn: () => request("state"),
    staleTime: 30_000,
  };
}
