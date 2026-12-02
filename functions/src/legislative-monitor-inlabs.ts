import { createHash } from "node:crypto";
import {
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
  type MonitorSourceState,
} from "./legislative-monitor-core";
import { auditDouXmlArchive, parseInlabsIndex } from "./legislative-monitor-dou-archive";
import { collectDouCertifiedEvidence } from "./legislative-monitor-dou-certified";
import { buildDouActIdentity } from "./legislative-monitor-dou-identity";
import { finishSourceRecovery, openSourceDays } from "./legislative-monitor-recovery";
import { InlabsAccessError, type InlabsArchive, type InlabsClient, type InlabsIndex, type InlabsSection } from "./inlabs-client";

type CollectInput = Parameters<MonitorSource["collect"]>[0];

const SECTIONS: InlabsSection[] = ["DO1", "DO1E"];
const RECORTE_WARNING =
  "Recorte federal vigente: medidas provisórias; decretos com ementa regulamentadora; portarias do Ministério da Saúde com ação normativa e referência ao SUS no corpo; portarias do Ministério do Planejamento e Orçamento sobre programação orçamentária/financeira, alterações orçamentárias ou créditos. Publicações e temas fora desses critérios podem não aparecer; ausência de resultado não comprova cobertura integral.";
const COMPOSITE_CHECKPOINT_KIND = "dou-inlabs-certified-v1";
const validHash = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const canonicalArchiveUrl = (date: string, section: InlabsSection) => {
  const url = new URL("https://inlabs.in.gov.br/index.php");
  url.searchParams.set("p", date);
  url.searchParams.set("dl", `${date}-${section}.zip`);
  return url.href;
};
const parsedCaptureTime = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));

type CertifiedResult = Awaited<ReturnType<typeof collectDouCertifiedEvidence>>;
type CertifiedInput = { now: string; days: string[]; checkpoint?: string };
type InlabsSourceOptions = {
  fetcher?: typeof fetch;
  collectCertified?: (input: CertifiedInput) => Promise<CertifiedResult>;
};

function splitCheckpoint(value: unknown): { inlabs?: string; certified?: string } {
  if (typeof value !== "string" || !value.trim().startsWith("{"))
    return { ...(typeof value === "string" && value ? { inlabs: value } : {}) };
  try {
    const parsed = JSON.parse(value);
    if (parsed?.kind !== COMPOSITE_CHECKPOINT_KIND) return { inlabs: value };
    if (parsed.version !== 1 || typeof parsed.inlabs !== "string" || typeof parsed.certified !== "string")
      throw new Error();
    return {
      ...(parsed.inlabs ? { inlabs: parsed.inlabs } : {}),
      ...(parsed.certified ? { certified: parsed.certified } : {}),
    };
  } catch {
    throw new Error("Checkpoint composto DOU inválido; progresso anterior preservado.");
  }
}

function joinCheckpoint(inlabs: string, certified: string): string {
  if (!inlabs && !certified) return "";
  const value = JSON.stringify({ kind: COMPOSITE_CHECKPOINT_KIND, version: 1, inlabs, certified });
  if (Buffer.byteLength(value, "utf8") > 50_000_000)
    throw new Error("Checkpoint combinado DOU excede o orçamento; progresso anterior preservado.");
  return value;
}

function validateArchive(archive: InlabsArchive, date: string, section: InlabsSection) {
  if (!archive || archive.date !== date || archive.section !== section ||
      archive.url !== canonicalArchiveUrl(date, section) || !validHash(archive.contentSha256) ||
      !parsedCaptureTime(archive.capturedAt) || !(archive.bytes instanceof Uint8Array))
    throw new Error("Contrato do arquivo INLABS inválido.");
  const hash = createHash("sha256").update(archive.bytes).digest("hex");
  if (hash !== archive.contentSha256) throw new Error("Integridade do arquivo INLABS divergente.");
}

function validateIndex(index: InlabsIndex, date: string) {
  const expected = new URL("https://inlabs.in.gov.br/index.php");
  expected.searchParams.set("p", date);
  if (!index || index.date !== date || index.url !== expected.href || !validHash(index.contentSha256) ||
      !parsedCaptureTime(index.capturedAt) || !(index.bytes instanceof Uint8Array) ||
      !["text/html", "application/xhtml+xml"].includes(index.contentType))
    throw new Error("Contrato do índice INLABS inválido.");
  if (createHash("sha256").update(index.bytes).digest("hex") !== index.contentSha256)
    throw new Error("Integridade do índice INLABS divergente.");
}

