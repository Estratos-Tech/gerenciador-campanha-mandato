import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { FieldPath, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { isCursorDocumentId } from "./mandato-page-cursor";
import {
  publicUuid,
  publicToken,
  capabilityDigest as digest,
  capabilityInvalid as invalid,
  capabilityUnavailable as unavailable,
  publicFields,
  capabilityKey,
  capabilityKeyHash,
  signCapability,
  capabilityExpiry,
  replayCapability,
  publicCapabilityError,
} from "./mandato-public-capability";

type Data = Record<string, any>;
const template = Object.freeze({
  version: "event_feedback_v1",
  title: "Avaliação operacional do evento",
  questions: [
    { id: "organization", text: "Como você avalia a organização do evento?" },
    { id: "accessibility", text: "Como você avalia as condições de acesso ao local?" },
    { id: "information", text: "Como você avalia as informações práticas sobre o evento?" },
  ],
  scale: { min: 1, max: 5, minLabel: "Muito ruim", maxLabel: "Muito boa" },
  consent:
    "Usar estas respostas para avaliar a organização deste evento. Participação opcional; não autoriza mensagens. Resposta vinculada à inscrição, sem identidade verificada. É possível retirá-la pelo comprovante.",
});
const ids = template.questions.map((q) => q.id);
const initialHistogram = () => Object.fromEntries(ids.map((id) => [id, [0, 0, 0, 0, 0]]));
function answers(value: unknown): Record<string, number> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== ids.length ||
    Object.entries(value).some(
      ([k, v]) => !ids.includes(k) || !Number.isInteger(v) || Number(v) < 1 || Number(v) > 5,
    )
  )
    invalid();
  return Object.fromEntries(ids.map((id) => [id, (value as Data)[id]]));
}
function counts(row: Data) {
  if (
    !Number.isSafeInteger(row.responseCount) ||
    row.responseCount < 0 ||
    row.responseCount > 5000 ||
    !Number.isSafeInteger(row.activeResponses) ||
    row.activeResponses < 0 ||
    row.activeResponses > row.responseCount ||
    !row.histogram ||
    ids.some(
      (id) =>
        !Array.isArray(row.histogram[id]) ||
        row.histogram[id].length !== 5 ||
        row.histogram[id].some((v: unknown) => !Number.isSafeInteger(v) || Number(v) < 0) ||
        row.histogram[id].reduce((a: number, b: number) => a + b, 0) !== row.activeResponses,
    )
  )
    unavailable();
}
function projection(surveyId: string, row: Data) {
  counts(row);
  return {
    version: 1,
    surveyId,
    revision: row.revision,
    state: row.state,
    template,
    responseCount: row.responseCount,
    activeResponses: row.activeResponses,
    statistics:
      row.activeResponses >= 5
        ? Object.fromEntries(ids.map((id) => [id, row.histogram[id]]))
        : null,
    statisticsState: row.activeResponses >= 5 ? "available" : "insufficient_responses",
    minimumResponses: 5,
    identityStatus: "REGISTRATION_CAPABILITY_ONLY",
    messaging: "not_configured",
  };
}
async function context(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  eventId: string,
  write: boolean,
) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoAction(actor.actor, "politica.segmentos.read", actor.tenantId);
  if (write) assertMandatoAction(actor.actor, "politica.comunicacao.send", actor.tenantId);
  const eventRef = db.doc(`mandatoEvents/${actor.tenantId}/events/${eventId}`),
    event = (await tx.get(eventRef)).data();
  if (
    event?.schemaVersion !== 1 ||
    (event.rootLeaderId !== null && !isCursorDocumentId(event.rootLeaderId)) ||
    (actor.treeRoot && event.rootLeaderId !== actor.treeRoot)
  )
    throw new HttpsError("not-found", "Evento indisponível no escopo autorizado.");
  return { actor, eventRef, event: event!, surveys: eventRef.collection("surveys") };
}
function survey(row: Data | undefined, expectedRoot?: string | null) {
  if (
    !row ||
    row.schemaVersion !== 1 ||
    row.templateVersion !== template.version ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    !["draft", "open", "closed"].includes(row.state)
  )
    throw new HttpsError("not-found", "Pesquisa indisponível.");
  if (
    row.scopeVersion !== 1 ||
    (row.eventRootLeaderId !== null && !isCursorDocumentId(row.eventRootLeaderId)) ||
    (expectedRoot !== undefined && row.eventRootLeaderId !== expectedRoot)
  )
    unavailable();
  counts(row);
  return row;
}
function registration(row: Data | undefined, rootLeaderId: string | null) {
  if (
    !row ||
    row.state !== "registered" ||
    row.consents?.version !== "v1" ||
    row.consents.participation !== true ||
    row.rootLeaderId !== rootLeaderId
  )
    unavailable();
}

