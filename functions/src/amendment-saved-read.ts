import {encodeCoverage,type CoverageReport} from "./amendment-coverage";
import {enrichDashboard} from "./amendment-dashboard-indicators";
import { createHash } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import type {
  DocumentData,
  DocumentReference,
  Transaction,
} from "firebase-admin/firestore";
import {
  amendmentScopeHash,
  verifiedAmendmentAuthorScope,
  cacheFreshness,
} from "./amendment-cache";
import {
  identifyAmendmentPrograms,
  type TransferProgramIdentity,
} from "./amendment-program";
import { projectMandatoBudgetOrgans } from "./mandato-budget-organs";
import {
  projectAmendmentFinancials,
  type FinancialSourceCoverage,
} from "./amendment-financial-projection";
import { coverageForAmendment } from "./amendment-source-coverage";
import type { Evidence, Unified } from "./amendments-unified";
import { summarizeAmendment } from "./amendment-card/summary";
import type { Unified as CardInput } from "./amendment-card/amendments-types";

import { encodeDashboard, decodeDashboard, compactDashboard, dashboardProjection, type SavedDashboardSummary } from "./amendment-dashboard";
import { projectMandatoBudgetSummary } from "./mandato-budget-summary";
import { sourceIsPartial } from "./amendment-public-policy";
import { isDisplayedAmendmentSource } from "./amendment-card/source-visibility";

export const pageSize = 20;
const invalid = () => {
  throw new HttpsError("invalid-argument", "Filtro de consulta inválido.");
};
const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const fold = (v: string) => v.trim().toLocaleLowerCase("pt-BR");
const unique = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort();
type Organ = { key: string; name: string; year: number };

export function projectSavedRow(
  input: Unified,
  programs: readonly TransferProgramIdentity[],
  sources: FinancialSourceCoverage[],
  date: Date,
) {
  const code = input.amendment,
    year = Number(code.slice(0, 4));
  const records = input.rows.filter(
    (r) => r.amendment === code && (r.year === undefined || r.year === year),
  );
  const fns = sources.find((s) => s.source === "investsus-fns") as
    | (FinancialSourceCoverage & {
        failedTargets?: { code?: string; message?: string }[];
        deferredTargets?: { code?: string; message?: string }[];
      })
    | undefined;
  const row = {
    ...input,
    rows: records,
    programIdentities: identifyAmendmentPrograms(
      { ...input, rows: records },
      programs,
    ),
    financial: projectAmendmentFinancials(
      code,
      records,
      coverageForAmendment(sources, code, fns),
    ),
  };
  const card = summarizeAmendment(row as unknown as CardInput, date);
  const record =
    records.find((r) => r.beneficiary || r.municipality) ?? records[0];
  const beneficiary =
    record?.beneficiary ||
    row.essential.beneficiaries[0] ||
    "Beneficiário não informado";
  const municipality = record?.municipality || "",
    uf = record?.uf || "";
  const program =
    card.identities.map((p) => p.name || p.code).join(" / ") ||
    "Programa não identificado";
  const value = (key: "budget" | "indications" | "paid" | "committed") =>
    row.financial.metrics[key].coverage === "confirmed"
      ? row.financial.metrics[key].amount
      : null;
  const listed = {
    code,
    year,
    rp: row.essential.rp || "RP não informado",
    status: row.paymentStatus,
    beneficiary,
    municipality,
    uf,
    program,
    budget: value("budget"),
    indicated: value("indications"),
    paid: value("paid"),
    committed: value("committed"),
    source: "Retrato individual",
    conflict: row.conflicts.length > 0,
    collective: false as const,
    card,
  };
  const organs = projectMandatoBudgetOrgans([row], false).organs.map(
    ({ key, name, year }) => ({ key, name, year }),
  );
  const programSearch = [program, ...card.identities.map((p) => p.code)].join(
    " ",
  );
  const index = {
    code,
    year,
    program: programSearch,
    status: row.paymentStatus,
    budget: listed.budget,
    paid: listed.paid,
    committed: listed.committed,
    conflict: listed.conflict,
    organs,
    ufs: unique(records.map((r) => r.uf || "")),
    places: unique(
      records
        .filter((r) => r.municipality)
        .map((r) => r.municipality + " · " + (r.uf || "")),
    ),
    paymentDate: row.lastPaymentDate || "",
    search: fold(
      [
        code,
        beneficiary,
        programSearch,
        ...new Set(
          records
            .flatMap((r) => [
              r.beneficiary,
              r.beneficiaryDocument,
              r.beneficiaryDocument?.replace(/\D/g, ""),
              r.detail,
              r.municipality,
              r.uf,
            ])
            .filter(Boolean),
        ),
      ].join(" "),
    ),
  };
  return { row, listed, index };
}
type Projected = ReturnType<typeof projectSavedRow>;
type Index = Projected["index"];
type Filters = {
  query: string;
  program: string;
  status: string;
  organ: string;
  ufs: string[];
  municipalities: string[];
  tracked: string[] | null;
  onlyConflict: boolean;
};
export function searchFilters(raw: DocumentData = {}): Filters {
  function string(key: string) {
    const v = raw[key] ?? "";
    if (typeof v !== "string" || v.length > 500) invalid();
    return key === "query" &&
      /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(v.trim())
      ? v.replace(/\D/g, "")
      : fold(v);
  }
  function strings(key: string) {
    const v = raw[key] ?? [];
    if (
      !Array.isArray(v) ||
      v.length > 5000 ||
      v.some((s) => typeof s !== "string" || s.length > 200)
    )
      invalid();
    return v as string[];
  }
  return {
    query: string("query"),
    program: string("program"),
    status: string("status"),
    organ: string("organ"),
    ufs: strings("ufs"),
    municipalities: strings("municipalities"),
    tracked: raw.tracked == null ? null : strings("tracked"),
    onlyConflict: raw.onlyConflict === true,
  };
}
export function matchesSearch(i: Index, f: Filters) {
  return (
    (!f.query || i.search.includes(f.query)) &&
    (!f.program || fold(i.program).includes(f.program)) &&
    (!f.organ || i.organs.some((o) => fold(o.key) === f.organ)) &&
    (!f.ufs.length || i.ufs.some((u) => f.ufs.includes(u))) &&
    (!f.municipalities.length ||
      i.places.some((p) => f.municipalities.includes(p))) &&
    (!f.onlyConflict || i.conflict) &&
    (f.tracked === null || f.tracked.includes(i.code)) &&
    (!f.status ||
      f.status === "all" ||
      (f.status === "paid"
        ? (i.paid ?? 0) > 0
        : f.status === "committed"
          ? (i.committed ?? 0) > 0
          : fold(i.status).includes(f.status)))
  );
}