function eventFromRecord(
  record: ReturnType<typeof auditDouXmlArchive>["records"][number],
  archive: InlabsArchive,
  archiveSha256: string,
  relatedRecords: ReturnType<typeof auditDouXmlArchive>["records"] = [],
): MonitorEvent | undefined {
  if (!record.scope || !record.title || !record.hierarchy?.length) return undefined;
  const identity = buildDouActIdentity({
    title: record.title,
    date: record.occurredOn,
    edition: record.edition,
    section: record.section.toLowerCase(),
    hierarchy: record.hierarchy,
  });
  if (!identity) return undefined;
  const id = identity.id;
  return {
    sourceEventId: id,
    subjectId: id,
    kind: "publication",
    title: record.title,
    summary: record.summary,
    body: [record, ...relatedRecords].map((item) => item.body).filter(Boolean).join("\n\n"),
    url: record.officialUrl,
    occurredOn: record.occurredOn,
    rawPayload: {
      identity,
      inlabs: {
        id: record.id,
        ...(record.idMateria ? { idMateria: record.idMateria } : {}),
        section: record.section,
        edition: record.edition,
        page: record.page,
        publicationDate: record.occurredOn,
        archiveUrl: archive.url,
        archiveSha256,
        xmlSha256: record.xmlSha256,
        originalOfficialUrl: record.originalOfficialUrl,
        ...(relatedRecords.length ? {
          relatedXmlRecords: relatedRecords.map((item) => ({
            id: item.id,
            ...(item.idMateria ? { idMateria: item.idMateria } : {}),
            section: item.section,
            edition: item.edition,
            page: item.page,
            xmlSha256: item.xmlSha256,
            officialUrl: item.officialUrl,
            originalOfficialUrl: item.originalOfficialUrl,
          })),
        } : {}),
      },
      officialHierarchy: record.hierarchy,
      officialTimeKnown: false,
    },
    evidence: {
      sourceUrl: record.officialUrl,
      capturedAt: archive.capturedAt,
      contentSha256: record.xmlSha256,
      contentType: "application/xml",
    },
  };
}

/** INLABS-backed source. It returns only normalized in-memory events, never archive evidence files. */
export function createInlabsSource(client: InlabsClient, options: InlabsSourceOptions = {}): MonitorSource {
  return {
    id: "dou",
    collect: (input) => collectInlabsSource(input, client, options),
  };
}

