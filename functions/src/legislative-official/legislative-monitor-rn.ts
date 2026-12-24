import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceDocument,
  type MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  collectionWindowEnd,
  finishSourceRecovery,
  openSourceRecovery,
  readSourceBytes,
  type SourceRecovery,
  type SourceRecoveryTask,
} from "./legislative-monitor-recovery";

type Input = Parameters<MonitorSource["collect"]>[0];
type Row = Record<string, any>;
type TaskKind = "proposal" | "movements" | "documents" | "document";
type TaskSeed = {
  kind: TaskKind;
  processId: string;
  annualYear: string;
  documentId?: string;
  title?: string;
  public?: boolean;
  confidential?: boolean;
};
type Limits = { maxItems?: number; maxPages?: number; maxDocuments?: number; maxRequests?: number };
type Capture = { bytes: Buffer; contentType: string };
type RecoveryWithYear = SourceRecovery & { annualYear?: string };
const API = "https://api-transparencialegislativa.al.rn.leg.br/elegis-api-transp-legislativa";
const MAX_BYTES = 15_000_000;
const MAX_PENDING = 50_000;
const PAGE_SIZE = 100;
const id = (value: unknown): string | undefined =>
  /^(?:[1-9]\d{0,17})$/.test(String(value ?? "")) ? String(value) : undefined;
const text = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const eventIdFor = (values: string[]) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex");
const limit = (value: number | undefined, fallback: number) =>
  Number.isFinite(value) ? Math.max(1, Math.floor(value!)) : fallback;

function annualYear(input: Input): string {
  const now = new Date(collectionWindowEnd(input));
  if (!Number.isFinite(now.getTime())) throw Error("Relógio de coleta RN inválido.");
  return new Intl.DateTimeFormat("en", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(
    now,
  );
}

function officialDate(
  value: unknown,
  warnings: Set<string>,
): Pick<MonitorEvent, "occurredAt" | "occurredOn"> {
  const raw = text(value);
  const day = raw.slice(0, 10);
  const calendar =
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(`${day}T00:00:00Z`)) &&
    new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
  if (calendar && raw === day) {
    warnings.add("Data oficial sem hora; a precisão diária foi preservada.");
    return { occurredOn: day };
  }
  if (
    calendar &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(
      raw,
    ) &&
    Number.isFinite(Date.parse(raw))
  ) {
    return { occurredAt: new Date(raw).toISOString() };
  }
  warnings.add(
    "Evento sem data oficial válida; horário de observação não substitui a data do evento.",
  );
  return {};
}

async function read(url: string, fetcher: typeof fetch): Promise<Capture> {
  const response = await fetcher(url, {
    headers: { Accept: "application/json,application/pdf,text/html,text/plain" },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return {
    bytes: await readSourceBytes(response, MAX_BYTES),
    contentType: response.headers.get("content-type") || "application/octet-stream",
  };
}

function parseJson(capture: Capture): any {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(capture.bytes));
}

async function json(url: string, fetcher: typeof fetch): Promise<any> {
  return parseJson(await read(url, fetcher));
}

function taskId(seed: TaskSeed): string {
  return seed.kind === "document"
    ? `document:${seed.processId}:${seed.documentId}`
    : `${seed.kind}:${seed.processId}`;
}

function enqueue(recovery: SourceRecovery, seed: TaskSeed): void {
  const key = taskId(seed);
  const existing = recovery.pending.findIndex((task) => task.id === key);
  const task: SourceRecoveryTask = {
    id: key,
    seed,
    progress: existing >= 0 ? recovery.pending[existing].progress : {},
  };
  if (existing >= 0) recovery.pending[existing] = task;
  else if (recovery.pending.length < MAX_PENDING) recovery.pending.push(task);
  else throw new Error("Fila RN atingiu o orçamento; processo permanece na página de retomada.");
}

function chooseTasks(pending: SourceRecoveryTask[], maxItems: number, maxDocuments: number) {
  const selected: SourceRecoveryTask[] = [],
    deferred: SourceRecoveryTask[] = [];
  let documents = 0;
  for (const task of pending) {
    if (
      selected.length >= maxItems ||
      (task.seed.kind === "document" && documents >= maxDocuments)
    ) {
      deferred.push(task);
      continue;
    }
    selected.push(task);
    if (task.seed.kind === "document") documents++;
  }
  return { selected, deferred };
}

function extractDocumentText(bytes: Buffer, contentType: string): Promise<string> {
  if (/pdf/i.test(contentType) || bytes.subarray(0, 5).toString("ascii") === "%PDF-")
    return extractPdfText(bytes);
  const charset = /charset=["']?([^\s;"']+)/i.exec(contentType)?.[1] || "utf-8";
  const decoded = new TextDecoder(charset, { fatal: true }).decode(bytes);
  if (/^text\/html\b|^application\/xhtml\+xml\b/i.test(contentType)) {
    const $ = load(decoded);
    $("script,style,noscript,template").remove();
    return Promise.resolve($("body").text().replace(/\s+/g, " ").trim());
  }
  if (/^text\/plain\b/i.test(contentType)) return Promise.resolve(decoded.trim());
  return Promise.resolve("");
}

async function extractPdfText(bytes: Buffer): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    return (await parser.getText()).pages
      .map((page) => page.text)
      .join("\n")
      .trim();
  } finally {
    await parser.destroy();
  }
}