// Immutable generation. Only the final metadata transaction makes these records visible.
export async function stageSavedRevision(
  scope: DocumentReference,
  rows: Unified[],
  programs: TransferProgramIdentity[],
  sources: FinancialSourceCoverage[],
  date: Date,
  dashboard?: SavedDashboardSummary,
  coverage?: CoverageReport,
) {
  const projected = rows.map((row) =>
    projectSavedRow(row, programs, sources, date),
  );
  const revision = digest([
    3,
    sources,
    projected.map((p) => [p.row, p.listed]),
    dashboard ?? null,
    coverage ?? null,
  ]);
  for (const item of projected) Object.assign(item.listed, {coverageIssueCount: coverage ? coverage.items.find(row=>row.amendment===item.row.amendment)?.issues.length??0 : null});
  const generation = scope.collection("consultations").doc(revision);
  if ((await generation.get()).exists) return revision;
  const writes: (() => Promise<unknown>)[] = [];
  // Read one small index page for typical mandates; bound pages by encoded bytes.
  let page: Index[] = [],
    bytes = 0,
    sequence = 0;
  function flush() {
    if (page.length) {
      const ref = generation.collection("index").doc(String(sequence++)),
        items = page;
      writes.push(() => ref.set({ items }));
    }
    page = [];
    bytes = 0;
  }
  for (const { row, listed, index } of projected) {
    const size = Buffer.byteLength(JSON.stringify(index));
    if (bytes + size > 400_000) flush();
    page.push(index);
    bytes += size;
    const ref = generation.collection("cards").doc(row.amendment);
    writes.push(
      () => ref.set(JSON.parse(JSON.stringify(listed))),
      () =>
        generation
          .collection("evidence")
          .doc(row.amendment)
          .set(savedEvidence(row)),
      () =>
        generation
          .collection("details")
          .doc(row.amendment)
          .set(JSON.parse(JSON.stringify({ row }))),
    );
  }
  flush();
  if (dashboard) {
    const encoded = encodeDashboard(dashboard);
    encoded.parts.forEach((payload, index) => writes.push(() => generation.collection("dashboardParts").doc(String(index)).set({payload})));
    writes.push(() => generation.collection("dashboard").doc("summary").set({version: 1, year: dashboard.year,
      parts: encoded.parts.length, hash: encoded.hash}));
  }
  if (coverage) {
    const encoded = encodeCoverage(coverage);
    encoded.parts.forEach((payload,index)=>writes.push(()=>generation.collection("coverageParts").doc(String(index)).set({payload})));
    writes.push(()=>generation.collection("coverage").doc("summary").set({version:1,year:coverage.year,parts:encoded.parts.length,hash:encoded.hash}));
  }
  for (let i = 0; i < writes.length; i += 20)
    await Promise.all(writes.slice(i, i + 20).map((write) => write()));
  await generation.set({
    sources: JSON.parse(JSON.stringify(sources)),
    count: rows.length,
  });
  return revision;
}

