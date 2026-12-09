import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { MandatoPolicyError } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { amendmentIdentityFingerprint } from "./amendment-cache";
import {
  readAssistantBudgetExecutive,
  renderBudgetExecutive,
  type ExecutiveData,
} from "./whatsapp-budget-executive";
import { validExecutiveQuery, type Query } from "./whatsapp-query";
import { municipalityKey } from "./amendment-territory";
import { renderMandatoBriefPdf } from "./mandato-brief-pdf";

type Data = Record<string, any>;
type Config = {
  kind: "executive" | "territorial" | "coach";
  years: number[];
  uf?: string;
  municipality?: string;
  eventIds: string[];
  legislative: { year: number; relation: "author" | "rapporteur"; page: number }[];
};
type BudgetReader = typeof readAssistantBudgetExecutive;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Pedido inválido.");
};
const object = (v: unknown): v is Data => !!v && typeof v === "object" && !Array.isArray(v);
function query(config: Config): Query {
  return {
    module: "emendas",
    view: "executive",
    years: config.years,
    ...(config.uf
      ? {
          groupBy: config.municipality ? ("municipality" as const) : ("uf" as const),
          uf: config.uf,
        }
      : {}),
    ...(config.municipality ? { municipality: config.municipality } : {}),
  };
}
function configuration(value: unknown): Config {
  if (
    !object(value) ||
    Object.keys(value).some(
      (k) => !["kind", "years", "uf", "municipality", "eventIds", "legislative"].includes(k),
    ) ||
    !["executive", "territorial", "coach"].includes(value.kind)
  )
    invalid();
  const v = value as Data,
    config: Config = {
      kind: v.kind,
      years: v.years,
      eventIds: v.eventIds ?? [],
      legislative: v.legislative ?? [],
      ...(v.uf !== undefined ? { uf: v.uf } : {}),
      ...(v.municipality !== undefined ? { municipality: v.municipality } : {}),
    };
  if (
    !Array.isArray(config.years) ||
    !validExecutiveQuery(query(config)) ||
    (config.kind === "territorial" && !config.uf) ||
    !Array.isArray(config.eventIds) ||
    config.eventIds.length > 10 ||
    config.eventIds.some((id) => typeof id !== "string" || !uuid.test(id)) ||
    new Set(config.eventIds).size !== config.eventIds.length ||
    !Array.isArray(config.legislative) ||
    config.legislative.length > 10 ||
    config.legislative.some(
      (v) =>
        !object(v) ||
        Object.keys(v).some((k) => !["year", "relation", "page"].includes(k)) ||
        !config.years.includes(v.year) ||
        !["author", "rapporteur"].includes(v.relation) ||
        !Number.isInteger(v.page) ||
        v.page < 1 ||
        v.page > 100,
    ) ||
    new Set(config.legislative.map((v) => digest([v.year, v.relation, v.page]))).size !==
      config.legislative.length
  )
    invalid();
  return {
    ...config,
    years: [...config.years].sort((a, b) => a - b),
    eventIds: [...config.eventIds].sort(),
    legislative: config.legislative.map((v) => ({
      year: v.year,
      relation: v.relation,
      page: v.page,
    })),
  };
}
function budgetFacts(data: ExecutiveData, config: Config) {
  const summary = data.executiveSummary;
  if (!summary) return { coverage: "unavailable", metrics: [], citations: [], notice: data.notice };
  const territorial = !!config.uf;
  const places = config.municipality
    ? summary.municipalTerritory.municipalities.filter(
        (p) =>
          p.uf === config.uf &&
          municipalityKey(p.municipality) === municipalityKey(config.municipality!),
      )
    : summary.territory.states.filter((p) => p.uf === config.uf);
  return {
    coverage: summary.scopeComplete ? "source_scope_complete" : "partial",
    scope: territorial ? "MUNICIPAL_PARCELS" : "AUTHORIZED_EXERCISES",
    metrics: territorial
      ? []
      : summary.metrics.map((m) => ({
          key: m.key,
          amount: m.amount,
          knownAmount: m.knownAmount,
          coverage: m.coverage,
        })),
    territories: territorial ? places : [],
    unavailableYears: data.unavailableYears ?? [],
    citations: (data.exercises ?? []).map((exercise) => ({
      id: `budget:${exercise.year}`,
      year: exercise.year,
      generatedAt: exercise.generatedAt ? new Date(exercise.generatedAt).toISOString() : null,
      evidence: exercise.evidence ?? null,
      amendmentIds: territorial
        ? [
            ...new Set(
              places
                .flatMap((p) => p.contributions.map((c) => c.amendment))
                .filter((id) => id.startsWith(String(exercise.year))),
            ),
          ]
        : [
            ...new Set(
              exercise.summary?.metrics.flatMap((m) => m.contributions.map((c) => c.amendment)) ??
                [],
            ),
          ],
      status: exercise.summary && exercise.generatedAt ? "materialized_snapshot" : "unavailable",
    })),
    notice: territorial
      ? "Subtotais municipais conhecidos; não representam totais completos do território."
      : data.notice,
  };
}

