import { createHash } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  readMandatoAuthorization,
  assertMandatoOperationalAction,
  mandatoAuthorizationError,
} from "./mandato-authorization";
import { readRace, readVoteOrigins, type VoteCandidate } from "./whatsapp-vote-origin";
import { stateNames } from "./whatsapp-election";
import { readMyResultInstagram } from "./instagram-analytics";
import {
  electoralBindingKey,
  hasCurrentMandateDefault,
  mandateDefaultFields,
  myResultYears,
  parliamentarianKey,
  readMandateHistoricalResult,
  readParliamentarianIdentity,
  resolveMandateDefault,
  type MyResultBinding,
} from "./mandato-my-result-identity";
import { readHistoricalVoteOrigins, readHistoricalValidVotes } from "./mandato-my-result-territory";
import { handleMyResultAnalysis, validateMyResultPeriod } from "./mandato-my-result-analysis";
import type { runMyResultAnalyst } from "./instagram-analytics";
import {
  handleMyResultInstagramConnection,
  type MyResultInstagramOauth,
} from "./mandato-my-result-instagram";

const readPermission = "politica.resultados.meu.read";
const managePermission = "politica.resultados.meu.manage";
const costPermission = "politica.resultados.custos.read";
const instagramPermission = "politica.instagram.read";
type Binding = MyResultBinding;
type Data = Record<string, any>;
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Consulta de resultado inválida.");
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const key = (binding: Binding | null) => (binding ? electoralBindingKey(binding) : hash(null));
const validVotes = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

export function parseMyResultBinding(input: unknown): Binding {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const q = input as Data;
  if (
    Object.keys(q).some(
      (field) => !["year", "office", "uf", "number", "sequence"].includes(field),
    ) ||
    ![2018, 2022, 2026].includes(q.year) ||
    (q.year !== 2026 && ![5, 6].includes(q.office)) ||
    ![1, 3, 5, 6, 7, 8].includes(q.office) ||
    typeof q.uf !== "string" ||
    !(Object.hasOwn(stateNames, q.uf) || (q.office === 1 && q.uf === "br")) ||
    (q.office === 8 && q.uf !== "df") ||
    (q.office === 7 && q.uf === "df") ||
    typeof q.number !== "string" ||
    !/^\d{2,5}$/.test(q.number) ||
    typeof q.sequence !== "string" ||
    !/^\d{1,18}$/.test(q.sequence)
  )
    invalid();
  return {
    year: q.year,
    office: q.office,
    uf: q.office === 1 ? "br" : q.uf,
    number: q.number,
    sequence: q.sequence,
  };
}
function savedBinding(tenant: Data, year?: number): Binding | null {
  if (year && tenant.myResultElections?.[year]?.binding) {
    const binding = parseMyResultBinding(tenant.myResultElections[year].binding);
    return binding.year === year ? binding : null;
  }
  if (year && (tenant.myResultBinding?.year ?? tenant.tseYear ?? 2026) !== year) return null;
  if (tenant.myResultBinding) return parseMyResultBinding(tenant.myResultBinding);
  if (
    !tenant.tseOfficeCode ||
    !tenant.tseUf ||
    !tenant.tseCandidateNumber ||
    !tenant.tseCandidateSequence
  )
    return null;
  return parseMyResultBinding({
    year: tenant.tseYear ?? 2026,
    office: Number(tenant.tseOfficeCode),
    uf: String(tenant.tseUf).toLowerCase(),
    number: String(tenant.tseCandidateNumber),
    sequence: String(tenant.tseCandidateSequence),
  });
}

/** Legacy cost basis: every non-cancelled expense belonging to this cabinet, across all periods. */
export function sumMyResultCosts(rows: Data[]) {
  let amountCents = 0;
  for (const row of rows) {
    if (row.status === "canceled") continue;
    const value =
      typeof row.totalValue === "number"
        ? row.totalValue
        : typeof row.totalValue === "string" && /^\d+(?:\.\d{1,2})?$/.test(row.totalValue)
          ? Number(row.totalValue)
          : NaN;
    if (!Number.isFinite(value) || value < 0) throw Error("Despesa incompatível.");
    amountCents += Math.round(value * 100);
    if (!Number.isSafeInteger(amountCents)) throw Error("Total incompatível.");
  }
  return {
    state: "available",
    amountCents,
    basis: "all_non_cancelled_expenses_all_periods",
    source: "campaignExpenses",
    expenseCount: rows.filter((row) => row.status !== "canceled").length,
  };
}

