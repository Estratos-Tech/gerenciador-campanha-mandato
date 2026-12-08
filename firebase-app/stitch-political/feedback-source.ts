import {
  object,
  uuid,
  type ContractSource,
  type WorkbenchScope,
  type Wire,
} from "../../lib/mandato-workbench";
const copy = <T>(v: T): T => structuredClone(v);
function error(code: string): never {
  throw Object.assign(new Error("Synthetic form error"), { code });
}
/** Same-session fixture for the existing C08 mandatoFeedback actions. No remote transport. */
export function withFeedbackFixture(
  delegate: ContractSource,
  scope: WorkbenchScope,
): ContractSource {
  const tenantId = scope.tenantId,
    uid = scope.uid;
  const issuerReady = () =>
    !!uid &&
    !!tenantId &&
    scope.uid === uid &&
    scope.tenantId === tenantId &&
    scope.permissions.includes("politica.segmentos.read") &&
    scope.permissions.includes("politica.comunicacao.send");
  const forms = new Map<string, Wire>(),
    receipts = new Map<string, { request: string; result: Wire }>(),
    links = new Map<
      string,
      { formId: string; revision: number; expiresAt: number; revoked: boolean }
    >(),
    responses = new Map<
      string,
      { fingerprint: string; withdrawalToken: string; formId: string; withdrawn: boolean }
    >(),
    withdrawals = new Map<string, string>();
  const projection = (id: string, row: Wire) => ({
    formId: id,
    kind: row.kind,
    title: row.title,
    question: row.question,
    eventId: row.eventId,
    state: row.state,
    revision: row.revision,
    responseCount: row.responseCount,
    activeResponses: row.activeResponses,
    sendCount: 0,
    messaging: "not_configured",
  });
  return {
    async request(service, input) {
      if (service !== "feedback") return delegate.request(service, input);
      const q = input as Wire,
        a = String(q.action);
      const allowed: Record<string, string[]> = {
        saveForm: [
          "formId",
          "operationId",
          "expectedRevision",
          "kind",
          "title",
          "question",
          "eventId",
          "state",
        ],
        getForm: ["formId"],
        listForms: ["afterId", "limit"],
        issueLink: ["formId", "operationId", "expiresAt"],
        revokeLink: ["token"],
        getPublicForm: ["token"],
        respond: ["token", "responseId", "fields"],
        withdrawResponse: ["token"],
      };
      if (
        q.version !== 1 ||
        !allowed[a] ||
        Object.keys(q).some((k) => !["version", "action", ...allowed[a]].includes(k))
      )
        error("invalid-argument");
      const isPublic = ["getPublicForm", "respond", "withdrawResponse"].includes(a),
        write = ["saveForm", "issueLink", "revokeLink"].includes(a);
      if (
        !isPublic &&
        (scope.uid !== uid ||
          scope.tenantId !== tenantId ||
          !scope.uid ||
          !scope.tenantId ||
          !scope.permissions.includes("politica.segmentos.read") ||
          (write && !scope.permissions.includes("politica.comunicacao.send")))
      )
        error("permission-denied");
      if (a === "listForms") {
        const limit = q.limit ?? 20;
        if (!Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 20)
          error("invalid-argument");
        const sorted = [...forms.keys()].sort(),
          start = q.afterId === undefined ? 0 : sorted.indexOf(String(q.afterId)) + 1;
        if (q.afterId !== undefined && start === 0) error("invalid-argument");
        const ids = sorted.slice(start, start + Number(limit));
        return {
          version: 1,
          items: ids.map((id) => projection(id, forms.get(id)!)),
          nextAfterId: start + ids.length < sorted.length ? ids.at(-1) : null,
        };
      }
      if (a === "withdrawResponse") {
        const key = withdrawals.get(String(q.token)),
          r = key ? responses.get(key) : undefined;
        if (!r) error("failed-precondition");
        if (!r.withdrawn) {
          r.withdrawn = true;
          const f = forms.get(r.formId)!;
          f.activeResponses = Number(f.activeResponses) - 1;
        }
        return { version: 1, status: "withdrawn" };
      }
      if (a === "revokeLink") {
        const link = links.get(String(q.token));
        if (!link) error("not-found");
        link.revoked = true;
        return { version: 1, status: "revoked" };
      }
      if (a === "getPublicForm" || a === "respond") {
        if (!issuerReady()) error("failed-precondition");
        const link = links.get(String(q.token)),
          row = link ? forms.get(link.formId) : undefined;
        if (
          !link ||
          !row ||
          link.revoked ||
          link.expiresAt < Date.now() ||
          row.state !== "open" ||
          row.revision !== link.revision
        )
          error("failed-precondition");
        if (row.eventId) {
          const event = await delegate.request("events", {
            version: 1,
            action: "getEvent",
            eventId: row.eventId,
          });
          if (!object(event) || event.active !== true) error("failed-precondition");
        }
        if (
          !issuerReady() ||
          link.revoked ||
          row.state !== "open" ||
          row.revision !== link.revision
        )
          error("failed-precondition");
        if (a === "getPublicForm")
          return {
            version: 1,
            kind: row.kind,
            title: row.title,
            question: row.question,
            consentVersion: "feedback_v1",
            consentText:
              "Autorizo o uso destes dados e respostas para avaliação operacional. Isso não autoriza mensagens; posso retirar minha resposta pelo comprovante.",
          };
        const f = q.fields;
        if (
          !uuid(q.responseId) ||
          !object(f) ||
          Object.keys(f).some(
            (k) =>
              ![
                "name",
                "email",
                "phone",
                "answer",
                "feedback",
                "consentVersion",
                "consent",
              ].includes(k),
          ) ||
          typeof f.name !== "string" ||
          !f.name.trim() ||
          f.name.length > 200 ||
          typeof f.email !== "string" ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email) ||
          f.email.length > 254 ||
          typeof f.phone !== "string" ||
          !/^\+?\d{10,15}$/.test(f.phone) ||
          typeof f.feedback !== "string" ||
          !f.feedback.trim() ||
          f.feedback.length > 5000 ||
          f.consent !== true ||
          f.consentVersion !== "feedback_v1" ||
          (row.kind === "survey" &&
            (typeof f.answer !== "string" || !f.answer.trim() || f.answer.length > 5000))
        )
          error("invalid-argument");
        const key = `${link.formId}:${q.responseId}`,
          fingerprint = JSON.stringify(f),
          old = responses.get(key);
        if (old) {
          if (old.fingerprint !== fingerprint) error("aborted");
          return {
            version: 1,
            status: old.withdrawn ? "withdrawn" : "active",
            withdrawalToken: old.withdrawalToken,
          };
        }
        if (Number(row.responseCount) >= 5000) error("resource-exhausted");
        const token = `synthetic-withdraw-${crypto.randomUUID()}`;
        responses.set(key, {
          fingerprint,
          withdrawalToken: token,
          formId: link.formId,
          withdrawn: false,
        });
        withdrawals.set(token, key);
        row.responseCount = Number(row.responseCount) + 1;
        row.activeResponses = Number(row.activeResponses) + 1;
        return { version: 1, status: "active", withdrawalToken: token };
      }
      if (!uuid(q.formId)) error("invalid-argument");
      const id = String(q.formId),
        row = forms.get(id);
      if (a === "getForm") {
        if (!row) error("not-found");
        return { version: 1, ...projection(id, row) };
      }
      if (!uuid(q.operationId)) error("invalid-argument");
      const key = `${scope.uid}:${q.operationId}`,
        request = JSON.stringify(q),
        old = receipts.get(key);
      if (old) {
        if (old.request !== request) error("aborted");
        return copy(old.result);
      }
      let result: Wire;
      if (a === "saveForm") {
        if (
          !Number.isInteger(q.expectedRevision) ||
          Number(q.expectedRevision) < 0 ||
          !["survey", "feedback"].includes(String(q.kind)) ||
          typeof q.title !== "string" ||
          !q.title.trim() ||
          q.title.length > 200 ||
          !["draft", "open", "closed"].includes(String(q.state)) ||
          (q.kind === "survey" &&
            (typeof q.question !== "string" || !q.question.trim() || q.question.length > 1000)) ||
          (q.kind === "feedback" && q.question !== null) ||
          (q.eventId !== null && !uuid(q.eventId))
        )
          error("invalid-argument");
        if ((row?.revision ?? 0) !== q.expectedRevision) error("aborted");
        if (row && (row.kind !== q.kind || row.eventId !== q.eventId)) error("failed-precondition");
        if (
          (row?.state === "closed" && q.state !== "closed") ||
          (row?.state === "open" && q.state === "draft")
        )
          error("failed-precondition");
        if (q.eventId) {
          const event = await delegate.request("events", {
            version: 1,
            action: "getEvent",
            eventId: q.eventId,
          });
          if (!object(event) || event.active !== true) error("failed-precondition");
        }
        if (!issuerReady()) error("permission-denied");
        const concurrent = receipts.get(key);
        if (concurrent) {
          if (concurrent.request !== request) error("aborted");
          return copy(concurrent.result);
        }
        if ((forms.get(id)?.revision ?? 0) !== q.expectedRevision) error("aborted");
        const next = {
          kind: q.kind,
          title: q.title.trim(),
          question: q.question,
          eventId: q.eventId,
          state: q.state,
          revision: Number(q.expectedRevision) + 1,
          responseCount: row?.responseCount ?? 0,
          activeResponses: row?.activeResponses ?? 0,
        };
        forms.set(id, next);
        result = { version: 1, ...projection(id, next) };
      } else if (a === "issueLink") {
        if (!row || row.state !== "open") error("failed-precondition");
        const expiry = Date.parse(String(q.expiresAt));
        if (!Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now() + 7 * 86400000)
          error("invalid-argument");
        const token = `synthetic-form-${crypto.randomUUID()}`;
        links.set(token, {
          formId: id,
          revision: Number(row.revision),
          expiresAt: expiry,
          revoked: false,
        });
        result = { version: 1, token, expiresAt: q.expiresAt };
      } else return error("invalid-argument");
      receipts.set(key, { request, result: copy(result) });
      return copy(result);
    },
  };
}