async function authorizeBriefContext(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  config: Config,
  exporting: boolean,
  expected?: { tenantId: string; fingerprint: string },
) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoAction(actor.actor, "orcamento.emendas.read", actor.tenantId);
  if (exporting) assertMandatoAction(actor.actor, "orcamento.relatorios.export", actor.tenantId);
  if (config.eventIds.length)
    assertMandatoAction(actor.actor, "politica.eventos.read", actor.tenantId);
  if (config.legislative.length)
    assertMandatoAction(actor.actor, "legislativo.proposicoes.read", actor.tenantId);
  const owner = (await tx.get(db.doc(`tenants/${actor.tenantId}`))).get("parliamentarian") ?? {},
    fingerprint = amendmentIdentityFingerprint(owner);
  if (expected && (expected.tenantId !== actor.tenantId || expected.fingerprint !== fingerprint))
    throw new HttpsError("failed-precondition", "Identidade do gabinete alterada.");
  const events: Data[] = [];
  for (const id of config.eventIds) {
    const e = (await tx.get(db.doc(`mandatoEvents/${actor.tenantId}/events/${id}`))).data();
    if (e?.schemaVersion !== 1 || (actor.treeRoot && e.rootLeaderId !== actor.treeRoot))
      throw new HttpsError("not-found", "Evento fora do escopo autorizado.");
    if (
      !Number.isSafeInteger(e.registrationCount) ||
      e.registrationCount < 0 ||
      !Number.isSafeInteger(e.checkInCount) ||
      e.checkInCount < 0
    )
      throw new HttpsError("failed-precondition", "Contagens internas indisponíveis.");
    events.push({
      id,
      kind: "INTERNAL_EVENT",
      title: e.title,
      startsAt: e.startsAt,
      revision: e.revision,
      registrations: e.registrationCount,
      checkIns: e.checkInCount,
      capturedAt: new Date().toISOString(),
      coverage: "INTERNAL_RECORDS",
      notice:
        "Inscrições cumulativas e check-ins internos; não comprovam identidade ou comparecimento por fonte externa.",
    });
  }
  return { actor, fingerprint, tenantId: actor.tenantId, owner, events };
}

