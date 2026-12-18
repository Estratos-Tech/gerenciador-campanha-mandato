import type {
  CoverageKind,
  CoverageIssue,
  CoverageItem,
  CoverageNotice,
  CoverageReport,
  CoverageFilter,
} from "./amendment-card/coverage-types";
export type {
  CoverageKind,
  CoverageIssue,
  CoverageItem,
  CoverageNotice,
  CoverageReport,
  CoverageFilter,
} from "./amendment-card/coverage-types";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { HttpsError } from "firebase-functions/v2/https";
import type { AmendmentRow } from "./amendments-core";
import { isDisplayedAmendmentSource } from "./amendment-card/source-visibility";
import type {
  FinancialSourceCoverage,
  AmendmentFinancialProjection,
} from "./amendment-financial-projection";

export const coverageKinds = {
  deferred: "Coleta adiada",
  query_failed: "Falha de consulta",
  unconfirmed_link: "Vínculo não confirmado",
  document_missing: "Documento não publicado",
  coverage_limit: "Limitação de abrangência",
} as const;
export type CoverageSource = FinancialSourceCoverage & {
  failedTargets?: { code?: string; reason?: string; failureCode?: string }[];
  deferredTargets?: { code?: string; reason?: string }[];
  coverageSources?: { source: string; status: string; message?: string }[];
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const text = (value: unknown, max = 160) =>
  typeof value === "string"
    ? value
        .replace(/\p{Cc}/gu, " ")
        .trim()
        .slice(0, max)
    : "";
export const sourceLabels: Record<string, string> = {
  siop: "SIOP",
  transparencia: "Portal da Transparência",
  transferegov: "Transferegov",
  parcerias: "Parcerias",
  coletivas: "Emendas coletivas",
  "investsus-fns": "FNS",
  fnas: "FNAS",
  discricionarias: "Discricionárias e Legais",
  "camara-loa": "Câmara - LOA",
  "impedimentos-publicos": "Impedimentos históricos",
  propostas: "Propostas",
  snapshot: "Retrato anterior",
};
const metricLabels: Record<string, string> = {
  budget: "Dotação",
  indications: "Indicações",
  committed: "Empenhado",
  paid: "Pago",
  proposals: "Propostas",
};
const wire = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T[0-9:.+Z-]+)?$/.test(value) ? value : null;
/** Public source metadata must not echo provider bodies, credentials or request URLs. */
export function safeCoverageMessage(value: unknown) {
  const message = typeof value === "string" ? value : "";
  const http = message.match(/HTTP\s*([45]\d\d)/i)?.[1];
  if (http) return `Fonte respondeu HTTP ${http}.`;
  if (/timeout|time.?out|aborted/i.test(message)) return "Consulta interrompida por timeout.";
  if (/chave|api.?key|credencial|token|password|senha|cpf/i.test(message))
    return "A autenticação da fonte não pôde ser confirmada nesta execução.";
  return "A fonte não concluiu a consulta.";
}
function generalKind(source: CoverageSource): CoverageKind {
  if (source.status === "not_linked") return "unconfirmed_link";
  if (["not_configured", "not_connected", "never_checked"].includes(source.status))
    return "coverage_limit";
  if (
    ["error", "unavailable"].includes(source.status) ||
    /HTTP\s*[45]\d\d|timeout|aborted/i.test(source.message ?? "")
  )
    return "query_failed";
  return "coverage_limit";
}
function failureReason(source: CoverageSource) {
  if (source.status === "not_linked")
    return "A fonte ainda não publicou o vínculo oficial necessário. O impacto individual não foi confirmado neste retrato.";
  if (source.status === "not_configured")
    return "A fonte não foi usada nesta execução. O cadastro pessoal de acesso é independente da última coleta.";
  if (source.status === "not_connected")
    return "A fonte ainda não possui integração confirmada neste sistema.";
  const message = source.message ?? "",
    code = message.match(/HTTP\s*([45]\d\d)/i)?.[1];
  if (/chave|api.?key|credencial|autenticação/i.test(message))
    return "A autenticação da fonte não pôde ser confirmada nesta execução. A abrangência afetada não foi individualizada.";
  if (code)
    return `A fonte respondeu HTTP ${code}. O impacto por emenda não foi individualizado neste retrato.`;
  if (/timeout|time.?out|aborted/i.test(message))
    return "A consulta excedeu o tempo disponível. O impacto por emenda não foi individualizado neste retrato.";
  return "A fonte não concluiu a consulta integral. Não há evidência suficiente para atribuir esta falha a uma emenda específica.";
}