export async function collectInlabsSource(
  input: CollectInput,
  client: InlabsClient,
  options: InlabsSourceOptions = {},
): Promise<MonitorSourceResponse> {
  const saved = splitCheckpoint(input.state?.sourceCheckpoint);
  const calendar = openSourceDays("dou", {
    ...input,
    state: { ...input.state, sourceCheckpoint: saved.inlabs },
  });
  const eventsById = new Map<string, MonitorEvent>();
  const succeeded = new Set<string>();
  const inlabsFailed = new Set<string>();
  const warnings = new Set<string>([
    RECORTE_WARNING,
  ]);

  for (const date of calendar.days) {
    let dayComplete = true;
    let catalog: ReturnType<typeof parseInlabsIndex> | undefined;
    try {
      const index = await client.readIndex(date);
      try {
        validateIndex(index, date);
        catalog = parseInlabsIndex(index.bytes, date);
      } finally {
        if (index?.bytes instanceof Uint8Array) index.bytes.fill(0);
      }
      if (!catalog.complete) {
        dayComplete = false;
        inlabsFailed.add(date);
        warnings.add(`Índice INLABS de ${date} não pôde ser enumerado integralmente; consultando alternativa pública oficial.`);
      }
    } catch (error) {
      dayComplete = false;
      inlabsFailed.add(date);
      if (error instanceof InlabsAccessError) warnings.add(error.code === 'credentials-unavailable'
        ? 'Acesso INLABS não configurado no servidor; solicite a configuração protegida ao operador.'
        : 'Autenticação INLABS recusada; o operador precisa verificar o acesso protegido.');
      warnings.add(`Índice INLABS de ${date} indisponível ou inválido; consultando alternativa pública oficial.`);
    }
    for (const section of SECTIONS) {
      if (!catalog?.sections[section].zip) {
        if (catalog?.complete && catalog.sections[section].pdf) {
          dayComplete = false;
          inlabsFailed.add(date);
          warnings.add(`O índice INLABS lista PDF de ${section} sem ZIP XML em ${date}; a alternativa pública oficial será consultada.`);
        }
        continue;
      }
      try {
        const archive = await client.readArchive({ date, section });
        let audited: ReturnType<typeof auditDouXmlArchive>;
        try {
          validateArchive(archive, date, section);
          audited = auditDouXmlArchive({ bytes: archive.bytes, date });
        } finally {
          if (archive?.bytes instanceof Uint8Array) archive.bytes.fill(0);
        }
        if (audited.rejectedFiles > 0) {
          dayComplete = false;
          warnings.add("Há XMLs rejeitados no ZIP INLABS; a data permanece na retomada.");
        }
        const archiveRecordIds = new Set<string>();
        for (const record of audited.records) {
          archiveRecordIds.add(record.id);
          if (!record.scope) continue;
          if (!record.title && record.parentContext) continue;
          const relatedRecords = audited.records.filter((candidate) => candidate.parentContext?.id === record.id);
          const event = eventFromRecord(record, archive, audited.archiveSha256, relatedRecords);
          if (!event) {
            warnings.add("Parte dos atos XML não tem hierarquia e identidade derivada suficientes; não foi emitida.");
            continue;
          }
          const previous = eventsById.get(event.sourceEventId);
          if (!previous || (event.body?.length || 0) > (previous.body?.length || 0))
            eventsById.set(event.sourceEventId, event);
        }
        if (!archiveRecordIds.size) warnings.add("ZIP INLABS válido sem registros XML elegíveis; isso não confirma ausência de atos.");
        if (audited.warnings.length) warnings.add("O ZIP contém documentos que precisam de contexto ou revisão.");
      } catch (error) {
        dayComplete = false;
        inlabsFailed.add(date);
        if (error instanceof InlabsAccessError) warnings.add(error.code === 'credentials-unavailable'
          ? 'Acesso INLABS não configurado no servidor; solicite a configuração protegida ao operador.'
          : 'Autenticação INLABS recusada; o operador precisa verificar o acesso protegido.');
        warnings.add(`Arquivo INLABS ${section} de ${date} indisponível ou inválido; consultando alternativa pública oficial.`);
      }
    }
    if (dayComplete) succeeded.add(date);
  }

  const oldFailedDays = calendar.recovery.calendar?.failedDays || [];
  const certifiedDays = [...new Set([
    ...inlabsFailed,
    ...oldFailedDays,
    ...(saved.certified ? calendar.days : []),
  ])].sort();
  let certifiedCheckpoint = saved.certified || "";
  if (certifiedDays.length || certifiedCheckpoint) {
    try {
      const collectCertified = options.collectCertified || ((request: CertifiedInput) =>
        collectDouCertifiedEvidence(request, options.fetcher || fetch));
      const publicResult = await collectCertified({
        now: input.now,
        days: certifiedDays.length ? certifiedDays : calendar.days,
        ...(certifiedCheckpoint ? { checkpoint: certifiedCheckpoint } : {}),
      });
      for (const document of publicResult.documents) document.rawContentBase64 = "";
      for (const event of publicResult.events) {
        const previous = eventsById.get(event.sourceEventId);
        if (!previous || (event.body?.length || 0) > (previous.body?.length || 0))
          eventsById.set(event.sourceEventId, event);
      }
      if (publicResult.warning) warnings.add(publicResult.warning);
      const publicState = JSON.parse(publicResult.checkpoint);
      const publicComplete = publicResult.remainingPages === 0 && publicResult.pendingActPages === 0 &&
        Array.isArray(publicState.pendingCatalogDays) && publicState.pendingCatalogDays.length === 0 &&
        (!Array.isArray(publicState.continuations) || publicState.continuations.length === 0);
      if (publicComplete) {
        for (const date of certifiedDays) {
          succeeded.add(date);
          if (!calendar.days.includes(date)) calendar.days.push(date);
        }
        certifiedCheckpoint = "";
        warnings.add("A alternativa pública certificada cobriu as falhas do INLABS nesta janela.");
      } else {
        certifiedCheckpoint = publicResult.checkpoint;
        warnings.add("A alternativa pública oficial permanece parcial e será retomada em memória.");
      }
    } catch {
      warnings.add("A alternativa pública certificada falhou; a cobertura do DOU permanece parcial.");
    }
  }

  calendar.finish(succeeded);
  const completed = calendar.recovery.listingComplete &&
    (calendar.recovery.calendar?.failedDays.length || 0) === 0;
  const inlabsCheckpoint = completed ? "" : finishSourceRecovery(calendar.recovery);
  const sourceCheckpoint = joinCheckpoint(inlabsCheckpoint, certifiedCheckpoint);
  return {
    status: "partial",
    events: [...eventsById.values()],
    sourceCheckpoint,
    warning: [...warnings].join(" "),
  };
}