export async function readMandatoStoredReport(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  reportId: string,
  expected?: { tenantId: string; contentHash?: string },
) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoAction(actor.actor, "orcamento.emendas.read", actor.tenantId);
  assertMandatoAction(actor.actor, "orcamento.relatorios.export", actor.tenantId);
  if (expected && actor.tenantId !== expected.tenantId)
    throw new HttpsError("permission-denied", "Vínculo do gabinete alterado.");
  const report = (
    await tx.get(
      db.doc(`mandatoBriefs/${actor.tenantId}/operators/${actor.uid}/reports/${reportId}`),
    )
  ).data();
  if (!report) throw new HttpsError("not-found", "Relatório não encontrado.");
  if (
    typeof report.contentHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(report.contentHash) ||
    (expected?.contentHash && expected.contentHash !== report.contentHash)
  )
    throw new HttpsError("failed-precondition", "Conteúdo do relatório alterado ou indisponível.");
  await authorizeBriefContext(db, tx, uid, configuration(report.config), true, {
    tenantId: report.tenantId,
    fingerprint: report.identityFingerprint,
  });
  return { tenantId: actor.tenantId, uid: actor.uid, reportId, report };
}
export async function authorizeMandatoBriefInput(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  config: unknown,
  expected?: { tenantId: string; fingerprint: string },
) {
  return authorizeBriefContext(db, tx, uid, configuration(config), false, expected);
}

function projectStoredReport(reportId: string, report: Data) {
  return {
    version: 1,
    reportId,
    config: report.config,
    createdAt: report.createdAt.toDate().toISOString(),
    ...report.content,
  };
}
export async function renderMandatoStoredReport(
  reportId: string,
  stored: Data,
  format: "txt" | "json" | "pdf",
  pdfRenderer: typeof renderMandatoBriefPdf = renderMandatoBriefPdf,
) {
  const report = projectStoredReport(reportId, stored);
  const rendered =
    format === "pdf"
      ? await pdfRenderer({
          reportId,
          createdAt: report.createdAt,
          years: report.config.years,
          scopeLabel: report.config.uf
            ? report.config.municipality
              ? `${report.config.municipality}/${report.config.uf}`
              : report.config.uf
            : "Todos os territórios do recorte",
          body: report.body,
          notice: report.notice,
          contentHash: stored.contentHash,
        })
      : null;
  return {
    bytes: rendered
      ? Buffer.from(rendered.bytes)
      : Buffer.from(format === "txt" ? report.body : JSON.stringify(report, null, 2), "utf8"),
    filename: `relatorio-${reportId}.${format}`,
    mime:
      format === "pdf"
        ? "application/pdf"
        : format === "txt"
          ? "text/plain; charset=utf-8"
          : "application/json; charset=utf-8",
    ...(rendered ? { pages: rendered.pages } : {}),
    sourceContentHash: stored.contentHash as string,
  };
}

