import { randomUUID } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import { capturePublicSourcePayload } from "./amendments-core";
import { createResearchSources } from "./legislative-official/official-source-runtime";
import { createOfficialSourceSearch } from "./legislative-official/official-source-search";

const runtime = createResearchSources();
export function legislativeSourceCatalog() {
  const service = createOfficialSourceSearch(runtime);
  try {
    return service.list();
  } finally {
    service.dispose();
  }
}
type Configuration = { sourceIds: string[]; terms: string[]; lookbackDays: number };
export function validateLegislativeSourceConfiguration(
  sourceIds: unknown,
  terms: unknown,
  lookbackDays: unknown,
): Configuration {
  const available = new Set(legislativeSourceCatalog().sources);
  if (
    !Array.isArray(sourceIds) ||
    !sourceIds.length ||
    sourceIds.length > available.size ||
    new Set(sourceIds).size !== sourceIds.length ||
    sourceIds.some((id) => !available.has(id)) ||
    !Array.isArray(terms) ||
    !terms.length ||
    terms.length > 50 ||
    terms.some(
      (term) =>
        typeof term !== "string" ||
        term.trim().length < 1 ||
        term.length > 100 ||
        /[\u0000-\u001f\u007f]/.test(term),
    ) ||
    !Number.isInteger(lookbackDays) ||
    Number(lookbackDays) < 1 ||
    Number(lookbackDays) > 32
  )
    throw new HttpsError(
      "invalid-argument",
      "Selecione fontes válidas, até 50 expressões de 100 caracteres e um recorte de 1 a 32 dias.",
    );
  return {
    sourceIds,
    terms: [...new Set(terms.map((term) => term.trim()))],
    lookbackDays: Number(lookbackDays),
  };
}

/** Bounded recurrence over the same collectors used by interactive official research. */
export async function collectConfiguredLegislativeSources(
  config: Configuration,
  options: {
    now?: string;
    range?: { start: string; end: string };
    maxBatches?: number;
    maxRows?: number;
    maxElapsedMs?: number;
    service?: ReturnType<typeof createOfficialSourceSearch>;
    runtime?: Parameters<typeof createOfficialSourceSearch>[0];
  } = {},
) {
  const now = options.now ?? new Date().toISOString();
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
  const end = options.range?.end ?? day.format(new Date(now));
  const start = options.range?.start ?? new Date(Date.parse(end + "T12:00:00Z") - (config.lookbackDays - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  const deadline = Date.now() + (options.maxElapsedMs ?? 420000);
  let bytes = 0,
    batches = 0;
  const service =
    options.service ??
    createOfficialSourceSearch({
      ...(options.runtime ?? runtime),
      onRead(sourceId, response) {
        const payload = JSON.stringify({
          sourceId,
          status: response.status,
          checkedAt: new Date().toISOString(),
          readProgress: response.readProgress ?? null,
          error: response.error ?? null,
          events: response.events ?? [],
        });
        bytes += Buffer.byteLength(payload, "utf8");
        if (bytes > 3 * 1024 * 1024)
          throw new HttpsError(
            "resource-exhausted",
            "Evidência bruta do monitor acima do limite. Reduza as fontes ou o período.",
          );
        capturePublicSourcePayload("urn:mandato:legislative-source:" + sourceId, payload);
      },
    });
  const deadlineTimer = setTimeout(() => service.dispose(), Math.max(1, deadline - Date.now()));
  const owner = "scheduled:" + randomUUID();
  const rows: any[] = [],
    sources: any[] = [];
  const maxRows = options.maxRows ?? 200;
  try {
    for (const sourceId of config.sourceIds) {
      const queryId = randomUUID();
      const found = new Map<string, any>();
      let cursor: string | undefined,
        status = "partial",
        error = "",
        warning = "";
      try {
        do {
          if (++batches > (options.maxBatches ?? 64) || Date.now() >= deadline) {
            warning = "Limite de leitura atingido. Reduza o período ou as fontes.";
            break;
          }
          const result = await service.query(owner, {
            sourceId,
            queryId,
            ...(cursor ? { cursor } : {}),
            start,
            end,
            terms: config.terms,
          });
          for (const row of result.rows) {
            if (
              row.kind === "document-excerpt" ||
              row.issuerConfirmation === "unconfirmed" ||
              row.matchingRepresentation === "previous"
            )
              continue;
            found.set(row.id, row);
          }
          status = result.status;
          error = result.error ?? "";
          warning = result.warning ?? "";
          cursor = result.canContinue && result.cursor ? result.cursor : undefined;
          if (result.retryAfterMs && cursor) {
            status = "partial";
            warning = "A fonte pediu espera. A comparação será retomada em uma nova consulta.";
            break;
          }
          if (found.size > 100 || rows.length + found.size > maxRows) {
            status = "partial";
            warning = "Limite de registros do monitor atingido. Refine os termos ou o período.";
            break;
          }
        } while (cursor);
      } catch (cause) {
        const limited = cause instanceof HttpsError && cause.code === 'resource-exhausted';
        const expired = Date.now() >= deadline;
        status = limited || expired ? "partial" : "error";
        error = limited ? cause.message : expired ? 'Tempo limite da leitura atingido. Reduza o período ou as fontes; a cobertura permanece parcial.' : cause instanceof HttpsError ? cause.message : "Fonte indisponível.";
      } finally {
        await service.close(owner, queryId).catch(() => undefined);
      }
      if (cursor) status = status === "error" ? "error" : "partial";
      const capacity = Math.max(0, Math.min(100, maxRows - rows.length));
      if (found.size > capacity) status = "partial";
      for (const row of [...found.values()].slice(0, capacity))
        rows.push({
          id: row.id,
          source: sourceId,
          kind: row.kind,
          title: row.title.slice(0, 300),
          summary: row.summary.slice(0, 4000),
          status: row.officialStatus || "Confira a situação na fonte oficial",
          url: row.url,
          ...(row.date ? {date: row.date} : {}),
          ...(row.officialOrgan ? {organ: row.officialOrgan} : {}),
          contentSha256: row.contentSha256,
          bodySha256: row.bodySha256,
          capturedAt: row.capturedAt ?? now,
          matchedTerms: row.matchedTerms,
        });
      sources.push({
        source: sourceId,
        status,
        message: error || warning || "Recorte consultado.",
      });
    }
    return {
      topic: config.terms.join("; "),
      checkedAt: now,
      rows,
      sources,
      limits:
        "Consulta por expressões no recorte selecionado. A primeira leitura completa estabelece a baseline; falhas e cobertura parcial não confirmam ausência nem geram comparação completa.",
    };
  } finally {
    clearTimeout(deadlineTimer);
    service.dispose();
  }
}
