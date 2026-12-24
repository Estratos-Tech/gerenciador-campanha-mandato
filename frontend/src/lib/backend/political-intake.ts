import { callCallable } from "./callables";
import type { LeaderDraft } from "./leader-registration";
export type IntakeLeadershipDetails = {
  officeDeclared: Exclude<LeaderDraft['officeDeclared'], ''> | null;
  partyDeclared: string | null;
  uf: Exclude<LeaderDraft['uf'], ''> | null;
  municipalityCodeDeclared: string | null;
  municipalityNameDeclared: string | null;
};
export type IntakeCounts = { received: number; accepted: number; withdrawn: number };
export type IntakeLink = {
  linkId: string;
  token: string;
  expiresAt: string;
  state: "active" | "revoked";
  issuerUid?: string;
  issuerDisplayName?: string | null;
  tokenUnavailable?: boolean;
  received?: number;
  accepted?: number;
  withdrawn?: number;
};
export type IntakeCapture = {
  id: string;
  name: string | null;
  category: "leadership" | "voter" | null;
  state: "received" | "withdrawn";
  createdAt: string;
  linkId?: string;
  acceptedLeaderId?: string | null;
};
export type IntakeCategory = "leadership" | "voter";
export type ConsentPolicy = {
  version: string;
  service: string;
  whatsapp: string;
  email: string;
};
type Row = Record<string, unknown>;
const object = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const invalid = (): never => {
  throw Error("Resposta de captação incompatível.");
};
export async function issueIntakeLink(
  operationId: string,
  expiresAt: string,
): Promise<IntakeLink> {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: "createLink",
      operationId,
      expiresAt,
    }),
  );
  if (
    r.version !== 1 ||
    r.status !== "completed" ||
    r.operationId !== operationId ||
    r.state !== "active" ||
    typeof r.linkId !== "string" ||
    typeof r.token !== "string" ||
    r.expiresAt !== expiresAt
  )
    return invalid();
  return { linkId: r.linkId, token: r.token, expiresAt, state: "active" };
}
export async function revokeIntakeLink(operationId: string, linkId: string) {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: "revokeLink",
      operationId,
      linkId,
    }),
  );
  if (
    r.version !== 1 ||
    r.operationId !== operationId ||
    r.linkId !== linkId ||
    r.state !== "revoked"
  )
    return invalid();
}
export type IntakeLinkSummary = {
  linkId: string;
  state: "active" | "revoked";
  expiresAt: string;
  createdAt: string;
  issuerUid?: string;
  issuerDisplayName?: string | null;
  received?: number;
  accepted?: number;
  withdrawn?: number;
};
function parseLink(value: unknown): IntakeLinkSummary {
  const r = object(value);
  if (
    typeof r.linkId !== "string" ||
    !/^[a-f0-9]{64}$/.test(r.linkId) ||
    !["active", "revoked"].includes(String(r.state)) ||
    typeof r.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(r.expiresAt)) ||
    typeof r.createdAt !== "string" ||
    !Number.isFinite(Date.parse(r.createdAt))
  )
    return invalid();
  if (r.issuerUid !== undefined && typeof r.issuerUid !== "string") return invalid();
  if (r.issuerDisplayName !== undefined && !(r.issuerDisplayName === null || typeof r.issuerDisplayName === "string")) return invalid();
  return r as IntakeLinkSummary;
}
export async function listIntakeLinks(afterLinkId: string | null, readOnly = false) {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: readOnly ? "listCaptureLinks" : "listLinks",
      limit: 20,
      ...(afterLinkId ? { afterLinkId } : {}),
    }),
  );
  if (
    r.version !== 1 ||
    !Array.isArray(r.items) ||
    r.items.length > 20 ||
    !(
      r.nextAfterLinkId === null ||
      (typeof r.nextAfterLinkId === "string" &&
        /^[a-f0-9]{64}$/.test(r.nextAfterLinkId) &&
        r.nextAfterLinkId !== afterLinkId)
    )
  )
    return invalid();
  return {
    items: r.items.map(parseLink),
    nextAfterLinkId: r.nextAfterLinkId as string | null,
  };
}
export async function getIntakeLink(linkId: string): Promise<IntakeLink> {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: "getLink",
      linkId,
    }),
  );
  const item = parseLink(r);
  if (
    r.version !== 1 ||
    item.linkId !== linkId ||
    !(
      r.token === undefined ||
      (typeof r.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(r.token))
    ) ||
    !(r.tokenUnavailable === undefined || r.tokenUnavailable === true)
  )
    return invalid();
  return {
    ...item,
    token: typeof r.token === "string" ? r.token : "",
    tokenUnavailable: r.tokenUnavailable === true,
  };
}
export async function listIntakeCaptures(afterId: string | null, category?: IntakeCategory | 'unclassified', linkId?: string, pendingOnly = false) {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: "listCaptures",
      limit: 20,
      ...(afterId ? { afterId } : {}),
      ...(category ? { category } : {}),
      ...(linkId ? { linkId } : {}),
      ...(pendingOnly ? { pendingOnly } : {}),
    }),
  );
  if (
    r.version !== 1 ||
    !Array.isArray(r.items) ||
    r.items.length > 20 ||
    !(
      r.nextAfterId === null ||
      (typeof r.nextAfterId === "string" && r.nextAfterId !== afterId)
    )
  )
    return invalid();
  return {
    items: r.items.map((v): IntakeCapture => {
      const d = object(v);
      if (
        typeof d.id !== "string" ||
        !(d.name === null || typeof d.name === "string") ||
        !(d.category === null || d.category === "leadership" || d.category === "voter") ||
        !["received", "withdrawn"].includes(String(d.state)) ||
        typeof d.createdAt !== "string"
      )
        return invalid();
      return d as IntakeCapture;
    }),
    nextAfterId: r.nextAfterId as string | null,
  };
}
export async function getIntakeCapture(captureId: string) {
  const r = object(await callCallable('mandatoIntake', {version: 1, action: 'getCapture', captureId}));
  if (r.version !== 1 || r.id !== captureId || typeof r.name !== 'string' || r.category !== 'leadership' || r.state !== 'received') return invalid();
  return {...r, serviceConsent: object(r.consents).service === true} as unknown as IntakeCapture & {phone: string | null; email: string | null; details: IntakeLeadershipDetails | null; serviceConsent: boolean};
}
export async function acceptIntakeCapture(captureId: string, operationId: string, details?: IntakeLeadershipDetails) {
  const r = object(await callCallable('mandatoIntake', {version: 1, action: 'acceptCapture', captureId, operationId, ...(details ? {details} : {})}));
  if (r.version !== 1 || r.status !== 'completed' || r.captureId !== captureId || r.operationId !== operationId || typeof r.leaderId !== 'string' || !/^[a-f0-9]{64}$/.test(r.leaderId)) return invalid();
  return r.leaderId;
}
export async function listAdvisorMetrics(afterAdvisorId: string | null) {
  const r = object(await callCallable('mandatoIntake', {version: 1, action: 'listAdvisorMetrics', limit: 20, ...(afterAdvisorId ? {afterAdvisorId} : {})}));
  if (r.version !== 1 || !Array.isArray(r.items) || r.items.length > 20 || !(r.nextAfterAdvisorId === null || typeof r.nextAfterAdvisorId === 'string' && r.nextAfterAdvisorId !== afterAdvisorId)) return invalid();
  return {items: r.items.map(value => {
    const row = object(value);
    if (typeof row.issuerUid !== 'string' || !(row.displayName === null || typeof row.displayName === 'string') || ['received','accepted','withdrawn'].some(key => typeof row[key] !== 'number' || !Number.isSafeInteger(row[key]) || Number(row[key]) < 0)) return invalid();
    return row as unknown as IntakeCounts & {issuerUid: string; displayName: string | null};
  }), nextAfterAdvisorId: r.nextAfterAdvisorId as string | null};
}
export async function classifyIntakeCapture(operationId: string, captureId: string, category: IntakeCategory) {
  const r = object(await callCallable("mandatoIntake", {
    version: 1, action: "classifyCapture", operationId, captureId, category,
  }));
  if (r.version !== 1 || r.status !== "completed" || r.operationId !== operationId || r.captureId !== captureId || r.category !== category)
    return invalid();
}
export async function getIntakeForm(token: string): Promise<ConsentPolicy> {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: "getPublicForm",
      token,
    }),
  );
  const p = object(r.consentPolicy);
  if (
    r.version !== 1 ||
    typeof p.version !== "string" ||
    typeof p.service !== "string" ||
    typeof p.whatsapp !== "string" ||
    typeof p.email !== "string"
  )
    return invalid();
  return p as ConsentPolicy;
}
export type IntakeSubmission = {
  token: string;
  submissionId: string;
  name: string;
  phone: string | null;
  email: string | null;
  category: IntakeCategory;
  details?: IntakeLeadershipDetails;
  consentVersion: string;
  consents: { service: boolean; whatsapp: boolean; email: boolean };
};
export async function submitIntake(q: IntakeSubmission) {
  const r = object(
    await callCallable("mandatoIntake", { version: 1, action: "submit", ...q }),
  );
  if (
    r.version !== 1 ||
    r.submissionId !== q.submissionId ||
    !["received", "withdrawn"].includes(String(r.status)) ||
    typeof r.managementToken !== "string"
  )
    return invalid();
  return {
    managementToken: r.managementToken,
    withdrawn: r.status === "withdrawn",
  };
}
export async function manageIntake(
  token: string,
  purposes?: ("whatsapp" | "email")[],
) {
  const r = object(
    await callCallable("mandatoIntake", {
      version: 1,
      action: purposes ? "revokeConsent" : "withdraw",
      token,
      ...(purposes ? { purposes } : {}),
    }),
  );
  if (r.version !== 1 || r.status !== (purposes ? "revoked" : "withdrawn"))
    return invalid();
}