export function savedAuthorCode(
  owner: DocumentData,
  config: DocumentData | undefined,
  year: number,
  strict = false,
) {
  const own = verifiedAmendmentAuthorScope(owner, config, year);
  // Old monitors recorded the official author and exercise before fingerprints were introduced.
  const prior = Array.isArray(config?.activeScopes)
    ? config.activeScopes.filter((s) => s?.year === year)
    : [];
  const registered =
    owner?.source === "camara" && /^\d+$/.test(String(owner.id))
      ? owner.budgetAuthorCode
      : null;
  const legacyAuthor =
    !strict &&
    !config?.identityFingerprint &&
    prior.length === 1 &&
    prior[0].authorCode === registered &&
    prior[0].verified !== false &&
    /^[a-f0-9]{64}$/.test(prior[0].scope)
      ? registered
      : null;
  const code = own?.authorCode ?? legacyAuthor;
  return typeof code === "string" && /^\d{4}$/.test(code) ? code : null;
}

export async function readScope(
  tx: Transaction,
  monitor: DocumentReference,
  owner: DocumentData,
  config: DocumentData | undefined,
  year: number,
  strict = false,
) {
  const code = savedAuthorCode(owner, config, year, strict);
  if (!code) return null;
  let ref = monitor.collection("scopes").doc(amendmentScopeHash(year, code));
  let data = (await tx.get(ref)).data();
  if (!data && !strict) {
    ref = monitor.collection("scopes").doc(amendmentScopeHash(year, code, 1));
    data = (await tx.get(ref)).data();
  }
  if (
    !data ||
    ![1, 2].includes(data.schemaVersion) ||
    data.year !== year ||
    data.authorCode !== code ||
    !data.generatedAt?.toMillis ||
    (strict && data.schemaVersion !== 2)
  )
    return null;
  const revision: string =
    data.consultationRevision || "legacy-" + data.generatedAt.toMillis();
  const sources: FinancialSourceCoverage[] =
    (data.consultationSources ||
    Object.entries(data.sourceStatuses || {}).map(([source, status]) => ({
      source,
      status: String(status),
    }))).filter((entry: FinancialSourceCoverage) => isDisplayedAmendmentSource(entry.source));
  const freshness = cacheFreshness({
    ...data,
    schemaVersion: data.schemaVersion,
    generatedAt: data.generatedAt.toMillis(),
    lastAttemptAt: data.lastAttemptAt?.toMillis?.() ?? null,
    lastSuccessAt: data.lastSuccessAt?.toMillis?.() ?? null,
  });
  if (data.schemaVersion === 1)
    Object.assign(freshness, {
      cacheStatus: "partial",
      partial: true,
      stale: true,
    });
  return {
    ref,
    year,
    code,
    revision,
    legacy: !data.consultationRevision,
    lastSiopRevision: typeof data.lastSiopRevision === 'string' && /^[a-f0-9]{64}$/.test(data.lastSiopRevision) ? data.lastSiopRevision : null,
    dashboardObservations: data.dashboardObservations,
    meta: {
      ...freshness,
      partial: freshness.partial || data.schemaVersion === 1,
      year,
      sources,
    },
    generation: ref.collection("consultations").doc(revision),
  };
}
export type Scope = NonNullable<Awaited<ReturnType<typeof readScope>>>;
function validRow(
  row: Unified | undefined,
  scope: Scope,
  code: string,
): row is Unified {
  return (
    !!row &&
    row.amendment === code &&
    code.startsWith(String(scope.year) + scope.code) &&
    /^\d{12}$/.test(code) &&
    row.essential?.year === scope.year
  );
}
async function legacyPrograms(
  tx: Transaction,
  scope: Scope,
  programScope: unknown,
) {
  if (typeof programScope !== "string") return [];
  const data = (
    await tx.get(
      scope.ref.parent
        .parent!.collection("sources")
        .doc("programas-transferegov"),
    )
  ).data();
  return data?.scope === programScope && Array.isArray(data.rows)
    ? data.rows
    : [];
}
export async function readSavedDetail(
  tx: Transaction,
  scope: Scope | null,
  code: string,
  revision?: string,
  programScope?: unknown,
) {
  if (
    !scope ||
    !/^\d{12}$/.test(code) ||
    !code.startsWith(String(scope.year) + scope.code)
  )
    throw new HttpsError("not-found", "Emenda indisponível neste retrato.");
  if (revision && revision !== scope.revision)
    throw new HttpsError(
      "failed-precondition",
      "O retrato mudou. Atualize a consulta.",
    );
  const doc = (
    await tx.get(
      (scope.legacy
        ? scope.ref.collection("amendments")
        : scope.generation.collection("details")
      ).doc(code),
    )
  ).data();
  if (doc?.active === false || !validRow(doc?.row, scope, code))
    throw new HttpsError("not-found", "Emenda indisponível neste retrato.");
  const row = scope.legacy
    ? projectSavedRow(
        doc.row,
        await legacyPrograms(tx, scope, programScope),
        scope.meta.sources,
        new Date(scope.meta.generatedAt!),
      ).row
    : (doc.row as Projected["row"]);
  return {
    row,
    rows: row.rows,
    financial: row.financial,
    sources: scope.meta.sources,
    revision: scope.revision,
  };
}
export async function readCards(
  tx: Transaction,
  scope: Scope,
  codes: string[],
  programScope?: unknown,
) {
  if (!codes.length) return [];
  const refs = codes.map((code) =>
    (scope.legacy
      ? scope.ref.collection("amendments")
      : scope.generation.collection("cards")
    ).doc(code),
  );
  const docs = await tx.getAll(...refs);
  const programs = scope.legacy
    ? await legacyPrograms(tx, scope, programScope)
    : [];
  return docs.map((d, i) => {
    const data = d.data();
    if (
      !data ||
      data.active === false ||
      !codes[i].startsWith(String(scope.year) + scope.code)
    )
      return null;
    const listed = scope.legacy
      ? validRow(data.row, scope, codes[i])
        ? projectSavedRow(
            data.row,
            programs,
            scope.meta.sources,
            new Date(scope.meta.generatedAt!),
          ).listed
        : null
      : data.code === codes[i]
        ? (data as Projected["listed"])
        : null;
    return listed
      ? {
          ...listed,
          revision: scope.revision,
          partial: scope.meta.partial || scope.meta.stale,
        }
      : null;
  });
}
export async function searchSaved(
  tx: Transaction,
  scopes: Scope[],
  filters: Filters,
  page: number,
  programScope?: unknown,
) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) invalid();
  const oldCards = new Map<string, Projected["listed"]>();
  const indexes = await Promise.all(
    scopes.map(async (scope) => {
      if (!scope.legacy)
        return (
          await tx.get(scope.generation.collection("index"))
        ).docs.flatMap((d) => d.get("items") as Index[]);
      const programs = await legacyPrograms(tx, scope, programScope);
      const docs = await tx.get(scope.ref.collection("amendments"));
      return docs.docs.flatMap((d) => {
        if (d.get("active") === false || !validRow(d.get("row"), scope, d.id))
          return [];
        const value = projectSavedRow(
          d.get("row"),
          programs,
          scope.meta.sources,
          new Date(scope.meta.generatedAt!),
        );
        oldCards.set(d.id, value.listed);
        return [value.index];
      });
    }),
  );
  const all = indexes.flat(),
    matches = all
      .filter((i) => matchesSearch(i, filters))
      .sort(
        (a, b) =>
          b.year - a.year ||
          b.paymentDate.localeCompare(a.paymentDate) ||
          a.code.localeCompare(b.code),
      );
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(matches.length / pageSize)),
  );
  const visible = matches.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const rows = (
    await Promise.all(
      scopes.map((scope) => {
        const codes = visible
          .filter((i) => i.year === scope.year)
          .map((i) => i.code);
        return scope.legacy
          ? codes.map((code) => ({
              ...oldCards.get(code)!,
              revision: scope.revision,
              partial: scope.meta.partial || scope.meta.stale,
            }))
          : readCards(tx, scope, codes);
      }),
    )
  )
    .flat()
    .filter((r) => r !== null);
  const organs = new Map<string, Organ>(
    all.flatMap((i) => i.organs.map((o) => [o.key, o] as const)),
  );
  return {
    rows: visible.map((i) => rows.find((r) => r.code === i.code)!),
    page: currentPage,
    total: all.length,
    matched: matches.length,
    budget:
      matches.length && matches.every((i) => i.budget !== null)
        ? matches.reduce((s, i) => s + Math.round(i.budget! * 100), 0) / 100
        : null,
    organs: [...organs.values()],
    ufs: unique(all.flatMap((i) => i.ufs)),
    municipalities: unique(all.flatMap((i) => i.places)),
    snapshots: scopes.map((s) => s.meta),
  };
}

