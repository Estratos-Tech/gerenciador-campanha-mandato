import { normalizeMatchText, type MonitorEvent } from "./legislative-monitor-core";

export const MAX_DOU_CONTINUATION_BODY_CHARS = 200_000;
export const MAX_DOU_CONTINUATION_PAGES = 16;

export type DouContinuationPageRef = {
  page: number;
  documentId: string;
  contentSha256: string;
  sourceUrl: string;
};
export type PendingDouActContinuation = {
  event: MonitorEvent;
  date: string;
  edition: string;
  section: string;
  journalCode: string;
  page: number;
  columnIndex: number;
  columnCount: number;
  pageHeight: number;
  pages: DouContinuationPageRef[];
};
export type DouContinuationPage = {
  date: string;
  edition: string;
  section: string;
  journalCode: string;
  page: number;
  columnIndex: number;
  columnCount: number;
  pageHeight: number;
  printedPageVerified: boolean;
  documentId: string;
  contentSha256: string;
  sourceUrl: string;
  leading?: {
    startY: number;
    root?: string;
    office?: string;
    text: string;
    endsAt: "page-end" | "new-act" | "new-issuer" | "ambiguous";
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const validHash = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const validViewerUrl = (value: unknown) => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "pesquisa.in.gov.br" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.pathname === "/imprensa/servlet/INPDFViewer"
    );
  } catch {
    return false;
  }
};
const articleNumbers = (value: string) =>
  [...value.matchAll(/(?:^|\n)\s*art(?:igo)?\.?\s*(\d{1,5})(?:[º°o])?(?=\s|$|[.:)])/gim)].map(
    (match) => Number(match[1]),
  );
const continuityWarnings = (warnings: string[] = []) =>
  warnings.filter((warning) => ![
    "Continuação oficial ainda pendente.",
    "Segmento oficial confirmado; continuidade em outras páginas ainda não reconciliada. Cobertura parcial.",
  ].includes(warning));

export function beginDouActContinuation(
  event: MonitorEvent,
  input: Omit<DouContinuationPage, "leading" | "printedPageVerified"> & {
    printedPageVerified?: boolean;
  },
): PendingDouActContinuation | undefined {
  const payload = event.rawPayload,
    identity = isRecord(payload) && isRecord(payload.identity) ? payload.identity : undefined,
    hierarchy = isRecord(payload) ? payload.hierarchyList : undefined,
    documentId = isRecord(payload) ? payload.documentId : undefined;
  if (
    event.kind !== "publication" ||
    typeof event.body !== "string" ||
    event.body.length > MAX_DOU_CONTINUATION_BODY_CHARS ||
    !identity ||
    identity.method !== "derived-official-fields-v1" ||
    identity.id !== event.sourceEventId ||
    event.subjectId !== event.sourceEventId ||
    !Array.isArray(hierarchy) ||
    !hierarchy.every((value) => typeof value === "string" && value.trim()) ||
    !validHash(documentId) ||
    !event.evidence ||
    !validHash(event.evidence.contentSha256) ||
    !isRecord(payload) ||
    payload.complete !== false ||
    payload.page !== input.page ||
    payload.columnIndex !== input.columnIndex ||
    payload.columnCount !== input.columnCount ||
    !input.printedPageVerified ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !/^\d+(?:-[A-Z])?$/.test(input.edition) ||
    !["do1", "do1e"].includes(input.section) ||
    !/^\d{1,4}$/.test(input.journalCode) ||
    !Number.isSafeInteger(input.page) ||
    input.page < 1 ||
    !Number.isSafeInteger(input.columnIndex) ||
    input.columnIndex < 0 ||
    !Number.isSafeInteger(input.columnCount) ||
    input.columnCount < 1 ||
    input.columnCount > 2 ||
    input.columnIndex !== input.columnCount - 1 ||
    !Number.isFinite(input.pageHeight) ||
    input.pageHeight <= 0 ||
    !validViewerUrl(input.sourceUrl)
  )
    return undefined;
  const existingPages = isRecord(payload) && Array.isArray(payload.continuationPages)
    ? (payload.continuationPages as DouContinuationPageRef[])
    : [];
  const firstPage = existingPages.length
    ? existingPages[0]
    : {
        page: input.page,
        documentId: documentId as string,
        contentSha256: event.evidence.contentSha256 as string,
        sourceUrl: event.evidence.sourceUrl || input.sourceUrl,
      };
  if (
    !firstPage ||
    firstPage.page !== input.page ||
    !validHash(firstPage.documentId) ||
    !validHash(firstPage.contentSha256) ||
    !validViewerUrl(firstPage.sourceUrl)
  )
    return undefined;
  return {
    event,
    date: input.date,
    edition: input.edition,
    section: input.section,
    journalCode: input.journalCode,
    page: input.page,
    columnIndex: input.columnIndex,
    columnCount: input.columnCount,
    pageHeight: input.pageHeight,
    pages: [firstPage],
  };
}