type Options = {
  enabled?: boolean;
  request?: typeof fetch;
  instagram?: typeof readMyResultInstagram;
  resolveDefault?: typeof resolveMandateDefault;
  historicalTerritory?: typeof readHistoricalVoteOrigins;
  historicalValidVotes?: typeof readHistoricalValidVotes;
  model?: typeof runMyResultAnalyst;
  now?: () => number;
  oauth?: MyResultInstagramOauth;
};
export async function handleMandatoMyResult(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: Options = {},
): Promise<Data> {
  if (!options.enabled)
    throw new HttpsError("failed-precondition", "Meu Resultado está indisponível neste ambiente.");
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const q = input as Data;
  const fields: Record<string, string[]> = {
    get: ["turn", "year", "start", "end"],
    territory: ["turn", "year"],
    instagram: ["year", "start", "end"],
    analyzeInstagram: ["year", "start", "end", "operationId"],
    beginInstagram: ["returnUrl", "operationId"],
    completeInstagram: ["returnUrl", "state", "code"],
    searchCandidate: ["office", "uf", "number"],
    saveBinding: ["binding", "expectedRevision", "operationId"],
    inspectOperation: ["operationId"],
  };
  if (
    q.version !== 1 ||
    !Object.hasOwn(fields, q.action) ||
    Object.keys(q).some((field) => !["version", "action", ...fields[q.action]].includes(field))
  )
    invalid();
  const mutation = q.action === "saveBinding";
  const analysis = q.action === "analyzeInstagram";
  validateMyResultPeriod(q.start, q.end);
  if (q.year !== undefined && !myResultYears.includes(q.year)) invalid();
  if (
    (mutation || analysis || q.action === "beginInstagram" || q.action === "inspectOperation") &&
    (typeof q.operationId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        q.operationId,
      ))
  )
    invalid();
  if (mutation && (!Number.isSafeInteger(q.expectedRevision) || q.expectedRevision < 0)) invalid();
  if (mutation && parseMyResultBinding(q.binding).year !== 2026) invalid();
  const turn = q.turn ?? 1;
  if (![1, 2].includes(turn)) invalid();
  async function authorize(tx?: FirebaseFirestore.Transaction) {
    const read = async (transaction: FirebaseFirestore.Transaction) => {
      const context = await readMandatoAuthorization(db, transaction, uid);
      const actor = context.actor;
      if (actor.policyVersion !== 2)
        throw new HttpsError("permission-denied", "Vínculo incompatível.");
      assertMandatoOperationalAction(context.actor, readPermission, context.tenantId);
      if (mutation || analysis || ["searchCandidate", "inspectOperation"].includes(q.action))
        assertMandatoOperationalAction(context.actor, managePermission, context.tenantId);
      if (["beginInstagram", "completeInstagram"].includes(q.action)) {
        assertMandatoOperationalAction(
          context.actor,
          "gabinete.integracoes.read",
          context.tenantId,
        );
        assertMandatoOperationalAction(
          context.actor,
          "gabinete.integracoes.manage",
          context.tenantId,
        );
      }
      return { ...context, actor };
    };
    try {
      return tx ? await read(tx) : await db.runTransaction(read, { readOnly: true });
    } catch (error) {
      return mandatoAuthorizationError(error);
    }
  }
  let context = await authorize();
  const tenantId = context.tenantId;
  let revision = context.tenant.myResultRevision ?? 0;
  const identity = (() => {
    try {
      return readParliamentarianIdentity(context.tenant);
    } catch {
      throw new HttpsError(
        "failed-precondition",
        "A identidade parlamentar do gabinete precisa ser corrigida.",
      );
    }
  })();
  const operationRef = db.doc(
    `mandatoMyResultOperations/${tenantId}/operators/${uid}/receipts/${q.operationId || "read"}`,
  );
  if (q.action === "inspectOperation") {
    const receipt = (await operationRef.get()).data();
    const current = await authorize();
    if (
      receipt?.permissions &&
      (receipt.permissions.some(
        (permission: string) => !current.actor.permissions.includes(permission),
      ) ||
        key(savedBinding(current.tenant, receipt.binding?.year)) !== key(receipt.binding))
    )
      throw new HttpsError("permission-denied", "O contexto autorizado da operação mudou.");
    return receipt?.result ?? { version: 1, status: "unknown", operationId: q.operationId };
  }
  const requestHash = mutation ? hash([q.expectedRevision, parseMyResultBinding(q.binding)]) : "";
  if (mutation) {
    const receipt = (await operationRef.get()).data();
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new HttpsError("aborted", "Operação já utilizada com outros dados.");
      await authorize();
      return receipt.result;
    }
  }
  if (identity && (mutation || q.action === "searchCandidate"))
    throw new HttpsError(
      "failed-precondition",
      "A candidatura é definida pelo parlamentar oficial do gabinete.",
    );
  if (
    identity &&
    !hasCurrentMandateDefault(
      context.tenant,
      identity,
      savedBinding(context.tenant, q.year),
      q.year,
    )
  ) {
    let resolved: Awaited<ReturnType<typeof resolveMandateDefault>> = null;
    try {
      resolved = await (options.resolveDefault ?? resolveMandateDefault)(
        identity,
        options.request ?? fetch,
        q.year,
      );
    } catch {
      resolved = null;
    }
    const latest = await authorize();
    const latestIdentity = readParliamentarianIdentity(latest.tenant);
    if (
      latest.tenantId !== tenantId ||
      !latestIdentity ||
      parliamentarianKey(latestIdentity) !== parliamentarianKey(identity)
    )
      throw new HttpsError("aborted", "O parlamentar do gabinete mudou. Atualize a tela.");
    if (!resolved)
      return {
        version: 1,
        state: "identity_pending",
        revision,
        parliamentarian: identity,
        year: q.year ?? myResultYears[0],
        years: myResultYears,
      };
    const verified = resolved;
    const binding = parseMyResultBinding(resolved.binding);
    if (
      ![5, 6].includes(binding.office) ||
      binding.uf !== identity.uf ||
      resolved.evidence.identityKey !== parliamentarianKey(identity) ||
      resolved.evidence.bindingKey !== electoralBindingKey(binding) ||
      (q.year !== undefined && binding.year !== q.year)
    )
      throw new HttpsError("unavailable", "A candidatura do parlamentar não foi confirmada.");
    context = await db.runTransaction(async (tx) => {
      const fresh = await authorize(tx);
      const freshIdentity = readParliamentarianIdentity(fresh.tenant);
      if (
        fresh.tenantId !== tenantId ||
        !freshIdentity ||
        parliamentarianKey(freshIdentity) !== parliamentarianKey(identity)
      )
        throw new HttpsError("aborted", "O parlamentar do gabinete mudou. Atualize a tela.");
      if (
        hasCurrentMandateDefault(
          fresh.tenant,
          freshIdentity,
          savedBinding(fresh.tenant, q.year),
          q.year,
        )
      )
        return fresh;
      if ((fresh.tenant.myResultRevision ?? 0) !== revision)
        throw new HttpsError("aborted", "A candidatura mudou. Atualize a tela.");
      const next = revision + 1;
      const priorDefault = savedBinding(fresh.tenant);
      const fields = {
        ...(!q.year || !priorDefault || priorDefault.year <= binding.year
          ? mandateDefaultFields({ ...verified, binding }, next)
          : {}),
        myResultRevision: next,
        myResultElections: {
          ...fresh.tenant.myResultElections,
          [binding.year]: { ...verified, binding },
        },
      };
      tx.update(db.doc(`tenants/${tenantId}`), {
        ...fields,
        myResultUpdatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(db.doc(`mandatoMyResultOperations/${tenantId}/defaultBindings/${next}`), {
        action: "resolveMandateDefault",
        binding,
        evidence: verified.evidence,
        revision: next,
        actorHash: hash(uid),
        createdAt: FieldValue.serverTimestamp(),
      });
      return { ...fresh, tenant: { ...fresh.tenant, ...fields } };
    });
    revision = context.tenant.myResultRevision;
  }
  const deadline = AbortSignal.timeout(50_000);
  const request = options.request ?? fetch;
  const fetchJson = async (url: string) => {
    const response = await request(url, {
      signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
    });
    if (!response.ok) throw Error("Fonte indisponível.");
    return response.json();
  };
  if (q.action === "searchCandidate" || mutation) {
    const selection = mutation
      ? parseMyResultBinding(q.binding)
      : parseMyResultBinding({
          year: 2026,
          office: q.office,
          uf: q.uf,
          number: q.number,
          sequence: "0",
        });
    let race;
    try {
      race = await readRace(selection.office, 1, selection.uf, fetchJson);
    } catch {
      throw new HttpsError("unavailable", "Não foi possível confirmar a candidatura no TSE.");
    }
    const matches = race.candidates.filter(
      (row) =>
        row.number === selection.number && (!mutation || row.sequence === selection.sequence),
    );
    if (matches.length !== 1)
      throw new HttpsError("failed-precondition", "Candidatura não confirmada neste recorte.");
    const candidate = matches[0];
    const binding = parseMyResultBinding({ ...selection, sequence: candidate.sequence });
    if (!mutation) {
      await authorize();
      return {
        version: 1,
        binding,
        candidate,
        source: race.source,
        checkedAt: new Date().toISOString(),
        revision,
      };
    }
    return db.runTransaction(async (tx) => {
      const latest = await authorize(tx);
      const receipt = (await tx.get(operationRef)).data();
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new HttpsError("aborted", "Operação já utilizada.");
        return receipt.result;
      }
      if (
        latest.tenantId !== tenantId ||
        (latest.tenant.myResultRevision ?? 0) !== q.expectedRevision
      )
        throw new HttpsError("aborted", "O vínculo foi alterado. Atualize a tela.");
      const result = {
        version: 1,
        status: "completed",
        operationId: q.operationId,
        revision: q.expectedRevision + 1,
      };
      tx.update(db.doc(`tenants/${tenantId}`), {
        myResultBinding: binding,
        myResultRevision: result.revision,
        myResultUpdatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(operationRef, {
        requestHash,
        result,
        actorUid: uid,
        createdAt: FieldValue.serverTimestamp(),
      });
      return result;
    });
  }
  const binding = savedBinding(context.tenant, q.year);
  if (!binding)
    return {
      version: 1,
      state: "not_linked",
      revision,
      year: q.year ?? myResultYears[0],
      years: myResultYears,
    };
  if (turn === 2 && ![1, 3].includes(binding.office)) invalid();
  const fingerprint = key(binding);
  async function revalidate(tx?: FirebaseFirestore.Transaction) {
    const latest = await authorize(tx);
    const latestIdentity = readParliamentarianIdentity(latest.tenant);
    if (
      latest.tenantId !== tenantId ||
      (identity &&
        (!latestIdentity || parliamentarianKey(latestIdentity) !== parliamentarianKey(identity))) ||
      key(savedBinding(latest.tenant, q.year)) !== fingerprint ||
      latest.actor.policyRevision !== context.actor.policyRevision ||
      latest.actor.revision !== context.actor.revision ||
      JSON.stringify(latest.actor.permissions) !== JSON.stringify(context.actor.permissions)
    )
      throw new HttpsError("aborted", "O acesso ou a candidatura mudou. Atualize a tela.");
  }
  if (q.action === "instagram") {
    const instagram = context.actor.permissions.includes(instagramPermission)
      ? await (options.instagram ?? readMyResultInstagram)(tenantId, q.start, q.end).catch(() => ({
          state: "unavailable",
        }))
      : { state: "forbidden" };
    await revalidate();
    return { version: 1, instagram };
  }
  if (["beginInstagram", "completeInstagram"].includes(q.action))
    return handleMyResultInstagramConnection(db, { uid: uid!, tenantId }, q, {
      ...options.oauth,
      revalidate,
    });
  if (analysis) {
    return handleMyResultAnalysis(
      db,
      { tenantId, uid: uid!, binding, permissions: context.actor.permissions },
      q,
      {
        revalidate,
        model: options.model,
        now: options.now,
        metrics: () => (options.instagram ?? readMyResultInstagram)(tenantId, q.start, q.end),
      },
    );
  }
  let candidate: VoteCandidate | null = null;
  let election: Data;
  try {
    const historical =
      binding.year !== 2026 ? await readMandateHistoricalResult(binding, fetchJson) : null;
    const race = historical ?? (await readRace(binding.office, turn, binding.uf, fetchJson));
    const matches = historical
      ? [historical.candidate]
      : ("candidates" in race ? race.candidates : []).filter(
          (row) => row.number === binding.number && row.sequence === binding.sequence,
        );
    if (matches.length !== 1 || !validVotes(matches[0].votes)) throw Error();
    candidate = matches[0];
    let percentEvidence: Data | null = null;
    if (historical) {
      try {
        const valid = await (options.historicalValidVotes ?? readHistoricalValidVotes)(binding, turn, request);
        if (!validVotes(valid.votes) || valid.votes <= 0 || candidate.votes > valid.votes) throw Error();
        candidate = { ...candidate, percent: Math.round(candidate.votes / valid.votes * 10000) / 100 };
        percentEvidence = { validVotes: valid.votes, source: valid.source, contentHash: valid.contentHash };
      } catch {
        // Missing or inconsistent denominator never invalidates the confirmed candidate total.
      }
    }
    election = {
      state: "available",
      candidate,
      source: race.source,
      sourceUpdatedAt: race.sourceUpdatedAt,
      ...(percentEvidence ? { percentEvidence } : {}),
      ...(historical ? { projectionSource: historical.projectionSource } : {}),
    };
  } catch {
    election = { state: "unavailable" };
  }
  if (q.action === "territory") {
    let territory: Data = { state: "unavailable" };
    if (candidate) {
      try {
        const result =
          binding.year !== 2026
            ? await (options.historicalTerritory ?? readHistoricalVoteOrigins)(
                binding,
                turn,
                candidate.votes,
                request,
              )
            : await readVoteOrigins(
                binding.office,
                turn,
                binding.uf,
                candidate,
                fetchJson,
                deadline,
              );
        if (result.rows.some((row) => !validVotes(row.votes))) throw Error();
        territory = {
          state:
            "state" in result
              ? result.state
              : result.rows.length === result.total
                ? "available"
                : "partial",
          ...result,
          rows: result.rows.sort(
            (a, b) => b.votes - a.votes || a.name.localeCompare(b.name, "pt-BR"),
          ),
        };
      } catch {
        /* An unavailable region source does not invalidate the election result. */
      }
    }
    await revalidate();
    return { version: 1, binding, turn, territory, checkedAt: new Date().toISOString() };
  }
  const [costs, instagram] = await Promise.all([
    (async () => {
      if (!context.actor.permissions.includes(costPermission)) return { state: "forbidden" };
      try {
        const snapshot = await db
          .collection("campaignExpenses")
          .where("tenantId", "==", tenantId)
          .limit(5001)
          .get();
        if (snapshot.size > 5000) return { state: "partial" };
        const total = sumMyResultCosts(snapshot.docs.map((doc) => doc.data()));
        return {
          ...total,
          costPerVoteCents:
            candidate && candidate.votes > 0
              ? Math.round(total.amountCents / candidate.votes)
              : null,
        };
      } catch {
        return { state: "unavailable" };
      }
    })(),
    (async () => {
      if (!context.actor.permissions.includes(instagramPermission)) return { state: "forbidden" };
      try {
        return await (options.instagram ?? readMyResultInstagram)(tenantId, q.start, q.end);
      } catch {
        return { state: "unavailable" };
      }
    })(),
  ]);
  await revalidate();
  return {
    version: 1,
    state: "linked",
    ...(identity ? { parliamentarian: identity } : {}),
    binding,
    photoUrl:
      identity?.source === "camara"
        ? `https://www.camara.leg.br/internet/deputado/bandep/${identity.id}.jpg`
        : null,
    year: binding.year,
    years: myResultYears,
    ...(identity
      ? {
          unavailableYears:
            (
              context.tenant.myResultElections?.[binding.year]?.evidence ??
              context.tenant.myResultIdentityEvidence
            )?.unavailableYears ?? [],
        }
      : {}),
    revision,
    turn,
    election,
    costs,
    instagram,
    checkedAt: new Date().toISOString(),
  };
}