export function savedOrders(records: readonly Evidence[]) {
  const orders = new Map<
    string,
    {
      number: string;
      dates: Set<string>;
      sources: Set<string>;
      proposals: Set<string>;
    }
  >();
  for (const r of records) {
    const add = (
      number: string,
      date: string | undefined,
      proposal?: string,
    ) => {
      if (!number) return;
      const key = number.trim().toUpperCase();
      const found = orders.get(key) ?? {
        number: key,
        dates: new Set<string>(),
        sources: new Set<string>(),
        proposals: new Set<string>(),
      };
      if (date) found.dates.add(date);
      found.sources.add(r.source);
      if (proposal) found.proposals.add(proposal);
      orders.set(key, found);
    };
    const proposal = r.proposalNumber || r.proposalId;
    for (const order of r.proposalBankOrders ?? [])
      add(order.number, order.date, proposal);
    if (
      r.source === "transparencia" &&
      /^(?:\d{11})?\d{4}OB\d{6}$/i.test(r.documentCode || "")
    )
      add(r.documentCode!, r.date);
    else if (r.bankOrderNumber)
      add(
        r.bankOrderNumber,
        r.bankOrderDate || r.date,
        r.objectStage === "proposal" &&
          r.documentAttribution !== "membership_only"
          ? proposal
          : undefined,
      );
    else if (
      r.source === "fnas" &&
      r.operationKind === "fund_transfer" &&
      r.instrumentId
    )
      add(r.instrumentId, r.date);
  }
  return [...orders.values()]
    .sort((a, b) => a.number.localeCompare(b.number))
    .map((o) => ({
      number: o.number,
      dates: [...o.dates],
      sources: [...o.sources],
      proposals: [...o.proposals],
    }));
}