/** A saved diagnostic, not another financial reconciliation or an external collection. */
export function projectAmendmentCoverage(input: {
  year: number;
  authorCode: string;
  generatedAt: Date;
  rows: readonly { amendment: string; financial?: AmendmentFinancialProjection }[];
  records: readonly AmendmentRow[];
  sources: readonly CoverageSource[];
  compatibility?: boolean;
}): CoverageReport {
  const { year, authorCode } = input;
  const sources = input.sources.filter(source => isDisplayedAmendmentSource(source.source));
  const own = new RegExp(`^${year}${authorCode}\\d{4}$`);
  const records = input.records.filter(
    (row) =>
      /^\d{12}$/.test(row.amendment) &&
      row.amendment.startsWith(String(year)) &&
      (row.year === undefined || row.year === year) &&
      (row.source === "coletivas" || own.test(row.amendment)),
  );
  if (records.length > 20000)
    throw new HttpsError("resource-exhausted", "Reduza o recorte do diagnóstico de cobertura.");
  const groups = new Map<string, AmendmentRow[]>();
  for (const row of records) {
    const rows = groups.get(row.amendment) ?? [];
    rows.push(row);
    groups.set(row.amendment, rows);
  }
  const financial = new Map(
    input.rows
      .filter((row) => own.test(row.amendment))
      .map((row) => [row.amendment, row.financial]),
  );
  const codes = new Set([...groups.keys(), ...financial.keys()]);
  for (const source of sources)
    for (const target of [...(source.deferredTargets ?? []), ...(source.failedTargets ?? [])])
      if (target?.code && own.test(target.code)) codes.add(target.code);
  const general: CoverageNotice[] = [];
  const addGeneral = (source: CoverageSource, kind: CoverageNotice["kind"], reason: string) =>
    general.push({
      source: source.source,
      kind,
      reason,
      checkedAt: wire(source.checkedAt),
      sourcePublishedAt: wire(source.sourcePublishedAt),
    });
  const items: CoverageItem[] = [];
  for (const code of [...codes].sort()) {
    const rows = groups.get(code) ?? [],
      projection = financial.get(code);
    const type = rows.some((row) => row.source === "coletivas")
      ? ("collective" as const)
      : ("individual" as const);
    const issues = new Map<string, CoverageIssue>();
    const add = (
      source: CoverageSource,
      kind: CoverageKind,
      area: string,
      reason: string,
      matching: AmendmentRow[] = [],
      reference: string | null = null,
      provider: string | null = null,
      preserved = false,
    ) => {
      const id = hash([code, source.source, kind, area, reference, provider]);
      const current = issues.get(id),
        evidence = [
          ...(current?.evidence ?? []),
          ...matching.map((row) => ({ source: row.source, id: text(row.id, 120) })),
        ];
      issues.set(id, {
        id,
        source: source.source,
        provider: provider ? text(provider) : null,
        kind,
        area,
        reason,
        checkedAt: wire(source.checkedAt),
        sourcePublishedAt:
          wire(matching.find((row) => row.sourcePublishedAt)?.sourcePublishedAt) ||
          wire(source.sourcePublishedAt),
        lastSuccessAt: wire(source.successAt),
        preserved:
          preserved ||
          matching.some((row) => /anterior|preservad/i.test(row.coverageMessage ?? "")),
        reference: reference ? text(reference, 100) : null,
        evidence: [
          ...new Map(evidence.map((entry) => [entry.source + ":" + entry.id, entry])).values(),
        ].slice(0, 8),
      });
    };
    for (const source of sources) {
      const matching = rows.filter((row) => row.source === source.source);
      const deferred = source.deferredTargets?.some((target) => target?.code === code),
        failed = source.failedTargets?.find((target) => target?.code === code);
      if (deferred)
        add(
          source,
          "deferred",
          source.source === "investsus-fns" ? "Propostas e repasses FNS" : "Atualização da fonte",
          "Consulta desta emenda adiada pelo orçamento de execução; continuará em uma próxima coleta.",
          matching,
          null,
          null,
          matching.length > 0,
        );
      if (failed)
        add(
          source,
          failed.reason === "not_linked" ? "unconfirmed_link" : "query_failed",
          source.source === "investsus-fns" ? "Propostas e repasses FNS" : "Atualização da fonte",
          failed.reason === "not_linked"
            ? "A fonte não publicou vínculo suficiente para consultar esta emenda."
            : "A fonte não concluiu a consulta desta emenda.",
          matching,
          null,
          null,
          matching.length > 0,
        );
      if (
        source.source === "investsus-fns" &&
        matching.length &&
        !deferred &&
        !failed &&
        source.status !== "ok"
      )
        add(
          source,
          "coverage_limit",
          "Propostas e repasses FNS",
          "A consulta pública cobre propostas FAF vinculáveis por exercício e município; não confirma ausência de outros repasses ou de pagamentos.",
          matching,
        );
      if (source.source === "fnas" && matching.length) {
        add(
          source,
          "coverage_limit",
          "Abrangência da exportação FNAS",
          "A exportação pública apresenta apenas os registros vinculáveis disponíveis. Não confirma inexistência de outros repasses.",
          matching,
        );
        for (const row of matching)
          if (row.operationKind === "fund_programming" && !row.instrumentId && !row.bankOrderNumber)
            add(
              source,
              "document_missing",
              "Ordem bancária",
              "OB não publicada nesta exportação. Isso não confirma ausência de pagamento pela emenda.",
              [row],
              row.proposalNumber || row.proposalId || row.id,
            );
      }
      if (source.source === "coletivas")
        for (const row of matching) {
          if (row.coverageDetails?.length) {
            for (const part of row.coverageDetails)
              if (part.status !== "ok")
                add(
                  source,
                  "query_failed",
                  "Detalhamento do vínculo coletivo",
                  "A consulta responsável por este vínculo não foi concluída. A participação institucional não equivale a autoria ou parcela financeira individual.",
                  [row],
                  row.proposalNumber || row.id,
                  part.source,
                );
          } else if (row.coverageStatus === "partial" && !row.coverageProvider)
            add(
              source,
              "coverage_limit",
              "Detalhamento do vínculo coletivo",
              "O retrato anterior informa cobertura parcial, mas não individualiza a informação incompleta deste vínculo.",
              [row],
              null,
              null,
              /anterior|preservad/i.test(row.coverageMessage ?? ""),
            );
        }
    }
    for (const key of ["budget", "indications", "committed", "paid", "proposals"]) {
      const metric = projection?.metrics[key as keyof typeof projection.metrics];
      if (
        !metric ||
        metric.coverage === "confirmed" ||
        (key === "proposals" && !rows.some((row) => row.objectStage === "proposal"))
      )
        continue;
      const sourceCandidate =
        key === "budget" || key === "indications"
          ? "siop"
          : key === "proposals"
            ? metric.included?.[0]?.source || "propostas"
            : "transparencia";
      const sourceName = isDisplayedAmendmentSource(sourceCandidate) ? sourceCandidate : "propostas";
      const source = sources.find((item) => item.source === sourceName) ?? {
        source: sourceName,
        status: "unavailable",
      };
      const reason =
        metric.coverage === "conflict"
          ? `Há divergência na conciliação de ${metricLabels[key].toLowerCase()}. Este indicador não está confirmado.`
          : metric.amount !== null
            ? `O valor publicado de ${metricLabels[key].toLowerCase()} tem cobertura parcial; não representa um total confirmado.`
            : `O retrato não contém valor confirmado de ${metricLabels[key].toLowerCase()}. Ausência não equivale a zero.`;
      add(
        source,
        "coverage_limit",
        metricLabels[key],
        reason,
        rows.filter((row) => row.source === sourceName),
      );
    }
    if (issues.size)
      items.push({
        amendment: code,
        year,
        type,
        issues: [...issues.values()].sort(
          (a, b) => a.source.localeCompare(b.source) || a.id.localeCompare(b.id),
        ),
        confirmed: Object.entries(projection?.metrics ?? {})
          .filter(
            ([key, metric]) =>
              ["budget", "indications", "committed", "paid"].includes(key) &&
              metric.coverage === "confirmed" &&
              metric.amount !== null,
          )
          .map(([key, metric]) => ({ key, label: metricLabels[key], amount: metric.amount! })),
      });
  }
  for (const source of sources) {
    if (source.source === "impedimentos-publicos") {
      addGeneral(
        source,
        "historical",
        "Relatório histórico de impedimentos. Sua posição publicada não representa o estado atual das emendas.",
      );
      continue;
    }
    if (["ok", "empty", "not_applicable"].includes(source.status)) continue;
    const targets = [...(source.failedTargets ?? []), ...(source.deferredTargets ?? [])].filter(
      (target) => target?.code && own.test(target.code),
    );
    if (targets.length && source.source === "investsus-fns") continue;
    const individual = items.some((item) =>
      item.issues.some((issue) => issue.source === source.source),
    );
    if (
      source.source === "coletivas" &&
      source.coverageSources?.some((part) => part.status !== "ok")
    ) {
      for (const part of source.coverageSources.filter((part) => part.status !== "ok"))
        addGeneral(
          source,
          generalKind({ ...source, status: part.status, message: part.message }),
          `${text(part.source)}: ${failureReason({ ...source, status: part.status, message: part.message })}`,
        );
      continue;
    }
    if (
      !individual ||
      ["error", "unavailable", "not_configured", "not_connected", "never_checked"].includes(
        source.status,
      ) ||
      source.source === "coletivas"
    )
      addGeneral(
        source,
        generalKind(source),
        source.source === "coletivas"
          ? "Parte das fontes de emendas coletivas não respondeu. Falhas sem vínculo individual comprovado permanecem gerais; valores coletivos não são uma cota exclusiva do parlamentar."
          : failureReason(source),
      );
  }
  if (input.compatibility)
    addGeneral(
      { source: "snapshot", status: "partial" },
      "legacy",
      "Diagnóstico compatível com retrato anterior. Pendências sem evidência individualizada só poderão ser detalhadas após uma nova atualização.",
    );
  return {
    version: 1,
    year,
    generatedAt: input.generatedAt.toISOString(),
    totalAmendments: codes.size,
    items,
    general,
    compatibility: !!input.compatibility,
  };
}
export function coverageFilter(input: unknown): CoverageFilter {
  const q = input as Record<string, unknown> | undefined;
  if (
    q !== undefined &&
    (!q ||
      typeof q !== "object" ||
      Array.isArray(q) ||
      Object.keys(q).some((key) => !["query", "source", "kind", "type"].includes(key)))
  )
    throw new HttpsError("invalid-argument", "Filtro de cobertura inválido.");
  const filter = {
    query: q?.query ?? "",
    source: q?.source ?? "all",
    kind: q?.kind ?? "all",
    type: q?.type ?? "all",
  };
  if (
    typeof filter.query !== "string" ||
    filter.query.length > 12 ||
    (filter.query && !/^\d+$/.test(filter.query)) ||
    typeof filter.source !== "string" ||
    !/^[a-z][a-z0-9-]{0,39}$/.test(filter.source) ||
    (filter.kind !== "all" && !Object.hasOwn(coverageKinds, String(filter.kind))) ||
    !["all", "individual", "collective"].includes(String(filter.type))
  )
    throw new HttpsError("invalid-argument", "Filtro de cobertura inválido.");
  return filter as CoverageFilter;
}
export function selectCoverage(report: CoverageReport, filter: CoverageFilter) {
  const match = (issue: { source: string; kind: string }) =>
    isDisplayedAmendmentSource(issue.source) &&
    (filter.source === "all" || filter.source === issue.source) &&
    (filter.kind === "all" || filter.kind === issue.kind);
  const items = report.items
    .filter(
      (item) =>
        (filter.type === "all" || item.type === filter.type) &&
        (!filter.query || item.amendment.includes(filter.query)),
    )
    .map((item) => ({ ...item, issues: item.issues.filter(match) }))
    .filter((item) => item.issues.length);
  return {
    items,
    general: report.general.filter(match),
    total: items.length,
    issues: items.reduce((sum, item) => sum + item.issues.length, 0),
    options: {
      sources: [
        ...new Set([
          ...report.items.flatMap((item) => item.issues.map((issue) => issue.source)),
          ...report.general.map((notice) => notice.source),
        ]),
      ].filter(isDisplayedAmendmentSource).sort(),
    },
  };
}
export function encodeCoverage(report: CoverageReport) {
  const raw = Buffer.from(JSON.stringify(report));
  if (raw.length > 8_000_000)
    throw new HttpsError("resource-exhausted", "Reduza o recorte do diagnóstico.");
  const payload = gzipSync(raw).toString("base64"),
    parts = payload.match(/.{1,350000}/g) ?? [];
  if (parts.length > 32)
    throw new HttpsError("resource-exhausted", "Diagnóstico acima do limite de armazenamento.");
  return { parts, hash: hash(payload) };
}
export function decodeCoverage(parts: string[], expectedHash: string): CoverageReport {
  if (
    !parts.length ||
    parts.length > 32 ||
    parts.some((part) => typeof part !== "string" || part.length > 350000)
  )
    throw new HttpsError("failed-precondition", "Diagnóstico de cobertura inconsistente.");
  const payload = parts.join("");
  if (hash(payload) !== expectedHash)
    throw new HttpsError("failed-precondition", "Diagnóstico de cobertura inconsistente.");
  const report = JSON.parse(
    gunzipSync(Buffer.from(payload, "base64"), { maxOutputLength: 8_000_000 }).toString("utf8"),
  ) as CoverageReport;
  if (report.version !== 1 || !Array.isArray(report.items) || !Array.isArray(report.general))
    throw new HttpsError("failed-precondition", "Diagnóstico de cobertura incompatível.");
  return report;
}
export function coveragePdfBody(report: CoverageReport, filter: CoverageFilter, revision?: string) {
  const result = selectCoverage(report, filter);
  const date = (value: string | null) => {
    if (!value) return "não informada";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
    if (!/[Zz]|[+-]\d\d:\d\d$/.test(value))
      return value.replace("T", " ") + " (fuso não informado)";
    const time = new Date(value);
    return Number.isFinite(time.getTime())
      ? new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeStyle: "short",
          timeZone: "America/Sao_Paulo",
        }).format(time)
      : "não informada";
  };
  const lines = [
    `COBERTURA POR EMENDA - EXERCÍCIO ${report.year}`,
    `Retrato: ${date(report.generatedAt)}`,
    ...(revision ? [`Revisão do retrato: ${revision}`] : []),
    `Universo diagnosticado: ${report.totalAmendments} emenda(s) individuais e vínculos coletivos registrados no escopo.`,
    `Recorte: código ${filter.query || "todos"}; fonte ${filter.source === "all" ? "todas" : sourceLabels[filter.source] || filter.source}; pendência ${filter.kind === "all" ? "todas" : coverageKinds[filter.kind as CoverageKind] || filter.kind}; tipo ${filter.type === "all" ? "individuais e coletivas" : filter.type === "individual" ? "individuais" : "coletivas"}.`,
    `${result.total} emenda(s) afetada(s); ${result.issues} pendência(s).`,
    "",
  ];
  for (const item of result.items) {
    lines.push(
      `EMENDA ${item.amendment} - ${item.type === "collective" ? "Vínculo coletivo institucional" : "Individual"}`,
    );
    for (const issue of item.issues)
      lines.push(
        `${sourceLabels[issue.source] || issue.source}${issue.provider ? " / " + issue.provider : ""} - ${coverageKinds[issue.kind]} - ${issue.area}`,
        issue.reason,
        ...(issue.reference ? [`Proposta/programação/documento: ${issue.reference}`] : []),
        `Tentativa: ${date(issue.checkedAt)}; posição publicada: ${date(issue.sourcePublishedAt)}; último sucesso: ${date(issue.lastSuccessAt)}.`,
        issue.preserved ? "Registro anterior preservado." : "",
        `Evidências: ${issue.evidence.map((ref) => `${ref.source}:${ref.id}`).join("; ") || "projeção financeira e metadados do retrato"}`,
      );
    lines.push(
      `Indicadores confirmados no retrato: ${item.confirmed.map((metric) => `${metric.label}: ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(metric.amount)}`).join("; ") || "não individualizados neste diagnóstico"}`,
      "",
    );
  }
  lines.push("LIMITAÇÕES SEM IMPACTO INDIVIDUAL CONFIRMADO E CONTEXTO HISTÓRICO");
  for (const notice of result.general)
    lines.push(
      `${sourceLabels[notice.source] || notice.source}: ${notice.reason}`,
      `Tentativa: ${date(notice.checkedAt)}; posição: ${date(notice.sourcePublishedAt)}.`,
    );
  return lines.join("\n");
}