/** Fixed, voluntary logistics feedback. No political preference questions or free-text campaigning. */
export async function handleMandatoEventSurveys(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: {
    enabled?: boolean;
    tokenKey?: Uint8Array;
    loadTokenKey?: () => Promise<Uint8Array>;
  } = {},
) {
  assertCredentialFirestoreProject(db);
  try {
    const q = publicFields(input, {
      saveSurvey: [
        "eventId",
        "surveyId",
        "operationId",
        "expectedRevision",
        "state",
        "templateVersion",
      ],
      getSurvey: ["eventId", "surveyId"],
      listSurveys: ["eventId", "afterId", "limit"],
      createSurveyInvite: ["eventId", "surveyId", "registrationId", "operationId", "expiresAt"],
      inspectOperation: ["eventId", "operationId"],
      getPublicSurvey: ["token"],
      respond: ["token", "answers", "consentVersion", "consent"],
      withdrawResponse: ["token"],
    });
    if (!options.enabled && q.action !== "withdrawResponse") unavailable();
    const loadKey = capabilityKey(options);
    const publicAction = ["getPublicSurvey", "respond", "withdrawResponse"].includes(q.action);
    if (publicAction) {
      if (typeof q.token !== "string" || !publicToken.test(q.token)) invalid();
      const answer = q.action === "respond" ? answers(q.answers) : null;
      if (q.action === "respond" && (q.consent !== true || q.consentVersion !== template.version))
        invalid();
      return await db.runTransaction(async (tx) => {
        if (q.action === "withdrawResponse") {
          const cap = (await tx.get(db.doc(`mandatoSurveyCapabilities/${digest(q.token)}`))).data();
          if (
            !cap ||
            !isCursorDocumentId(cap.tenantId) ||
            ["eventId", "surveyId", "registrationId"].some(
              (k) => typeof cap[k] !== "string" || !publicUuid.test(cap[k]),
            )
          )
            unavailable();
          const surveyRef = db.doc(
              `mandatoEvents/${cap!.tenantId}/events/${cap!.eventId}/surveys/${cap!.surveyId}`,
            ),
            responseRef = surveyRef.collection("responses").doc(cap!.registrationId),
            [s, r] = await tx.getAll(surveyRef, responseRef),
            row = survey(s.data()),
            response = r.data();
          if (!response || response.schemaVersion !== 1) unavailable();
          if (response!.state !== "withdrawn") {
            const savedAnswers = answers(response!.answers),
              histogram = structuredClone(row.histogram);
            if (
              row.activeResponses < 1 ||
              ids.some((id) => histogram[id][savedAnswers[id] - 1] < 1)
            )
              unavailable();
            for (const id of ids) histogram[id][savedAnswers[id] - 1]--;
            tx.update(surveyRef, { activeResponses: row.activeResponses - 1, histogram });
            tx.update(responseRef, {
              state: "withdrawn",
              answers: null,
              consent: false,
              withdrawnAt: Timestamp.now(),
            });
          }
          return { version: 1, status: "withdrawn" };
        }
        const invite = (await tx.get(db.doc(`mandatoSurveyInvites/${digest(q.token)}`))).data();
        if (
          !invite ||
          !isCursorDocumentId(invite.issuerUid) ||
          ["eventId", "surveyId", "registrationId"].some(
            (k) => typeof invite[k] !== "string" || !publicUuid.test(invite[k]),
          ) ||
          typeof invite.expiresAt?.toMillis !== "function" ||
          invite.expiresAt.toMillis() <= Date.now()
        )
          unavailable();
        const { actor, eventRef, event, surveys } = await context(
          db,
          tx,
          invite!.issuerUid,
          invite!.eventId,
          true,
        );
        if (
          actor.tenantId !== invite!.tenantId ||
          actor.treeRoot !== invite!.issuerRoot ||
          !event.active ||
          event.revision !== invite!.eventRevision
        )
          unavailable();
        const ref = surveys.doc(invite!.surveyId),
          row = survey((await tx.get(ref)).data(), event.rootLeaderId);
        if (row.state !== "open" || row.revision !== invite!.surveyRevision) unavailable();
        registration(
          (await tx.get(eventRef.collection("registrations").doc(invite!.registrationId))).data(),
          event.rootLeaderId,
        );
        if (q.action === "getPublicSurvey")
          return {
            version: 1,
            title: event.title,
            template,
            identityStatus: "REGISTRATION_CAPABILITY_ONLY",
          };
        const responseRef = ref.collection("responses").doc(invite!.registrationId),
          response = (await tx.get(responseRef)).data(),
          requestHash = digest([template.version, answer]);
        if (response && response.requestHash !== requestHash)
          throw new HttpsError("aborted", "Esta inscrição já respondeu à pesquisa.");
        const secret = await loadKey();
        if (response && response.signingKeyHash !== capabilityKeyHash(secret)) unavailable();
        const managementToken = signCapability(secret, [
            "event-feedback-withdraw-v1",
            actor.tenantId,
            eventRef.id,
            ref.id,
            invite!.registrationId,
            requestHash,
          ]),
          capRef = db.doc(`mandatoSurveyCapabilities/${digest(managementToken)}`),
          cap = await tx.get(capRef);
        if (!response) {
          if (row.responseCount >= 5000)
            throw new HttpsError("resource-exhausted", "Limite de respostas atingido.");
          const histogram = structuredClone(row.histogram),
            now = Timestamp.now();
          for (const id of ids) histogram[id][answer![id] - 1]++;
          tx.create(responseRef, {
            schemaVersion: 1,
            state: "active",
            answers: answer,
            consent: true,
            consentVersion: template.version,
            requestHash,
            signingKeyHash: capabilityKeyHash(secret),
            createdAt: now,
            consentedAt: now,
            inviteId: digest(q.token),
            issuerUid: invite!.issuerUid,
            eventRevision: event.revision,
            surveyRevision: row.revision,
          });
          tx.update(ref, {
            responseCount: row.responseCount + 1,
            activeResponses: row.activeResponses + 1,
            histogram,
          });
        }
        if (!cap.exists)
          tx.create(capRef, {
            tenantId: actor.tenantId,
            eventId: eventRef.id,
            surveyId: ref.id,
            registrationId: invite!.registrationId,
          });
        return {
          version: 1,
          status: response?.state === "withdrawn" ? "withdrawn" : "recorded",
          managementToken,
          identityStatus: "REGISTRATION_CAPABILITY_ONLY",
          messaging: "not_configured",
        };
      });
    }
    for (const id of ["eventId", "surveyId", "registrationId", "operationId", "afterId"])
      if (q[id] !== undefined && (typeof q[id] !== "string" || !publicUuid.test(q[id]))) invalid();
    if (
      !q.eventId ||
      (!["listSurveys", "inspectOperation"].includes(q.action) && !q.surveyId) ||
      (["saveSurvey", "createSurveyInvite", "inspectOperation"].includes(q.action) &&
        !q.operationId) ||
      (q.action === "createSurveyInvite" && !q.registrationId)
    )
      invalid();
    const limit = q.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) invalid();
    if (
      q.action === "saveSurvey" &&
      (q.templateVersion !== template.version ||
        !Number.isSafeInteger(q.expectedRevision) ||
        q.expectedRevision < 0 ||
        q.expectedRevision >= Number.MAX_SAFE_INTEGER ||
        !["draft", "open", "closed"].includes(q.state))
    )
      invalid();
    const expiresAt =
        q.action === "createSurveyInvite" ? capabilityExpiry(q.expiresAt, false) : null,
      write = ["saveSurvey", "createSurveyInvite", "inspectOperation"].includes(q.action);
    return await db.runTransaction(async (tx) => {
      const { actor, eventRef, event, surveys } = await context(db, tx, uid, q.eventId, write),
        operations = db.collection(
          `mandatoEvents/${actor.tenantId}/surveyOperators/${actor.uid}/operations`,
        );
      if (q.action === "listSurveys") {
        let query = surveys.orderBy(FieldPath.documentId());
        if (q.afterId) {
          const anchor = await tx.get(surveys.doc(q.afterId));
          survey(anchor.data(), event.rootLeaderId);
          query = query.startAfter(anchor);
        }
        const result = await tx.get(query.limit(limit + 1)),
          docs = result.docs.slice(0, limit);
        return {
          version: 1,
          items: docs.map((d) => projection(d.id, survey(d.data(), event.rootLeaderId))),
          nextAfterId: result.size > limit ? docs.at(-1)!.id : null,
        };
      }
      if (q.action === "getSurvey")
        return projection(
          q.surveyId,
          survey((await tx.get(surveys.doc(q.surveyId))).data(), event.rootLeaderId),
        );
      const op = operations.doc(q.operationId),
        receipt = (await tx.get(op)).data(),
        requestHash = digest([
          q.action,
          q.eventId,
          q.surveyId ?? null,
          q.registrationId ?? null,
          q.expectedRevision ?? null,
          q.state ?? null,
          expiresAt,
        ]);
      if (receipt) {
        if (receipt.eventId !== q.eventId || receipt.issuerRoot !== actor.treeRoot)
          throw new HttpsError("not-found", "Operação indisponível.");
        if (receipt.eventRootLeaderId !== event.rootLeaderId) unavailable();
        if (q.action !== "inspectOperation" && receipt.requestHash !== requestHash)
          throw new HttpsError("aborted", "Identificador já utilizado.");
        return replayCapability(receipt, loadKey);
      }
      if (q.action === "inspectOperation")
        return { version: 1, status: "unknown", operationId: q.operationId };
      const ref = surveys.doc(q.surveyId),
        saved = (await tx.get(ref)).data(),
        now = Timestamp.now();
      if (saved) survey(saved, event.rootLeaderId);
      let claims: unknown[] | null = null,
        signingKeyHash: string | null = null,
        result: Data;
      if (q.action === "saveSurvey") {
        if ((saved?.revision ?? 0) !== q.expectedRevision)
          throw new HttpsError("aborted", "Revisão desatualizada.");
        if (
          !event.active ||
          (saved?.state === "closed" && q.state !== "closed") ||
          (saved?.state === "open" && q.state === "draft")
        )
          unavailable();
        const meterRef = eventRef.collection("surveyMeta").doc("limits"),
          meter = (await tx.get(meterRef)).data(),
          count = meter?.count ?? 0;
        if (!Number.isSafeInteger(count) || count < 0) unavailable();
        if (!saved && count >= 20)
          throw new HttpsError("resource-exhausted", "Limite de pesquisas por evento atingido.");
        tx.set(ref, {
          schemaVersion: 1,
          scopeVersion: 1,
          eventRootLeaderId: event.rootLeaderId,
          templateVersion: template.version,
          state: q.state,
          revision: q.expectedRevision + 1,
          responseCount: saved?.responseCount ?? 0,
          activeResponses: saved?.activeResponses ?? 0,
          histogram: saved?.histogram ?? initialHistogram(),
          createdAt: saved?.createdAt ?? now,
          updatedAt: now,
        });
        if (!saved) tx.set(meterRef, { count: count + 1 });
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          surveyId: ref.id,
          revision: q.expectedRevision + 1,
          state: q.state,
        };
      } else {
        const row = survey(saved, event.rootLeaderId);
        if (!event.active || row.state !== "open") unavailable();
        registration(
          (await tx.get(eventRef.collection("registrations").doc(q.registrationId))).data(),
          event.rootLeaderId,
        );
        capabilityExpiry(expiresAt);
        const meterRef = db.doc(
            `mandatoEvents/${actor.tenantId}/surveyOperators/${actor.uid}/limits/invites`,
          ),
          meter = (await tx.get(meterRef)).data(),
          day = new Date().toISOString().slice(0, 10),
          count = meter?.day === day ? meter.count : 0;
        if (!Number.isSafeInteger(count) || count < 0) unavailable();
        if (count >= 1000)
          throw new HttpsError(
            "resource-exhausted",
            "Limite diário de convites de pesquisa atingido.",
          );
        const secret = await loadKey();
        signingKeyHash = capabilityKeyHash(secret);
        claims = [
          "event-feedback-invite-v1",
          actor.tenantId,
          actor.uid,
          actor.treeRoot,
          eventRef.id,
          event.revision,
          ref.id,
          row.revision,
          q.registrationId,
          q.operationId,
          expiresAt,
        ];
        const token = signCapability(secret, claims);
        tx.create(db.doc(`mandatoSurveyInvites/${digest(token)}`), {
          tenantId: actor.tenantId,
          issuerUid: actor.uid,
          issuerRoot: actor.treeRoot,
          eventId: eventRef.id,
          eventRevision: event.revision,
          surveyId: ref.id,
          surveyRevision: row.revision,
          registrationId: q.registrationId,
          expiresAt: Timestamp.fromDate(new Date(expiresAt!)),
        });
        tx.set(meterRef, { day, count: count + 1 });
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          surveyId: ref.id,
          expiresAt,
        };
      }
      tx.create(op, {
        requestHash,
        eventId: eventRef.id,
        eventRootLeaderId: event.rootLeaderId,
        issuerRoot: actor.treeRoot,
        result,
        claims,
        signingKeyHash,
        createdAt: now,
      });
      tx.create(
        db
          .collection(`mandatoEvents/${actor.tenantId}/audit`)
          .doc(digest(["survey", actor.uid, q.operationId])),
        {
          action: q.action,
          eventId: eventRef.id,
          surveyId: ref.id,
          actorUid: actor.uid,
          createdAt: now,
        },
      );
      return claims ? { ...result, token: signCapability(await loadKey(), claims) } : result;
    });
  } catch (error) {
    return publicCapabilityError(error);
  }
}