function savedEvidence(row: Projected["row"]) {
  const fields = ["budget", "committed", "paidInYear", "remainsPaid"] as const;
  const metrics = Object.fromEntries(
    fields.map((key) => {
      const { amount, coverage } = row.financial.metrics[key];
      return [key, { amount, coverage }];
    }),
  );
  return {
    code: row.amendment,
    year: row.essential.year,
    metrics,
    orders: savedOrders(row.rows),
  };
}
export async function readSavedEvidence(
  tx: Transaction,
  scope: Scope,
  code: string,
  programScope?: unknown,
) {
  if (
    !/^\d{12}$/.test(code) ||
    !code.startsWith(String(scope.year) + scope.code)
  )
    throw new HttpsError("not-found", "Emenda indisponível.");
  if (scope.legacy)
    return savedEvidence(
      (await readSavedDetail(tx, scope, code, undefined, programScope)).row,
    );
  const doc = await tx.get(scope.generation.collection("evidence").doc(code));
  const evidence = doc.data() as ReturnType<typeof savedEvidence> | undefined;
  if (!evidence || evidence.code !== code || evidence.year !== scope.year)
    throw new HttpsError("not-found", "Emenda indisponível neste retrato.");
  return evidence;
}

/** Authorized revision read. Old revisions remain readable without external collection. */
export async function readSavedDashboard(tx: Transaction, scope: Scope) {
  const snapshot = await tx.get(scope.generation.collection("dashboard").doc("summary"));
  const metadata = snapshot.data();
  if (!metadata) return null;
  if (metadata.version !== 1 || metadata.year !== scope.year || !Number.isInteger(metadata.parts) || metadata.parts < 1 || metadata.parts > 40)
    throw new HttpsError("failed-precondition", "Resumo executivo incompatível.");
  const docs = await tx.getAll(...Array.from({length: metadata.parts}, (_, i) => scope.generation.collection("dashboardParts").doc(String(i))));
  const executiveSummary = decodeDashboard(docs.map(doc => doc.get("payload")), metadata.hash);
  if (executiveSummary.year !== scope.year) throw new HttpsError("failed-precondition", "Resumo fora do exercício autorizado.");
  return {...scope.meta, rows: [], page: 1, hasMore: false, total: executiveSummary.amendments,
    executiveSummary:enrichDashboard(executiveSummary,scope.meta.generatedAt!,scope.revision,scope.dashboardObservations), revision: scope.revision, readMode: "materialized" as const};
}

