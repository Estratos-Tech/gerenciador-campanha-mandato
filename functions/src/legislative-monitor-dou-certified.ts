import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSourceDocument,
} from "./legislative-monitor-core";
import { boundedSourceFetch, readSourceBytes } from "./legislative-monitor-recovery";
import { extractDouPageActs, readDouPageLayout } from "./legislative-monitor-dou-pdf";
import {
  advanceDouActContinuation,
  beginDouActContinuation,
  isPendingDouActContinuation,
  type PendingDouActContinuation,
} from "./legislative-monitor-dou-continuity";

const ORIGIN = "https://pesquisa.in.gov.br";
const START = `${ORIGIN}/imprensa/core/start.action`;
const CATALOG = `${ORIGIN}/imprensa/core/jornalList.action`;
type Edition = {
  date: string;
  code: string;
  edition: string;
  section: "do1" | "do1e";
  pages: number;
  nextPage: number;
  retries: number[];
  retryTurn?: boolean;
  actPendingPages?: number[];
};
type Recovery = {
  version: 1;
  editions: Edition[];
  pendingCatalogDays: string[];
  lastEdition?: string;
  lastCatalogDay?: string;
  actExtractionVersion?: 1;
  continuations?: PendingDouActContinuation[];
};
type Input = { now: string; days: string[]; checkpoint?: string };
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const validDay = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const key = (edition: Edition) => `${edition.date}:${edition.code}:${edition.edition}`;

