import type { Firestore, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { isCursorDocumentId } from "./mandato-page-cursor";
import {
  assertMandatoAction,
  assertMandatoGovernanceReady,
  resolveMandatoPolicy,
  MandatoPolicyError,
  type MandatoPolicyContext,
} from "./mandato-policy";
import { readMandatoV2Context } from "./mandato-policy-v2";

type Data = Record<string, any>;
interface OperationalV2Context {
  readonly uid: string;
  readonly tenantId: string;
  readonly policyVersion: 2;
  readonly revision: number;
  readonly policyRevision: number;
  readonly profileIds: readonly string[];
  readonly permissions: readonly string[];
}
export type MandatoOperationalContext = MandatoPolicyContext | OperationalV2Context;
const v2Contexts = new WeakMap<object, Awaited<ReturnType<typeof readMandatoV2Context>>>();
function translated(error: unknown): never {
  if (error instanceof HttpsError) {
    const reason = (error.details as Data | undefined)?.reason;
    if (
      ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "TENANT_UNAVAILABLE", "POLICY_UNAVAILABLE"].includes(
        reason,
      )
    )
      throw new MandatoPolicyError(reason);
  }
  throw error;
}
/** Only server-created contexts are accepted, for both generations. No DTO is authorization. */
export function assertMandatoOperationalAction(
  context: MandatoOperationalContext,
  action: string,
  tenantId: string,
) {
  const v2 = context && v2Contexts.get(context);
  if (!v2) return assertMandatoAction(context as MandatoPolicyContext, action, tenantId);
  if (tenantId !== v2.tenantId) throw new MandatoPolicyError("ACTION_FORBIDDEN");
  try {
    v2.assert(action);
  } catch (error) {
    translated(error);
  }
}
/** Authorization is resolved again inside the caller's transaction, including profile changes. */
export async function readMandatoAuthorization(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  support?: { token: unknown; operation: string },
) {
  if (!isCursorDocumentId(uid)) throw new MandatoPolicyError("AUTH_REQUIRED");
  const member = (await tx.get(db.doc(`users/${uid}`))).data() ?? {};
  if (support) {
    try {
      const v2 = await readMandatoV2Context(db, tx, uid, support),
        tenant = (await tx.get(db.doc(`tenants/${v2.tenantId}`))).data() ?? {},
        actor = Object.freeze({
          uid,
          tenantId: v2.tenantId,
          policyVersion: 2 as const,
          revision: v2.member.revision as number,
          policyRevision: v2.guard.policyRevision as number,
          profileIds: Object.freeze([] as string[]),
          permissions: Object.freeze([...v2.permissionIds]),
        });
      v2Contexts.set(actor, v2);
      return { actor, member: v2.member, tenantId: v2.tenantId, tenant, guard: v2.guard };
    } catch (error) {
      translated(error);
    }
  }
  const tenantId = member.tenantId;
  if (!isCursorDocumentId(tenantId)) throw new MandatoPolicyError("ACTION_FORBIDDEN");
  const [tenantDoc, guardDoc] = await tx.getAll(
      db.doc(`tenants/${tenantId}`),
      db.doc(`mandatoGovernance/${tenantId}`),
    ),
    tenant = tenantDoc.data() ?? {},
    guard = guardDoc.data();
  let actor: MandatoOperationalContext;
  if (member.policyVersion === 2 || guard?.policyVersion === 2) {
    if (member.policyVersion !== 2 || guard?.policyVersion !== 2)
      throw new MandatoPolicyError("POLICY_UNAVAILABLE");
    try {
      const v2 = await readMandatoV2Context(db, tx, uid);
      actor = Object.freeze({
        uid,
        tenantId,
        policyVersion: 2 as const,
        revision: v2.member.revision as number,
        policyRevision: v2.guard.policyRevision as number,
        profileIds: Object.freeze([...v2.member.profileIds] as string[]),
        permissions: Object.freeze([...v2.permissionIds]),
      });
      v2Contexts.set(actor, v2);
    } catch (error) {
      translated(error);
    }
  } else {
    actor = resolveMandatoPolicy(uid, member, tenantId, tenant);
    assertMandatoGovernanceReady(guard);
  }
  return { actor: actor!, member, tenantId, tenant, guard };
}
const newer = (version: unknown) => version !== undefined && version !== 1;
/** A legacy adapter must map its action or deny it for a v2 account/cabinet. */
export async function authorizeMandatoLegacyBoundary(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  tenantId: string | undefined,
  permission?: string | readonly string[],
) {
  if (!isCursorDocumentId(uid)) throw new MandatoPolicyError("AUTH_REQUIRED");
  if (tenantId !== undefined && !isCursorDocumentId(tenantId))
    throw new MandatoPolicyError("ACTION_FORBIDDEN");
  const member = (await tx.get(db.doc(`users/${uid}`))).data() ?? {},
    own = isCursorDocumentId(member.tenantId) ? (member.tenantId as string) : undefined,
    requested = tenantId ?? own;
  const ownGuard = own ? (await tx.get(db.doc(`mandatoGovernance/${own}`))).data() : undefined,
    targetGuard =
      requested && requested !== own
        ? (await tx.get(db.doc(`mandatoGovernance/${requested}`))).data()
        : ownGuard;
  const managed =
    newer(member.policyVersion) ||
    newer(ownGuard?.policyVersion) ||
    newer(targetGuard?.policyVersion);
  if(member.onboardingOnly===true)throw new MandatoPolicyError('ACTION_FORBIDDEN');
  if (!managed) return undefined;
  if (!permission || (Array.isArray(permission) && !permission.length) || !own || requested !== own)
    throw new MandatoPolicyError("ACTION_FORBIDDEN");
  const context = await readMandatoAuthorization(db, tx, uid);
  if (context.actor.policyVersion !== 2) throw new MandatoPolicyError("POLICY_UNAVAILABLE");
  for (const action of typeof permission === "string" ? [permission] : permission)
    assertMandatoOperationalAction(context.actor, action, context.tenantId);
  return context;
}
export function mandatoAuthorizationError(error: unknown): never {
  if (error instanceof HttpsError) throw error;
  if (error instanceof MandatoPolicyError)
    throw new HttpsError(
      error.reason === "AUTH_REQUIRED"
        ? "unauthenticated"
        : error.reason === "ACTION_FORBIDDEN"
          ? "permission-denied"
          : "failed-precondition",
      "Operação não autorizada.",
      { reason: error.reason },
    );
  throw new HttpsError("unavailable", "Autorização indisponível.", {
    reason: "DEPENDENCY_UNAVAILABLE",
  });
}
/** Fence unconverted authenticated endpoints without changing legacy v1 authorization rules. */
export async function requireLegacyMandatoBoundary(
  db: Firestore,
  uid: string | undefined,
  tenantId?: string,
  permission?: string | readonly string[],
) {
  try {
    return await db.runTransaction((tx) => authorizeMandatoLegacyBoundary(db, tx, uid, tenantId, permission), {
      readOnly: true,
    });
  } catch (error) {
    mandatoAuthorizationError(error);
  }
}
/** Ambiguous global writers cannot target a cabinet while a v2 cabinet exists. */
export async function requireLegacyMandatoGlobal(db:Firestore){
 const managed=await db.collection('mandatoGovernance').where('policyVersion','==',2).limit(1).get();
 if(!managed.empty)throw new HttpsError('failed-precondition','A integração global legada requer escopo explícito.',{reason:'LEGACY_GLOBAL_SCOPE_UNAVAILABLE'});
}
/** Public/worker legacy paths have no authority to write into a migrated cabinet. */
export async function requireLegacyMandatoTenant(
  db: Firestore,
  tenantId: string,
  tx?: Transaction,
) {
  if (!isCursorDocumentId(tenantId))
    throw new HttpsError("failed-precondition", "Gabinete indisponível.");
  const ref = db.doc(`mandatoGovernance/${tenantId}`),
    row = (tx ? await tx.get(ref) : await ref.get()).data();
  if (newer(row?.policyVersion))
    throw new HttpsError(
      "failed-precondition",
      "Este fluxo legado não está disponível neste gabinete.",
      { reason: "POLICY_UNAVAILABLE" },
    );
}