export function advanceDouActContinuation(
  pending: PendingDouActContinuation,
  next: DouContinuationPage,
):
  | { status: "linked"; pending: PendingDouActContinuation }
  | { status: "closed"; event: MonitorEvent }
  | { status: "unlinked" } {
  const payload = pending.event.rawPayload,
    hierarchy = isRecord(payload) && Array.isArray(payload.hierarchyList)
      ? (payload.hierarchyList as string[])
      : [];
  if (
    !next.printedPageVerified ||
    next.date !== pending.date ||
    next.edition !== pending.edition ||
    next.section !== pending.section ||
    next.journalCode !== pending.journalCode ||
    next.page !== pending.page + 1 ||
    pending.columnIndex !== pending.columnCount - 1 ||
    next.columnIndex !== 0 ||
    !Number.isSafeInteger(next.columnCount) ||
    next.columnCount < 1 ||
    next.columnCount > 2 ||
    !Number.isFinite(next.pageHeight) ||
    next.pageHeight <= 0 ||
    !validHash(next.documentId) ||
    !validHash(next.contentSha256) ||
    !validViewerUrl(next.sourceUrl) ||
    pending.pages.length >= MAX_DOU_CONTINUATION_PAGES
  )
    return { status: "unlinked" };
  const leading = next.leading;
  if (!leading || !Number.isFinite(leading.startY) || leading.startY < 0)
    return { status: "unlinked" };
  if (
    (leading.root && normalizeMatchText(leading.root) !== normalizeMatchText(hierarchy[0] || "")) ||
    (leading.office &&
      hierarchy.length > 1 &&
      normalizeMatchText(leading.office) !== normalizeMatchText(hierarchy[1]))
  ) {
    return { status: "unlinked" };
  }
  if (leading.startY > next.pageHeight * 0.18 || leading.endsAt === "ambiguous")
    return { status: "unlinked" };
  if (!leading.text.trim()) {
    return { status: "unlinked" };
  }
  const previousArticles = articleNumbers(pending.event.body || ""),
    firstLine = leading.text.trim().split(/\r?\n/, 1)[0],
    nextArticle = articleNumbers(firstLine)[0];
  if (
    !previousArticles.length ||
    nextArticle !== previousArticles.at(-1)! + 1
  )
    return { status: "unlinked" };
  const body = [pending.event.body, leading.text].filter(Boolean).join("\n");
  if (body.length > MAX_DOU_CONTINUATION_BODY_CHARS) return { status: "unlinked" };
  const pageRef = {
    page: next.page,
    documentId: next.documentId,
    contentSha256: next.contentSha256,
    sourceUrl: next.sourceUrl,
  };
  const complete = leading.endsAt !== "page-end",
    rawPayload = isRecord(pending.event.rawPayload) ? pending.event.rawPayload : {},
    event: MonitorEvent = {
      ...pending.event,
      body,
      rawPayload: {
        ...rawPayload,
        complete,
        continuationPages: [...pending.pages, pageRef],
      },
      coverageWarnings: complete
        ? continuityWarnings(pending.event.coverageWarnings)
        : [...continuityWarnings(pending.event.coverageWarnings), "Continuação oficial ainda pendente."],
    },
    updated = {
      ...pending,
      event,
      page: next.page,
      pageHeight: next.pageHeight,
      pages: [...pending.pages, pageRef],
    };
  return complete ? { status: "closed", event } : { status: "linked", pending: updated };
}

export function isPendingDouActContinuation(value: unknown): value is PendingDouActContinuation {
  if (!isRecord(value) || !isRecord(value.event) || !Array.isArray(value.pages)) return false;
  const pending = value as unknown as PendingDouActContinuation;
  return (
    pending.event.kind === "publication" &&
    pending.event.sourceEventId === pending.event.subjectId &&
    typeof pending.event.body === "string" &&
    pending.event.body.length <= MAX_DOU_CONTINUATION_BODY_CHARS &&
    isRecord(pending.event.rawPayload) &&
    isRecord(pending.event.rawPayload.identity) &&
    pending.event.rawPayload.identity.method === "derived-official-fields-v1" &&
    pending.event.rawPayload.identity.id === pending.event.sourceEventId &&
    pending.event.rawPayload.complete === false &&
    pending.pages[0]?.page === pending.event.rawPayload.page &&
    pending.pages[0]?.documentId === pending.event.rawPayload.documentId &&
    pending.pages[0]?.contentSha256 === pending.event.evidence?.contentSha256 &&
    /^\d{4}-\d{2}-\d{2}$/.test(pending.date) &&
    /^\d+(?:-[A-Z])?$/.test(pending.edition) &&
    ["do1", "do1e"].includes(pending.section) &&
    /^\d{1,4}$/.test(pending.journalCode) &&
    Number.isSafeInteger(pending.page) &&
    pending.page >= 1 &&
    Number.isSafeInteger(pending.columnIndex) &&
    pending.columnIndex >= 0 &&
    Number.isSafeInteger(pending.columnCount) &&
    pending.columnCount >= 1 &&
    pending.columnCount <= 2 &&
    pending.columnIndex === pending.columnCount - 1 &&
    pending.event.rawPayload.columnCount === pending.columnCount &&
    Number.isFinite(pending.pageHeight) &&
    pending.pages.length > 0 &&
    pending.pages.length <= MAX_DOU_CONTINUATION_PAGES &&
    pending.pages.at(-1)?.page === pending.page &&
    pending.pages.every(
      (page, index) =>
        page.page === pending.pages[0].page + index &&
        validHash(page.documentId) &&
        validHash(page.contentSha256) &&
        validViewerUrl(page.sourceUrl),
    )
  );
}