async function html(url: string, fetcher: typeof fetch, body?: URLSearchParams) {
  const response = await fetcher(url, {
    method: body ? "POST" : "GET",
    ...(body ? { body } : {}),
    headers: { Accept: "text/html", ...(body ? { Referer: START } : {}) },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Catálogo certificado HTTP ${response.status}.`);
  if (!/text\/html/i.test(response.headers.get("content-type") || "")) {
    await response.body?.cancel().catch(() => {});
    throw new Error("HTML do catálogo certificado ausente.");
  }
  const bytes = await readSourceBytes(response, 5_000_000);
  return { bytes, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
}
function sectionForm(source: string) {
  const $ = load(source);
  const form = $("form")
    .filter((_, element) => {
      try {
        return (
          new URL($(element).attr("action") || "", START).pathname.replace(
            /;jsessionid=[^/;?]+/i,
            "",
          ) === "/imprensa/core/jornalList.action"
        );
      } catch {
        return false;
      }
    })
    .first();
  const selector = form
    .find('input[name="edicao.jornal"]')
    .filter((_, element) => /^DOU1$/i.test(clean($(element).parent().text())))
    .first();
  const codes = selector.attr("value");
  if (!codes || !/^\d+(?:,\d+)*$/.test(codes))
    throw new Error("Formulário oficial de leitura DOU1 não identificado.");
  const checkbox = form
    .find('input[name="__checkbox_edicao.jornal"]')
    .map((_, element) => $(element).attr("value") || "")
    .get();
  if (checkbox.some((value) => !/^\d+(?:,\d+)*$/.test(value)))
    throw new Error("Códigos oficiais de seção inválidos.");
  return { codes, checkbox };
}
function parseCatalog(source: string, date: string, allowedCodes: Set<string>) {
  const $ = load(source),
    editions: Edition[] = [];
  let incomplete = $("a[href]")
    .toArray()
    .some((element) => /(?:d-\d+-p=|\bpage=|\bpagina=)/i.test($(element).attr("href") || ""));
  const calendar = date.split("-").reverse().join("/");
  $("tr").each((_, element) => {
    const row = $(element),
      click = row.find("a[onclick]").first().attr("onclick") || "";
    if (!/visualiza\/index\.jsp/i.test(click)) return;
    try {
      const reference = click.match(/redirecionaSelect\(['"]([^'"]+)['"]\)/)?.[1];
      if (!reference) throw new Error();
      const url = new URL(reference, CATALOG),
        columns = row
          .children("td")
          .map((_, cell) => clean($(cell).text()))
          .get();
      const label = columns[0]?.normalize("NFD").replace(/\p{M}/gu, "");
      if (!/\bsecao\s+1\b/i.test(label || "")) return;
      const code = url.searchParams.get("jornal") || "",
        pages = Number(url.searchParams.get("totalArquivos"));
      const extra = label.match(/\bextra\s+([A-Z])\b/i)?.[1]?.toUpperCase();
      if (
        url.origin !== ORIGIN ||
        url.username ||
        url.password ||
        url.pathname !== "/imprensa/jsp/visualiza/index.jsp" ||
        !allowedCodes.has(code) ||
        !/^\d+$/.test(columns[1] || "") ||
        columns[2] !== calendar ||
        url.searchParams.get("data") !== calendar ||
        url.searchParams.get("pagina") !== "1" ||
        !Number.isSafeInteger(pages) ||
        pages < 1 ||
        pages > 10_000 ||
        String(pages) !== columns[3] ||
        (/\bextra\b/i.test(label) && !extra)
      )
        throw new Error();
      const edition = {
        date,
        code,
        edition: columns[1] + (extra ? `-${extra}` : ""),
        section: extra ? ("do1e" as const) : ("do1" as const),
        pages,
        nextPage: 1,
        retries: [],
      };
      const previous = editions.find((item) => key(item) === key(edition));
      if (previous && previous.pages !== pages) throw new Error();
      if (!previous) editions.push(edition);
    } catch {
      incomplete = true;
    }
  });
  const recognized =
    !!editions.length || /Nenhum registro encontrado para a pesquisa/i.test($.root().text());
  if (!recognized) incomplete = true;
  return { editions, incomplete, recognized };
}
function document(
  kind: MonitorSourceDocument["kind"],
  identity: unknown,
  url: string,
  now: string,
  bytes: Buffer,
  contentType: string,
  metadata: Record<string, unknown>,
): MonitorSourceDocument {
  return {
    id: sha(JSON.stringify(["dou-certified-v1", kind, identity])),
    kind,
    sourceUrl: url,
    capturedAt: now,
    contentType,
    contentSha256: sha(bytes),
    rawContentBase64: bytes.toString("base64"),
    metadata,
  };
}

/** Archives official pages and emits only individually bounded and identified act segments. */
export async function collectDouCertifiedEvidence(
  input: Input,
  fetcher: typeof fetch = fetch,
  limits: { maxPages?: number } = {},
) {
  if (!Number.isFinite(Date.parse(input.now)) || !input.days.every(validDay))
    throw new Error("Datas de coleta certificada inválidas.");
  let recovery: Recovery = { version: 1, editions: [], pendingCatalogDays: [] };
  if (input.checkpoint) {
    try {
      const saved = JSON.parse(input.checkpoint) as Recovery;
      if (
        saved.version !== 1 ||
        !Array.isArray(saved.editions) ||
        saved.editions.length > 20_000 ||
        !Array.isArray(saved.pendingCatalogDays) ||
        !saved.pendingCatalogDays.every(validDay) ||
        saved.editions.some(
          (e) =>
            !validDay(e.date) ||
            !/^\d{1,4}$/.test(e.code) ||
            !/^\d+(?:-[A-Z])?$/.test(e.edition) ||
            !["do1", "do1e"].includes(e.section) ||
            !Number.isSafeInteger(e.pages) ||
            e.pages < 1 ||
            e.pages > 10_000 ||
            !Number.isSafeInteger(e.nextPage) ||
            e.nextPage < 1 ||
            e.nextPage > e.pages + 1 ||
            !Array.isArray(e.retries) ||
            e.retries.some((p) => !Number.isSafeInteger(p) || p < 1 || p > e.pages),
        )
        || (saved.continuations !== undefined &&
          (!Array.isArray(saved.continuations) ||
            saved.continuations.length > 32 ||
            !saved.continuations.every(isPendingDouActContinuation)))
      )
        throw new Error();
      if (saved.actExtractionVersion !== undefined && saved.actExtractionVersion !== 1)
        throw new Error();
      for (const edition of saved.editions) {
        if (
          edition.section === "do1e"
            ? !/^\d+-[A-Z]$/.test(edition.edition)
            : !/^\d+$/.test(edition.edition)
        )
          throw new Error();
        if (
          edition.actPendingPages !== undefined &&
          (!Array.isArray(edition.actPendingPages) ||
            edition.actPendingPages.length > edition.pages ||
            edition.actPendingPages.some(
              (page) => !Number.isSafeInteger(page) || page < 1 || page > edition.pages,
            ))
        )
          throw new Error();
      }
      recovery = saved;
    } catch {
      throw new Error("Checkpoint certificado inválido; progresso anterior preservado.");
    }
  }
  const request = boundedSourceFetch(fetcher, 120, 120_000),
    documents: MonitorSourceDocument[] = [],
    events: MonitorEvent[] = [],
    pageResults: Array<{
      edition: Edition;
      page: number;
      url: string;
      sourceDocument: MonitorSourceDocument;
      parsed: ReturnType<typeof extractDouPageActs>;
    }> = [],
    warnings = new Set<string>();
  if (!recovery.actExtractionVersion) {
    // Earlier local checkpoints archived PDFs without extracting acts. Revisit without discarding editions.
    for (const edition of recovery.editions) {
      edition.nextPage = 1;
      edition.retries = [];
    }
    recovery.actExtractionVersion = 1;
  }
  const pendingDays = new Set([...recovery.pendingCatalogDays, ...input.days]);
  let form: ReturnType<typeof sectionForm> | undefined;
  if (pendingDays.size) {
    try {
      form = sectionForm((await html(START, request)).text);
    } catch (error) {
      warnings.add((error as Error).message);
    }
  }
  const currentDays = [...new Set(input.days)].sort().reverse();
  const historical = [...pendingDays].filter((day) => !currentDays.includes(day)).sort();
  const cursor = recovery.lastCatalogDay
    ? historical.findIndex((day) => day > recovery.lastCatalogDay!)
    : 0;
  const rotated =
    cursor > 0 ? [...historical.slice(cursor), ...historical.slice(0, cursor)] : historical;
  const retryDays = rotated.slice(0, 3);
  if (retryDays.length) recovery.lastCatalogDay = retryDays.at(-1);
  if (form)
    for (const date of [...currentDays, ...retryDays]) {
      try {
        const [year, month, day] = date.split("-");
        const body = new URLSearchParams({
          "edicao.jornal": form.codes,
          "edicao.jornal_hidden": form.codes,
          "edicao.txtPesquisa": "",
          "edicao.dtInicio": `${day}/${month}`,
          "edicao.dtFim": `${day}/${month}`,
          "edicao.ano": year,
          "edicao.fonetica": "null",
        });
        for (const codes of form.checkbox) body.append("__checkbox_edicao.jornal", codes);
        const response = await html(CATALOG, request, body),
          parsed = parseCatalog(response.text, date, new Set(form.codes.split(",")));
        for (const edition of parsed.editions) {
          const previous = recovery.editions.find((item) => key(item) === key(edition));
          if (!previous) recovery.editions.push(edition);
          else if (edition.pages < previous.pages) {
            parsed.incomplete = true;
            warnings.add(
              "Total de páginas diminuiu; edição anterior permanece pendente de reconciliação.",
            );
          } else previous.pages = edition.pages;
        }
        // Anonymous session IDs never enter persisted URLs or HTML documents.
        const redacted = /jsessionid|set-cookie/i.test(response.text);
        const publicMetadata = parsed.editions.map(({ date, code, edition, section, pages }) => ({
          date,
          code,
          edition,
          section,
          pages,
        }));
        const bytes = redacted ? Buffer.from(JSON.stringify(publicMetadata)) : response.bytes;
        if (parsed.recognized)
          documents.push(
            document(
              "edition-catalog",
              date,
              CATALOG,
              input.now,
              bytes,
              redacted ? "application/json" : "text/html",
              {
                date,
                editions: publicMetadata,
                complete: !parsed.incomplete,
                representation: redacted ? "normalized-public-metadata" : "original-html",
                responseSha256: sha(response.bytes),
              },
            ),
          );
        if (parsed.incomplete)
          warnings.add(
            "Catálogo certificado com paginação, continuidade ou metadados ainda não confirmados; data retida.",
          );
        else pendingDays.delete(date);
      } catch (error) {
        warnings.add((error as Error).message);
      }
    }
  recovery.pendingCatalogDays = [...pendingDays];
  const maxPages =
    Number.isSafeInteger(limits.maxPages) && limits.maxPages! > 0
      ? Math.min(64, limits.maxPages!)
      : 32;
  const editions = [...recovery.editions];
  const after = editions.findIndex((e) => key(e) === recovery.lastEdition);
  const order =
    after < 0 ? editions : [...editions.slice(after + 1), ...editions.slice(0, after + 1)];
  const work: Array<{ edition: Edition; page: number }> = [],
    selected = new Set<string>();
  for (let pass = 0; pass < maxPages && work.length < maxPages; pass++) {
    let added = false;
    for (const edition of order) {
      if (work.length >= maxPages) break;
      const retry = edition.retries.find((page) => !selected.has(`${key(edition)}:${page}`));
      const useRetry =
        retry !== undefined && (edition.nextPage > edition.pages || edition.retryTurn === true);
      const page = useRetry
        ? retry
        : edition.nextPage <= edition.pages
          ? edition.nextPage++
          : undefined;
      if (page === undefined) continue;
      edition.retryTurn = !useRetry;
      if (useRetry) edition.retries = edition.retries.filter((p) => p !== retry);
      selected.add(`${key(edition)}:${page}`);
      work.push({ edition, page });
      added = true;
      recovery.lastEdition = key(edition);
    }
    if (!added) break;
  }
  await mapLimit(work, 3, async ({ edition, page }) => {
    try {
      const url = new URL("/imprensa/servlet/INPDFViewer", ORIGIN);
      url.search = new URLSearchParams({
        captchafield: "firstAccess",
        data: edition.date.split("-").reverse().join("/"),
        jornal: edition.code,
        pagina: String(page),
      }).toString();
      const response = await request(url, {
        headers: { Accept: "application/pdf" },
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`Página certificada HTTP ${response.status}.`);
      const bytes = await readSourceBytes(response, 15_000_000);
      if (
        !/application\/pdf/i.test(response.headers.get("content-type") || "") ||
        bytes.subarray(0, 5).toString() !== "%PDF-"
      )
        throw new Error("Página certificada sem PDF válido.");
      const layout = await readDouPageLayout(bytes),
        text = layout.items.map((item) => item.text).join("\n");
      const expected =
        edition.code.padStart(4, "0") +
        edition.date.replaceAll("-", "") +
        String(page).padStart(5, "0");
      if (text.length > 2_000_000 || !new RegExp(`c[oó]digo\\s+${expected}(?!\\d)`, "i").test(text))
        throw new Error(
          "Identidade do PDF divergente: código impresso de jornal/data/página não confirmado.",
        );
      const parsed = extractDouPageActs(layout, {
        date: edition.date,
        journalCode: edition.code,
        section: edition.section,
        edition: edition.edition,
        page,
      });
      const sourceDocument = document(
        "edition-page",
        [edition.date, edition.code, page],
        url.href,
        input.now,
        bytes,
        "application/pdf",
        {
          date: edition.date,
          journalCode: edition.code,
          section: edition.section,
          edition: edition.edition,
          page,
          totalPages: edition.pages,
          identityVerification: "printed-page-code",
          actExtractionVersion: 1,
          actCoverageComplete: parsed.complete,
          identifiedActCount: parsed.acts.length,
          officialPublicationTimeKnown: false,
        },
      );
      documents.push(sourceDocument);
      edition.actPendingPages = [
        ...new Set([
          ...(edition.actPendingPages || []).filter((value) => value !== page),
          ...(!parsed.complete ? [page] : []),
        ]),
      ];
      pageResults.push({ edition, page, url: url.href, sourceDocument, parsed });
      for (const warning of parsed.warnings) warnings.add(warning);
    } catch (error) {
      edition.retries.push(page);
      warnings.add((error as Error).message);
    }
  });
  const eventByIdentity = new Map<string, MonitorEvent>();
  const upsertEvent = (event: MonitorEvent) => {
    const current = eventByIdentity.get(event.sourceEventId);
    const currentPayload = current?.rawPayload as { complete?: boolean } | undefined;
    const nextPayload = event.rawPayload as { complete?: boolean } | undefined;
    if (
      !current ||
      (currentPayload?.complete !== true &&
        (nextPayload?.complete === true || (event.body?.length || 0) > (current.body?.length || 0)))
    )
      eventByIdentity.set(event.sourceEventId, event);
  };
  const pendingContinuations = [...(recovery.continuations || [])];
  const removePending = (pending: PendingDouActContinuation) => {
    const index = pendingContinuations.findIndex(
      (item) =>
        item.event.sourceEventId === pending.event.sourceEventId &&
        item.date === pending.date &&
        item.edition === pending.edition &&
        item.page === pending.page &&
        item.columnIndex === pending.columnIndex,
    );
    if (index >= 0) pendingContinuations.splice(index, 1);
  };
  pageResults.sort(
    (a, b) =>
      key(a.edition).localeCompare(key(b.edition)) || a.page - b.page,
  );
  for (const pageResult of pageResults) {
    const { edition, page, url, sourceDocument, parsed } = pageResult;
    const waiting = pendingContinuations.filter(
      (item) =>
        item.date === edition.date &&
        item.edition === edition.edition &&
        item.journalCode === edition.code &&
        item.section === edition.section &&
        item.page + 1 === page,
    );
    for (const pending of waiting) {
      const leading = parsed.continuations.find((item) => item.columnIndex === 0);
      const result = advanceDouActContinuation(pending, {
        date: edition.date,
        edition: edition.edition,
        section: edition.section,
        journalCode: edition.code,
        page,
        columnIndex: 0,
        columnCount: parsed.continuations.length,
        pageHeight: parsed.pageHeight,
        printedPageVerified: true,
        documentId: sourceDocument.id,
        contentSha256: sourceDocument.contentSha256,
        sourceUrl: url,
        ...(leading ? { leading } : {}),
      });
      if (result.status === "unlinked") {
        warnings.add("Continuação do DOU sem fronteira e contexto suficientes; ato mantido parcial.");
        removePending(pending);
        upsertEvent(pending.event);
        continue;
      }
      removePending(pending);
      if (result.status === "closed") upsertEvent(result.event);
      else {
        upsertEvent(result.pending.event);
        pendingContinuations.push(result.pending);
      }
    }
    for (const act of parsed.acts) {
      const event: MonitorEvent = {
        sourceEventId: act.identity.id,
        subjectId: act.identity.id,
        kind: "publication",
        title: act.title,
        summary: act.summary,
        body: act.body,
        url,
        occurredOn: edition.date,
        rawPayload: {
          identity: act.identity,
          documentId: sourceDocument.id,
          journalCode: edition.code,
          page,
          columnIndex: act.columnIndex,
          columnCount: act.columnCount,
          bounds: act.bounds,
          complete: act.complete,
          hierarchyList: act.hierarchy,
        },
        evidence: {
          sourceUrl: url,
          capturedAt: input.now,
          contentSha256: sourceDocument.contentSha256,
          contentType: "application/pdf",
        },
        ...(act.warnings.length ? { coverageWarnings: act.warnings } : {}),
      };
      upsertEvent(event);
      if (!act.complete) {
        const candidate = beginDouActContinuation(event, {
          date: edition.date,
          edition: edition.edition,
          section: edition.section,
          journalCode: edition.code,
          page,
          columnIndex: act.columnIndex,
          columnCount: act.columnCount,
          pageHeight: parsed.pageHeight,
          printedPageVerified: true,
          documentId: sourceDocument.id,
          contentSha256: sourceDocument.contentSha256,
          sourceUrl: url,
        });
        if (candidate && !pendingContinuations.some((item) => item.page === page && item.columnIndex === act.columnIndex && item.edition === edition.edition && item.date === edition.date))
          pendingContinuations.push(candidate);
      }
    }
  }
  for (const pending of pendingContinuations) upsertEvent(pending.event);
  const boundedContinuations = pendingContinuations.slice(0, 32);
  if (boundedContinuations.length !== pendingContinuations.length)
    warnings.add("Limite de 32 continuidades pendentes atingido; segmentos excedentes permanecem parciais.");
  recovery.continuations = boundedContinuations;
  events.push(...eventByIdentity.values());
  const remainingPages = recovery.editions.reduce(
    (sum, e) => sum + Math.max(0, e.pages - e.nextPage + 1) + e.retries.length,
    0,
  );
  if (remainingPages)
    warnings.add(`${remainingPages} página(s) certificada(s) continuam na retomada.`);
  const pendingActPages = recovery.editions.reduce(
    (sum, e) => sum + (e.actPendingPages?.length || 0),
    0,
  );
  if (pendingActPages)
    warnings.add(
      `${pendingActPages} página(s) com layout ou continuidade de atos ainda pendentes de reconciliação.`,
    );
  warnings.add(
    "Identidades compostas dos atos são derivadas dos dados oficiais; catálogo e página não geram alertas próprios. Hora oficial das extras não comprovada.",
  );
  const checkpoint = JSON.stringify(recovery);
  if (Buffer.byteLength(checkpoint) > 50_000_000)
    throw new Error("Checkpoint certificado acima do orçamento; progresso anterior preservado.");
  return {
    events,
    documents,
    checkpoint,
    remainingPages,
    pendingActPages,
    warning: [...warnings].join(" "),
  };
}