/** Only previous successful revisions of the same authorized scope are candidates. */
async function* previousSiopPortraits(tx: Transaction, scope: Scope) {
  const collection = scope.ref.collection('consultations');
  const documents = scope.lastSiopRevision ? [await tx.get(collection.doc(scope.lastSiopRevision))] :
    (await tx.get(collection.select('sources', 'count').limit(101))).docs;
  if (documents.length > 100) return;
  const candidates = documents.flatMap(doc => {
    const sources = (doc.get('sources') as FinancialSourceCoverage[] | undefined)?.filter(source => isDisplayedAmendmentSource(source.source));
    const siop = sources?.find(source => source.source === 'siop' && source.status === 'ok');
    const observedAt = doc.createTime?.toMillis() ?? 0;
    if (!sources || !siop?.successAt || !observedAt || !doc.get('count') ||
      (doc.id !== scope.revision && observedAt > (scope.meta.generatedAt ?? 0))) return [];
    return [{doc, sources, observedAt, successAt: siop.successAt}];
  }).sort((a,b) => b.observedAt - a.observedAt);
  for (const {doc, sources, observedAt, successAt} of candidates) {
    const details = await tx.get(doc.ref.collection('details'));
    if (details.size !== doc.get('count')) continue;
    const rows = details.docs.map(detail => detail.get('row') as Unified);
    if (rows.some((row, index) => !validRow(row, scope, details.docs[index].id)) || !rows.some(row => row.rows.some(record => record.source === 'siop'))) continue;
    yield {doc, sources, observedAt, successAt, rows};
  }
}

/** Historical beneficiaries are discovery references, not newly collected SIOP values. */
export async function readPreviousSiopReferences(tx: Transaction, scope: Scope) {
  for await (const {doc, successAt, rows} of previousSiopPortraits(tx, scope)) {
    const records = rows.flatMap(row => row.rows.filter(record =>
      record.source === 'siop' && record.amendment === row.amendment &&
      (record.year === undefined || record.year === scope.year)));
    if (records.length) return {rows: records, revision: doc.id, successAt};
  }
  return null;
}

/** Recover a previously observed, scoped portrait when the active SIOP data disappeared. */
export async function readPreviousSiopDashboard(tx: Transaction, scope: Scope) {
  const activeSiop = scope.meta.sources.find(source => source.source === 'siop');
  if (activeSiop?.status === 'ok') return null;
  for await (const {doc, sources, observedAt, rows} of previousSiopPortraits(tx, scope)) {
    const previousScope = {...scope, revision: doc.id, generation: doc.ref,
      meta: {...scope.meta, generatedAt: observedAt, sources, stale: true, partial: true, cacheStatus: 'partial' as const}};
    const saved = await readSavedDashboard(tx, previousScope);
    const projected = saved?.executiveSummary ?? enrichDashboard(compactDashboard(projectMandatoBudgetSummary(
      {year: scope.year, authorCode: scope.code}, dashboardProjection(rows, sources, []),
      !sources.some(source => sourceIsPartial(source.status)))), observedAt, doc.id, scope.dashboardObservations);
    if (!projected.metrics.find(metric => metric.key === 'budget')?.contributions.some(item => item.coverage === 'confirmed' && item.amount !== null)) continue;
    const currentStatus = activeSiop?.status === 'not_configured' ? 'acesso não utilizado na última coleta' : 'coleta indisponível ou incompleta';
    return {...previousScope.meta, rows: [], page: 1, hasMore: false, total: projected.amendments,
      executiveSummary: projected, revision: doc.id, readMode: 'historical' as const,
      message: `Retrato anterior recuperado. SIOP: ${currentStatus}. Para obter dados atuais, atualize as fontes com uma conta que tenha acesso SIOP configurado.`};
  }
  return null;
}