function storedSourceCheckpoint(input: Input): boolean {
  const checkpoint = input.state?.sourceCheckpoint;
  if (!checkpoint?.trim().startsWith("{")) return false;
  try {
    const saved = JSON.parse(checkpoint) as SourceRecovery;
    return (
      saved.source === "rn" &&
      saved.version === 1 &&
      saved.listingComplete &&
      Array.isArray(saved.pending) &&
      saved.pending.length > 0
    );
  } catch {
    return false;
  }
}

/** Annual enumeration is resumed page by page; process, movement and public-document work has its own fair queue. */
export async function collectRnSource(
  input: Input,
  fetcher: typeof fetch = fetch,
  limits: Limits = {},
): Promise<MonitorSourceResponse> {
  let annual: string;
  let recovery: RecoveryWithYear;
  const warnings = new Set<string>();
  const events: MonitorEvent[] = [];
  const documents: MonitorSourceDocument[] = [];
  const boundedFetch = boundedSourceFetch(fetcher, limits.maxRequests);
  const drainingQueue = storedSourceCheckpoint(input);

  try {
    annual = annualYear(input);
    recovery = openSourceRecovery("rn", input) as RecoveryWithYear;
    if (drainingQueue) recovery.listingComplete = true;
    if (recovery.page > 0) {
      if (!/^\d{4}$/.test(recovery.annualYear || ""))
        throw Error("Ano congelado do checkpoint inválido.");
      annual = recovery.annualYear!;
    }
    recovery.annualYear = annual;
  } catch {
    return {
      status: "error",
      events: [],
      error: "Checkpoint ou relógio da fonte RN inválido; pendências preservadas.",
    };
  }

  warnings.add(
    `Consulta anual limitada ao ano ${annual}; movimentos de processos de anos anteriores fora dessa janela não têm descoberta comprovada.`,
  );
  let pagesFetched = 0;
  try {
    while (!recovery.listingComplete && pagesFetched < limit(limits.maxPages, 5)) {
      const page = recovery.page;
      const query = new URLSearchParams({
        pagina: String(page),
        tamanhoPagina: String(PAGE_SIZE),
        ano: annual,
      });
      const data = await json(`${API}/processo?${query}`, boundedFetch);
      if (
        !Array.isArray(data?.dados) ||
        !Number.isSafeInteger(data.total) ||
        data.total < data.dados.length
      )
        throw Error("Formato de listagem RN inesperado.");
      if (
        recovery.expectedTotal !== undefined &&
        recovery.expectedTotal !== data.total &&
        page > 0
      ) {
        recovery.expectedTotal = data.total;
        recovery.page = 0;
        recovery.seen = [];
        warnings.add(
          "Total da listagem RN mudou durante a paginação; retomada reiniciada desde a primeira página.",
        );
        break;
      }
      recovery.expectedTotal = data.total;
      const found: string[] = [];
      for (const row of data.dados) {
        const processId = id(row?.id);
        if (!processId) throw Error("Identificador de processo RN inválido.");
        found.push(processId);
      }
      const known = new Set(recovery.seen);
      const novel = [...new Set(found)].filter((processId) => !known.has(processId));
      const newTasks = novel.filter(
        (processId) => !recovery.pending.some((task) => task.id === `proposal:${processId}`),
      );
      if (recovery.pending.length + newTasks.length > MAX_PENDING) {
        warnings.add(
          "Fila RN atingiu o limite persistente; a página atual será retomada após a fila abrir espaço.",
        );
        recovery.page = page;
        break;
      }
      let added = 0;
      for (const processId of novel) {
        enqueue(recovery, { kind: "proposal", processId, annualYear: annual });
        known.add(processId);
        recovery.seen.push(processId);
        added++;
      }
      if (recovery.seen.length >= data.total) {
        recovery.listingComplete = true;
        recovery.page = page + 1;
        pagesFetched++;
        break;
      }
      if (!found.length || !added) {
        warnings.add(
          "Paginação RN repetida ou terminou antes do total publicado; a página atual permanece para nova tentativa.",
        );
        recovery.page = page;
        break;
      }
      recovery.page = page + 1;
      pagesFetched++;
    }
  } catch {
    if (!recovery.seen.length && !recovery.pending.length)
      return {
        status: "error",
        events: [],
        error: "Listagem oficial RN indisponível, malformada ou com identificador inválido.",
      };
    warnings.add("Paginação RN interrompida; página e tarefas confirmadas foram preservadas.");
  }
  if (!recovery.listingComplete && !drainingQueue && pagesFetched >= limit(limits.maxPages, 5))
    warnings.add(
      `Limite de ${limit(limits.maxPages, 5)} páginas por execução; a próxima página ficou no checkpoint.`,
    );

  const { selected, deferred } = chooseTasks(
    recovery.pending,
    limit(limits.maxItems, 100),
    limit(limits.maxDocuments, 10),
  );
  const detailCache = new Map<string, Promise<{ capture: Capture; detail: Row }>>();
  const movementCache = new Map<string, Promise<{ capture: Capture; movements: Row[] }>>();
  const processDetail = (processId: string) => {
    let pending = detailCache.get(processId);
    if (!pending) {
      pending = (async () => {
        const capture = await read(`${API}/processo/${processId}`, boundedFetch);
        const detail = parseJson(capture);
        if (!detail || id(detail.id) !== processId) throw Error("Processo divergente.");
        return { capture, detail };
      })();
      detailCache.set(processId, pending);
    }
    return pending;
  };
  const processMovements = (processId: string) => {
    let pending = movementCache.get(processId);
    if (!pending) {
      pending = (async () => {
        const capture = await read(`${API}/processo/${processId}/tramitacao`, boundedFetch);
        const movements = parseJson(capture);
        if (!Array.isArray(movements)) throw Error("Tramitações inesperadas.");
        return { capture, movements };
      })();
      movementCache.set(processId, pending);
    }
    return pending;
  };
  const processed = await mapLimit(selected, 4, async (task) => {
    const seed = task.seed as TaskSeed;
    const processId = id(seed.processId);
    if (!processId) return { events: [], documents: [], tasks: [], retry: false };
    try {
      if (seed.kind === "proposal") {
        const sourceUrl = `${API}/processo/${processId}`;
        const { capture, detail } = await processDetail(processId);
        const propositura = detail.propositura;
        const title =
          text(propositura?.tipo?.sigla) && id(propositura?.numero) && id(propositura?.ano)
            ? `${text(propositura.tipo.sigla)} ${propositura.numero}/${propositura.ano}`
            : `Processo ${processId}`;
        const common = {
          subjectId: processId,
          title,
          summary: text(detail.ementa),
          body: "",
          url: sourceUrl,
          evidence: {
            sourceUrl,
            capturedAt: input.now,
            contentType: capture.contentType,
            contentSha256: digest(capture.bytes),
          },
          rawPayload: { sourceUrl, processId, detail },
        };
        const tasks: TaskSeed[] = [
          { kind: "movements", processId, annualYear: seed.annualYear, title },
          { kind: "documents", processId, annualYear: seed.annualYear, title },
        ];
        return {
          events: [
            {
              ...common,
              sourceEventId: `proposal:${processId}`,
              kind: "proposal",
              ...officialDate(detail.dataEntrada, warnings),
            } as MonitorEvent,
          ],
          documents: [],
          tasks,
          retry: false,
        };
      }

      const title = seed.title || `Processo ${processId}`;
      if (seed.kind === "movements") {
        const sourceUrl = `${API}/processo/${processId}/tramitacao`;
        const { capture, movements } = await processMovements(processId);
        const seen = new Set<string>();
        const movementEvents: MonitorEvent[] = [];
        for (const movement of movements) {
          const movementId = id(movement?.id);
          if (!movementId) {
            warnings.add("Movimento RN sem identificador oficial válido não foi emitido.");
            continue;
          }
          if (seen.has(movementId)) continue;
          seen.add(movementId);
          movementEvents.push({
            subjectId: processId,
            title,
            summary: "",
            body: "",
            sourceEventId: `movement:${movementId}`,
            kind: "movement",
            url: sourceUrl,
            content: [
              text(movement.observacao),
              text(movement.situacaoProcesso?.nome),
              text(movement.origem?.setor?.nome),
            ]
              .filter(Boolean)
              .join("\n"),
            evidence: {
              sourceUrl,
              capturedAt: input.now,
              contentType: capture.contentType,
              contentSha256: digest(capture.bytes),
            },
            ...officialDate(movement.origem?.data, warnings),
            rawPayload: { sourceUrl, processId, movement },
          });
        }
        return { events: movementEvents, documents: [], tasks: [], retry: false };
      }

      if (seed.kind === "documents") {
        const sourceUrl = `${API}/processo/${processId}/documentos`;
        const listing = await json(sourceUrl, boundedFetch);
        if (
          !Array.isArray(listing?.dados) ||
          !Number.isSafeInteger(listing.total) ||
          listing.total < listing.dados.length
        )
          throw Error("Formato documental inesperado.");
        if (listing.total > listing.dados.length)
          warnings.add(
            `RN processo ${processId}: a origem publicou ${listing.total} documentos, mas enumerou ${listing.dados.length}; enumeração da resposta parcial.`,
          );
        const seen = new Set<string>();
        const tasks: TaskSeed[] = [];
        for (const row of listing.dados) {
          const document = row?.documento;
          const documentId = id(document?.id);
          if (!documentId || document?.publico !== true || document?.sigiloso !== false) {
            warnings.add(
              "Documento não público, sigiloso, sem flags confirmadas ou sem identificador válido não foi baixado.",
            );
            continue;
          }
          if (seen.has(documentId)) continue;
          seen.add(documentId);
          tasks.push({
            kind: "document",
            processId,
            annualYear: seed.annualYear,
            documentId,
            title,
            public: true,
            confidential: false,
          });
        }
        return { events: [], documents: [], tasks, retry: listing.total > listing.dados.length };
      }

      if (seed.kind === "document") {
        const documentId = id(seed.documentId);
        if (!documentId || seed.public !== true || seed.confidential !== false)
          throw Error("Identificador ou flags de publicidade documental RN inválidos.");
        const sourceUrl = `${API}/documento/${documentId}/conteudo`;
        const capture = await read(sourceUrl, boundedFetch);
        const contentSha256 = digest(capture.bytes);
        const sourceDocumentId = eventIdFor(["rn", processId, documentId]);
        const sourceDocument: MonitorSourceDocument = {
          id: sourceDocumentId,
          kind: "act-attachment",
          sourceUrl,
          capturedAt: input.now,
          contentType: capture.contentType,
          contentSha256,
          rawContentBase64: capture.bytes.toString("base64"),
          metadata: { processId, documentId, public: true, confidential: false },
        };
        let body = "";
        try {
          body = await extractDocumentText(capture.bytes, capture.contentType);
        } catch {
          warnings.add(
            `Documento público RN ${documentId} com texto ilegível; bytes e hash preservados.`,
          );
        }
        if (!body) {
          if (
            !/pdf/i.test(capture.contentType) &&
            capture.bytes.subarray(0, 5).toString("ascii") !== "%PDF-" &&
            !/^text\/(?:html|plain)\b|^application\/xhtml\+xml\b/i.test(capture.contentType)
          ) {
            warnings.add(
              `Formato do documento público RN ${documentId} não suporta extração de texto; bytes e hash preservados.`,
            );
          } else
            warnings.add(
              `Documento público RN ${documentId} sem texto extraível; evidência bruta preservada.`,
            );
          return { events: [], documents: [sourceDocument], tasks: [], retry: true };
        }
        const processUrl = `${API}/processo/${processId}`;
        let detail: Row;
        try {
          ({ detail } = await processDetail(processId));
        } catch {
          warnings.add(
            `Detalhe RN do processo ${processId} indisponível; inteiro teor bruto preservado sem associação textual.`,
          );
          return { events: [], documents: [sourceDocument], tasks: [], retry: true };
        }
        if (!detail || id(detail.id) !== processId) {
          warnings.add(
            `Identidade do processo RN ${processId} divergiu; inteiro teor bruto preservado sem associação textual.`,
          );
          return { events: [], documents: [sourceDocument], tasks: [], retry: true };
        }
        const propositura = detail.propositura;
        const processTitle =
          text(propositura?.tipo?.sigla) && id(propositura?.numero) && id(propositura?.ano)
            ? `${text(propositura.tipo.sigla)} ${propositura.numero}/${propositura.ano}`
            : `Processo ${processId}`;
        const documentEvidence = {
          sourceUrl,
          capturedAt: input.now,
          contentType: capture.contentType,
          contentSha256,
        };
        const processRaw = {
          sourceUrl: processUrl,
          processId,
          detail,
          bodyDerivedFrom: "act-attachment",
          documentId,
          sourceDocumentId,
          documentSha256: contentSha256,
        };
        const enriched: MonitorEvent[] = [
          {
            subjectId: processId,
            title: processTitle,
            summary: text(detail.ementa),
            body,
            url: processUrl,
            sourceEventId: `proposal:${processId}`,
            kind: "proposal",
            evidence: documentEvidence,
            ...officialDate(detail.dataEntrada, warnings),
            rawPayload: processRaw,
          },
        ];
        let retry = false;
        const movementUrl = `${processUrl}/tramitacao`;
        try {
          const { movements } = await processMovements(processId);
          const seen = new Set<string>();
          for (const movement of movements) {
            const movementId = id(movement?.id);
            if (!movementId) {
              warnings.add("Movimento RN sem identificador oficial válido não foi emitido.");
              continue;
            }
            if (seen.has(movementId)) continue;
            seen.add(movementId);
            enriched.push({
              subjectId: processId,
              title: processTitle,
              summary: text(detail.ementa),
              body,
              sourceEventId: `movement:${movementId}`,
              kind: "movement",
              url: movementUrl,
              content: [
                text(movement.observacao),
                text(movement.situacaoProcesso?.nome),
                text(movement.origem?.setor?.nome),
              ]
                .filter(Boolean)
                .join("\n"),
              evidence: documentEvidence,
              ...officialDate(movement.origem?.data, warnings),
              rawPayload: {
                sourceUrl: movementUrl,
                processId,
                movement,
                bodyDerivedFrom: "act-attachment",
                documentId,
                sourceDocumentId,
                documentSha256: contentSha256,
              },
            });
          }
        } catch {
          warnings.add(
            `Movimentações RN do processo ${processId} indisponíveis; enriquecimento do documento permanece na fila.`,
          );
          retry = true;
        }
        return { events: enriched, documents: [sourceDocument], tasks: [], retry };
      }
      return { events: [], documents: [], tasks: [], retry: false };
    } catch {
      const kind = seed.kind;
      warnings.add(
        kind === "document"
          ? `Documento público RN ${seed.documentId} indisponível ou ilegível; tarefa preservada.`
          : `${kind === "proposal" ? "Detalhe" : kind === "movements" ? "Movimentações" : "Lista documental"} RN indisponível ou divergente; tarefa preservada.`,
      );
      return { events: [], documents: [], tasks: [], retry: true };
    }
  });

  const retrying: SourceRecoveryTask[] = [];
  const taskBatches: Array<{ original: SourceRecoveryTask; seeds: TaskSeed[] }> = [];
  for (const [index, result] of processed.entries()) {
    events.push(...result.events);
    documents.push(...result.documents);
    if (result.retry) retrying.push(selected[index]);
    if (result.tasks.length) taskBatches.push({ original: selected[index], seeds: result.tasks });
  }
  const queued: SourceRecoveryTask[] = [];
  const queuedIds = new Set([...deferred, ...retrying].map((task) => task.id));
  const reservedParents = new Set(
    taskBatches
      .filter((batch) => !retrying.some((task) => task.id === batch.original.id))
      .map((batch) => batch.original.id),
  );
  let queueCapacity = MAX_PENDING - deferred.length - retrying.length - reservedParents.size;
  for (const batch of taskBatches) {
    if (reservedParents.delete(batch.original.id)) queueCapacity++;
    const batchSeeds = [
      ...new Map(batch.seeds.map((seed) => [taskId(seed), seed])).values(),
    ].filter((seed) => !queuedIds.has(taskId(seed)));
    if (batchSeeds.length > queueCapacity) {
      if (!retrying.some((task) => task.id === batch.original.id)) {
        retrying.push(batch.original);
        queueCapacity--;
      }
      warnings.add(
        "Fila RN cheia; a tarefa que descobriu novos trabalhos será retomada quando houver capacidade.",
      );
      continue;
    }
    for (const seed of batchSeeds) {
      const key = taskId(seed);
      queuedIds.add(key);
      queued.push({ id: key, seed, progress: {} });
    }
    queueCapacity -= batchSeeds.length;
  }
  recovery.pending = [...deferred, ...queued, ...retrying];
  if (
    deferred.some((task) => task.seed.kind === "document") &&
    selected.filter((task) => task.seed.kind === "document").length >=
      limit(limits.maxDocuments, 10)
  ) {
    warnings.add(
      `Limite de ${limit(limits.maxDocuments, 10)} documentos públicos por execução; os restantes permanecem na fila.`,
    );
  }
  if (recovery.pending.length)
    warnings.add(`${recovery.pending.length} tarefa(s) RN permanecem para a próxima execução.`);
  if (
    !events.length &&
    !documents.length &&
    !recovery.listingComplete &&
    recovery.page === 0 &&
    !recovery.pending.length &&
    warnings.size === 1
  )
    warnings.add("Nenhum registro novo foi observado nesta execução.");

  const coverageWarnings = [...warnings];
  const unique = new Map<string, MonitorEvent>();
  for (const event of events) {
    const key = `${event.subjectId}:${event.sourceEventId}`;
    const previous = unique.get(key);
    if (!previous) {
      unique.set(key, event);
      continue;
    }
    const previousPayload =
      previous.rawPayload && typeof previous.rawPayload === "object"
        ? (previous.rawPayload as Record<string, any>)
        : {};
    const nextPayload =
      event.rawPayload && typeof event.rawPayload === "object"
        ? (event.rawPayload as Record<string, any>)
        : {};
    const references = [previousPayload, nextPayload].flatMap((payload) => [
      ...(payload.sourceDocumentId
        ? [
            {
              documentId: payload.documentId,
              sourceDocumentId: payload.sourceDocumentId,
              contentSha256: payload.documentSha256,
            },
          ]
        : []),
      ...(Array.isArray(payload.relatedDocuments) ? payload.relatedDocuments : []),
    ]);
    unique.set(key, {
      ...previous,
      body: [...new Set([previous.body, event.body].filter((body): body is string => !!body))].join(
        "\n\n—\n\n",
      ),
      rawPayload: {
        ...previousPayload,
        relatedDocuments: [
          ...new Map(
            references.map((reference) => [reference.sourceDocumentId, reference]),
          ).values(),
        ],
      },
    });
  }
  return {
    status: "partial",
    events: [...unique.values()].map((event) => ({ ...event, coverageWarnings })),
    ...(documents.length ? { documents } : {}),
    sourceCheckpoint: finishSourceRecovery(recovery),
    warning: coverageWarnings.join(" "),
  };
}

export const rnMonitorSource: MonitorSource = { id: "rn", collect: collectRnSource };
