import { object, uuid, type ContractSource, type WorkbenchScope, type Wire } from "../../lib/mandato-workbench";

const template = {
  version: "event_feedback_v1",
  title: "Avaliação operacional do evento",
  questions: [
    { id: "organization", text: "Como você avalia a organização do evento?" },
    { id: "accessibility", text: "Como você avalia as condições de acesso ao local?" },
    { id: "information", text: "Como você avalia as informações práticas sobre o evento?" },
  ],
  scale: { min: 1, max: 5, minLabel: "Muito ruim", maxLabel: "Muito boa" },
  consent: "Usar estas respostas para avaliar a organização deste evento. Participação opcional; não autoriza mensagens. Resposta vinculada à inscrição, sem identidade verificada. É possível retirá-la pelo comprovante.",
} as const;
const keys = template.questions.map(row => row.id);
type Survey = { eventId: string; surveyId: string; revision: number; state: "draft" | "open" | "closed";
  eventRevision: number; responseCount: number; activeResponses: number; histogram: Record<string, number[]> };
function fail(code: string): never { throw Object.assign(new Error("Pesquisa operacional TEST"), { code: `functions/${code}` }); }
const histogram = () => Object.fromEntries(keys.map(key => [key, [0, 0, 0, 0, 0]]));

/** Same-session C08 fixture. The remote Callable remains the authority outside TEST. */
export function withOperationalSurveyFixture(delegate: ContractSource, scope: WorkbenchScope): ContractSource {
  const surveys = new Map<string, Survey>(),
    receipts = new Map<string, { input: string; result: Wire }>(),
    invites = new Map<string, { eventId: string; surveyId: string; registrationId: string;
      eventRevision: number; surveyRevision: number; expiresAt: number }>(),
    responses = new Map<string, { answers: Record<string, number>; token: string; withdrawn: boolean }>(),
    withdrawals = new Map<string, string>();
  const key = (eventId: string, surveyId: string) => `${eventId}:${surveyId}`;
  const canRead = () => !!scope.uid && !!scope.tenantId && scope.permissions.includes("politica.segmentos.read");
  const canWrite = () => canRead() && scope.permissions.includes("politica.comunicacao.send");
  const projection = (row: Survey) => ({ version: 1, surveyId: row.surveyId, revision: row.revision,
    state: row.state, template, responseCount: row.responseCount, activeResponses: row.activeResponses,
    statistics: row.activeResponses >= 5 ? structuredClone(row.histogram) : null,
    statisticsState: row.activeResponses >= 5 ? "available" : "insufficient_responses",
    minimumResponses: 5, identityStatus: "REGISTRATION_CAPABILITY_ONLY", messaging: "not_configured" });
  async function event(eventId: string): Promise<Wire & { revision: number; active: boolean; title: string }> {
    const value = await delegate.request("events", { version: 1, action: "getEvent", eventId });
    if (!object(value) || value.id !== eventId || typeof value.revision !== "number" ||
      typeof value.active !== "boolean" || typeof value.title !== "string") fail("not-found");
    return value as Wire & { revision: number; active: boolean; title: string };
  }
  async function registered(eventId: string, registrationId: string) {
    let afterId: string | null = null;
    for (let page = 0; page < 250; page++) {
      const value = await delegate.request("events", { version: 1, action: "listRegistrations", eventId,
        limit: 20, ...(afterId ? { afterId } : {}) });
      if (!object(value) || !Array.isArray(value.items)) fail("unavailable");
      const row = value.items.find(item => object(item) && item.id === registrationId);
      if (row) return object(row) && row.state === "registered";
      afterId = typeof value.nextAfterId === "string" ? value.nextAfterId : null;
      if (!afterId) return false;
    }
    fail("unavailable");
  }
  return { async request(service, input) {
    if (service !== "surveys") return delegate.request(service, input);
    const q = input as Wire, action = String(q.action), eventId = String(q.eventId ?? ""),
      surveyId = String(q.surveyId ?? ""), operationId = String(q.operationId ?? "");
    const allowed: Record<string, string[]> = {
      listSurveys: ["eventId", "afterId", "limit"], getSurvey: ["eventId", "surveyId"],
      saveSurvey: ["eventId", "surveyId", "operationId", "expectedRevision", "state", "templateVersion"],
      createSurveyInvite: ["eventId", "surveyId", "registrationId", "operationId", "expiresAt"],
      inspectOperation: ["eventId", "operationId"], getPublicSurvey: ["token"],
      respond: ["token", "answers", "consentVersion", "consent"], withdrawResponse: ["token"],
    };
    if (q.version !== 1 || !allowed[action] || Object.keys(q).some(field => !["version", "action", ...allowed[action]].includes(field))) fail("invalid-argument");
    if (action === "withdrawResponse") {
      const responseKey = withdrawals.get(String(q.token)), response = responseKey ? responses.get(responseKey) : undefined;
      if (!response) fail("failed-precondition");
      if (!response.withdrawn) {
        response.withdrawn = true;
        const [eventId, surveyId] = responseKey!.split(":"), row = surveys.get(key(eventId, surveyId));
        if (!row) fail("failed-precondition");
        row.activeResponses--;
        for (const field of keys) row.histogram[field][response.answers[field] - 1]--;
      }
      return { version: 1, status: "withdrawn" };
    }
    if (action === "getPublicSurvey" || action === "respond") {
      const invite = invites.get(String(q.token));
      if (!invite || invite.expiresAt <= Date.now()) fail("failed-precondition");
      const current = await event(invite.eventId), row = surveys.get(key(invite.eventId, invite.surveyId));
      if (!row || row.state !== "open" || row.revision !== invite.surveyRevision ||
        current.revision !== invite.eventRevision || current.active !== true ||
        !await registered(invite.eventId, invite.registrationId)) fail("failed-precondition");
      if (action === "getPublicSurvey") return { version: 1, title: current.title, template,
        identityStatus: "REGISTRATION_CAPABILITY_ONLY" };
      if (q.consent !== true || q.consentVersion !== template.version || !object(q.answers)) fail("invalid-argument");
      const answers = q.answers;
      if (Object.keys(answers).length !== 3 || keys.some(field => !Number.isInteger(answers[field]) ||
          Number(answers[field]) < 1 || Number(answers[field]) > 5)) fail("invalid-argument");
      const responseKey = `${invite.eventId}:${invite.surveyId}:${invite.registrationId}`,
        existing = responses.get(responseKey), answer = q.answers as Record<string, number>;
      if (existing && JSON.stringify(existing.answers) !== JSON.stringify(answer)) fail("aborted");
      if (!existing) {
        if (row.responseCount >= 5000) fail("resource-exhausted");
        const token = `synthetic-survey-withdraw-${crypto.randomUUID()}`;
        responses.set(responseKey, { answers: structuredClone(answer), token, withdrawn: false });
        withdrawals.set(token, responseKey);
        row.responseCount++; row.activeResponses++;
        for (const field of keys) row.histogram[field][answer[field] - 1]++;
      }
      const response = responses.get(responseKey)!;
      return { version: 1, status: response.withdrawn ? "withdrawn" : "recorded",
        managementToken: response.token, identityStatus: "REGISTRATION_CAPABILITY_ONLY", messaging: "not_configured" };
    }
    if (!canRead()) fail("permission-denied");
    if (!uuid(eventId)) fail("invalid-argument");
    await event(eventId);
    if (!canRead()) fail("permission-denied");
    if (action === "listSurveys") {
      const limit = q.limit ?? 20;
      if (!Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 20) fail("invalid-argument");
      const rows = [...surveys.values()].filter(row => row.eventId === eventId).sort((a, b) => a.surveyId.localeCompare(b.surveyId)),
        start = q.afterId ? rows.findIndex(row => row.surveyId === q.afterId) + 1 : 0;
      if (q.afterId && start === 0) fail("invalid-argument");
      const selected = rows.slice(start, start + Number(limit));
      return { version: 1, items: selected.map(projection), nextAfterId: start + selected.length < rows.length ? selected.at(-1)!.surveyId : null };
    }
    if (action === "getSurvey") {
      const row = surveys.get(key(eventId, surveyId));
      if (!row) fail("not-found");
      return projection(row);
    }
    if (!canWrite()) fail("permission-denied");
    if (!uuid(operationId)) fail("invalid-argument");
    if (action === "inspectOperation") return receipts.get(operationId)?.result ?? { version: 1, status: "unknown", operationId };
    if (!uuid(surveyId)) fail("invalid-argument");
    const fingerprint = JSON.stringify(q), previous = receipts.get(operationId);
    if (previous) {
      if (previous.input !== fingerprint) fail("aborted");
      return structuredClone(previous.result);
    }
    const current = await event(eventId), row = surveys.get(key(eventId, surveyId));
    if (!canWrite()) fail("permission-denied");
    if (current.active !== true) fail("failed-precondition");
    let result: Wire;
    if (action === "saveSurvey") {
      if (q.templateVersion !== template.version || !["draft", "open", "closed"].includes(String(q.state)) ||
        !Number.isSafeInteger(q.expectedRevision) || Number(q.expectedRevision) < 0 ||
        (row?.revision ?? 0) !== q.expectedRevision ||
        row?.state === "closed" && q.state !== "closed" || row?.state === "open" && q.state === "draft") fail("failed-precondition");
      if (!row && [...surveys.values()].filter(value => value.eventId === eventId).length >= 20) fail("resource-exhausted");
      const next: Survey = row ?? { eventId, surveyId, revision: 0, state: "draft", eventRevision: Number(current.revision),
        responseCount: 0, activeResponses: 0, histogram: histogram() };
      next.revision++; next.state = q.state as Survey['state']; next.eventRevision = Number(current.revision);
      surveys.set(key(eventId, surveyId), next);
      result = { version: 1, status: "completed", operationId, surveyId, revision: next.revision, state: next.state };
    } else {
      if (!row) fail("failed-precondition");
      if (row.state !== "open" || !uuid(q.registrationId) ||
        !await registered(eventId, String(q.registrationId))) fail("failed-precondition");
      if (!canWrite()) fail("permission-denied");
      const expiry = Date.parse(String(q.expiresAt));
      if (!Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now() + 7 * 86400000) fail("invalid-argument");
      const token = `synthetic-survey-${crypto.randomUUID()}`;
      invites.set(token, { eventId, surveyId, registrationId: String(q.registrationId),
        eventRevision: Number(current.revision), surveyRevision: row.revision, expiresAt: expiry });
      result = { version: 1, status: "completed", operationId, surveyId, expiresAt: q.expiresAt, token };
    }
    receipts.set(operationId, { input: fingerprint, result: structuredClone(result) });
    return result;
  } };
}