/** C09 produces factual briefings. It never asks a model to calculate or execute changes. */
export async function handleMandatoBriefs(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: {
    enabled?: boolean;
    budgetReader?: BudgetReader;
    pdfRenderer?: typeof renderMandatoBriefPdf;
  } = {},
) {
  if (!options.enabled) throw new HttpsError("failed-precondition", "Relatórios indisponíveis.");
  assertCredentialFirestoreProject(db);
  try {
    if (!object(input)) invalid();
    const q = input as Data;
    const fields: Record<string, string[]> = {
      getBrief: ["config"],
      createReport: ["config", "operationId"],
      getReport: ["reportId"],
      exportReport: ["reportId", "format"],
      inspectOperation: ["operationId"],
    };
    if (
      q.version !== 1 ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k))
    )
      invalid();
    if (
      (["createReport", "inspectOperation"].includes(q.action) &&
        (typeof q.operationId !== "string" || !uuid.test(q.operationId))) ||
      (["getReport", "exportReport"].includes(q.action) &&
        (typeof q.reportId !== "string" || !/^[a-f0-9]{64}$/.test(q.reportId))) ||
      (q.action === "exportReport" && !["txt", "json", "pdf"].includes(q.format))
    )
      invalid();
    const exporting = ["createReport", "getReport", "exportReport", "inspectOperation"].includes(
      q.action,
    );
    const context = (
      tx: Transaction,
      config: Config,
      expected?: { tenantId: string; fingerprint: string },
    ) => authorizeBriefContext(db, tx, uid, config, exporting, expected);
    async function readStored(tx: Transaction, operationId?: string, reportId?: string) {
      const actor = await politicalContext(db, tx, uid);
      assertMandatoAction(actor.actor, "orcamento.relatorios.export", actor.tenantId);
      const root = db.doc(`mandatoBriefs/${actor.tenantId}/operators/${actor.uid}`);
      if (operationId) {
        const receipt = (await tx.get(root.collection("operations").doc(operationId))).data();
        if (!receipt) return null;
        reportId = receipt.reportId;
      }
      return readMandatoStoredReport(db, tx, uid, reportId!, { tenantId: actor.tenantId });
    }
    if (["getReport", "exportReport", "inspectOperation"].includes(q.action)) {
      const saved = await db.runTransaction((tx) =>
        readStored(tx, q.action === "inspectOperation" ? q.operationId : undefined, q.reportId),
      );
      if (!saved) return { version: 1, status: "unknown", operationId: q.operationId };
      if (q.action === "inspectOperation")
        return {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          reportId: saved.reportId,
        };
      if (q.action === "getReport") return projectStoredReport(saved.reportId!, saved.report);
      const { bytes, ...metadata } = await renderMandatoStoredReport(
        saved.reportId!,
        saved.report,
        q.format,
        options.pdfRenderer,
      );
      await db.runTransaction((tx) =>
        readMandatoStoredReport(db, tx, uid, q.reportId, {
          tenantId: saved.tenantId,
          contentHash: saved.report.contentHash,
        }),
      );
      return {
        version: 1,
        reportId: saved.reportId,
        ...metadata,
        base64: bytes.toString("base64"),
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    }
    const config = configuration(q.config),
      requestHash = digest(config),
      reportId = digest([uid, q.operationId ?? null]);
    const initial = await db.runTransaction(async (tx) => {
      const actor = await context(tx, config);
      if (q.action === "createReport") {
        const saved = await readStored(tx, q.operationId);
        if (saved) {
          if (saved.report.requestHash !== requestHash)
            throw new HttpsError("aborted", "Identificador já utilizado.");
          return { ...actor, existing: saved.reportId };
        }
      }
      return { ...actor, existing: null };
    });
    if (initial.existing)
      return {
        version: 1,
        status: "completed",
        operationId: q.operationId,
        reportId: initial.existing,
      };
    const budget = await (options.budgetReader ?? readAssistantBudgetExecutive)(
      db,
      initial.tenantId,
      query(config),
    );
    // No external collection is triggered by a report. Only the exact C06 query cache is read.
    const legislative = await db.runTransaction(async (tx) => {
      const fresh = await context(tx, config, initial),
        items: Data[] = [];
      if (
        config.legislative.length &&
        (!["camara", "senado"].includes(fresh.owner.source) || typeof fresh.owner.id !== "string")
      )
        throw new HttpsError("failed-precondition", "Identidade legislativa indisponível.");
      for (const selected of config.legislative) {
        const owner = { source: fresh.owner.source, id: fresh.owner.id },
          cacheKey = digest([
            owner,
            selected.year,
            selected.relation,
            owner.source === "camara" ? selected.page : null,
            null,
            null,
          ]);
        const cache = (
          await tx.get(db.doc(`mandatoLegislative/${fresh.tenantId}/productionQueries/${cacheKey}`))
        ).data();
        const data = cache?.data;
        const rows = data
          ? owner.source === "camara"
            ? data.rows
            : data.rows.slice((selected.page - 1) * 20, selected.page * 20)
          : [];
        items.push({
          ...selected,
          kind: "OFFICIAL_PRODUCTION",
          source: owner.source,
          parliamentarianId: owner.id,
          rows,
          checkedAt: data?.checkedAt ?? null,
          evidenceRunId: data?.evidenceRunId ?? null,
          hasMore: data
            ? owner.source === "camara"
              ? data.hasMore
              : selected.page * 20 < data.rows.length
            : null,
          coverage:
            !data || !data.supported
              ? "unavailable"
              : data.truncated ||
                  rows.some((r: Data) => !r.detailAvailable) ||
                  Date.now() - (cache.generatedAt?.toMillis() ?? 0) > 15 * 60 * 1000
                ? "partial"
                : "confirmed_page",
          total: null,
          notice:
            "Página da consulta salva; sem confirmação de total exaustivo. Ausência de cache não confirma ausência de proposições.",
        });
      }
      return items;
    });
    const facts = { budget: budgetFacts(budget, config), events: initial.events, legislative };
    const questions =
      config.kind === "coach"
        ? budget.executiveSummary
          ? [
              "Quais indicadores do recorte têm cobertura parcial ou conflito e precisam de conferência na fonte?",
              "Há emendas com dotação confirmada e sem empenho confirmado para acompanhamento interno?",
              "Qual é a posição de cada exercício, e quais exercícios ainda não têm retrato confirmado?",
            ]
          : [
              "O retrato autorizado está indisponível. Atualize as fontes antes de avaliar execução.",
            ]
        : [];
    const lines = [
      config.kind === "coach" ? "Roteiro de conferência do gabinete" : "Resumo factual do gabinete",
      renderBudgetExecutive(budget),
    ];
    if (questions.length) lines.push("Perguntas sugeridas para conferência:", ...questions);
    if (initial.events.length)
      lines.push(
        "Eventos internos:",
        ...initial.events.map(
          (e) =>
            `${e.title}: ${e.registrations} inscrições cumulativas; ${e.checkIns} check-ins internos. [event:${e.id}]`,
        ),
      );
    if (legislative.length)
      lines.push(
        "Produção legislativa salva:",
        ...legislative.map(
          (e) =>
            `${e.source}/${e.year}/${e.relation}/página ${e.page}: cobertura ${e.coverage}; posição ${e.checkedAt ?? "indisponível"}. [legislative:${e.evidenceRunId ?? "unavailable"}]`,
        ),
      );
    lines.push(
      "Referências orçamentárias:",
      ...facts.budget.citations.map(
        (c) =>
          `[${c.id}] posição ${c.generatedAt ?? "indisponível"}; escopo ${c.evidence?.scopeId ?? "indisponível"}; hash ${c.evidence?.contentHash ?? "indisponível"}.`,
      ),
    );
    const content = {
      kind: "FACTUAL_BRIEF",
      generator: "DETERMINISTIC_V1",
      body: lines.join("\n\n"),
      facts,
      questions,
      actionsExecuted: false,
      notice:
        "Material factual para revisão. Valores publicados não confirmam crédito bancário, conclusão de obra ou entrega física.",
    };
    if (Buffer.byteLength(JSON.stringify(content), "utf8") > 600000)
      throw new HttpsError("resource-exhausted", "Reduza o recorte do relatório.");
    return await db.runTransaction(async (tx) => {
      const fresh = await context(tx, config, initial);
      if (q.action === "getBrief") return { version: 1, ...content };
      const root = db.doc(`mandatoBriefs/${fresh.tenantId}/operators/${fresh.actor.uid}`),
        operation = root.collection("operations").doc(q.operationId),
        receipt = (await tx.get(operation)).data();
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new HttpsError("aborted", "Identificador já utilizado.");
        return {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          reportId: receipt.reportId,
        };
      }
      const now = Timestamp.now();
      tx.create(root.collection("reports").doc(reportId), {
        tenantId: fresh.tenantId,
        identityFingerprint: fresh.fingerprint,
        config,
        requestHash,
        content,
        contentHash: digest(content),
        createdAt: now,
      });
      tx.create(operation, { requestHash, reportId, createdAt: now });
      return { version: 1, status: "completed", operationId: q.operationId, reportId };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error instanceof MandatoPolicyError)
      throw new HttpsError(
        error.reason === "AUTH_REQUIRED"
          ? "unauthenticated"
          : error.reason === "ACTION_FORBIDDEN"
            ? "permission-denied"
            : "failed-precondition",
        "Resumo não autorizado.",
        { reason: error.reason },
      );
    throw new HttpsError(
      "unavailable",
      "Resumo indisponível. Confira o recibo antes de repetir a exportação.",
    );
  }
}
