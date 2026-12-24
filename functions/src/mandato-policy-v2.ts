import type { IamPlatformProof } from "./mandato-platform-iam-admin";
import { type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { MANDATO_PROFILES } from "./mandato-policy";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { readMandatoPlanCeiling } from "./mandato-plan-entitlements";
import { readMandatoSupportSession } from "./mandato-platform-support";
import { readUmbrellaContext, readUmbrellaBindingGrant, type UmbrellaBinding } from "./mandato-umbrella";

export type V2Data = Record<string, any>;
/** The C10 agreement, not a client role or profile name alone, identifies its plan administrator. */
export async function isMandatoPlanAdministrator(
  db: Firestore,
  tx: Transaction,
  context: { uid: string; tenantId: string; member: V2Data },
): Promise<boolean> {
  if (!context.member.profileIds.includes("plan_administrator")) return false;
  const agreement = (await tx.get(db.doc(`mandatoBillingAgreements/${context.tenantId}`))).data();
  return agreement?.tenantId === context.tenantId && agreement.administratorUid === context.uid;
}
export const v2Revision = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER;
export function v2Fail(
  reason: string,
  code: ConstructorParameters<typeof HttpsError>[0] = "failed-precondition",
): never {
  throw new HttpsError(code, "Não foi possível concluir a operação de governança.", { reason });
}
export const v2Invalid = (): never => v2Fail("INVALID_REQUEST", "invalid-argument");
export { V2_ADMIN_ACTIONS, V2_PERMISSIONS } from "./mandato-permission-catalog";
import { V2_ADMIN_ACTIONS, V2_PERMISSIONS, V2_STRATEGY_ACTIONS, V2_DELIVERY_ACTIONS } from "./mandato-permission-catalog";
const registered = new Set<string>(V2_PERMISSIONS.map((p) => p.id));
export function v2PermissionIds(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 500 ||
    value.some((v) => typeof v !== "string") ||
    new Set(value).size !== value.length
  )
    v2Invalid();
  if ((value as string[]).some((v) => !registered.has(v)))
    v2Fail("UNKNOWN_PERMISSION", "invalid-argument");
  return [...(value as string[])].sort();
}
export function v2ProfileIds(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 50 ||
    value.some((v) => !isCursorDocumentId(v)) ||
    new Set(value).size !== value.length
  )
    v2Invalid();
  return [...(value as string[])].sort();
}
export function v2Name(value: unknown): string {
  if (typeof value !== "string") v2Invalid();
  const name = (value as string).trim().normalize("NFC");
  if (
    !name ||
    name.length > 80 ||
    Array.from(name).some((c) => {
      const code = c.codePointAt(0)!;
      return code < 32 || (code >= 127 && code <= 159);
    })
  )
    v2Invalid();
  return name;
}
export const v2NameKey = (name: string) =>
  name.normalize("NFC").toLocaleLowerCase("pt-BR").normalize("NFC");
/** C02 entitlement for the legislative system profile, including existing persisted seeds. */
export function v2SystemProfilePermissions(id: keyof typeof MANDATO_PROFILES): string[] {
  return [...new Set([
    ...MANDATO_PROFILES[id],
    ...(id === "gestor_gabinete" ? V2_DELIVERY_ACTIONS : []),
    ...(id === "assessor_legislativo" ? ["legislativo.planos-eleitorais.read"] : []),
    ...(id === "assessor_legislativo" ? [
      "politica.estrategias.read",
      "politica.estrategias.write",
      "politica.estrategias.analyze",
    ] : []),
  ])].sort();
}
export function v2ReadProfile(id: string, data: V2Data | undefined, tenantId: string) {
  if (
    !data ||
    data.schemaVersion !== 2 ||
    data.tenantId !== tenantId ||
    !v2Revision(data.revision) ||
    data.revision < 1 ||
    !["active", "archived"].includes(data.status) ||
    !["custom", "system"].includes(data.kind)
  )
    v2Fail("POLICY_UNAVAILABLE");
  try {
    if (
      v2Name(data.name) !== data.name ||
      v2NameKey(data.name) !== data.nameKey ||
      JSON.stringify(v2PermissionIds(data.permissionIds)) !== JSON.stringify(data.permissionIds)
    )
      v2Fail("POLICY_UNAVAILABLE");
  } catch {
    v2Fail("POLICY_UNAVAILABLE");
  }
  const system = Object.hasOwn(MANDATO_PROFILES, id);
  if (system !== (data.kind === "system"))
    v2Fail("POLICY_UNAVAILABLE");
  if (system) {
    const current = v2SystemProfilePermissions(id as keyof typeof MANDATO_PROFILES);
    const legacy = [...MANDATO_PROFILES[id as keyof typeof MANDATO_PROFILES]].sort();
    const previous = id === "assessor_legislativo"
      ? [...new Set([...legacy, "legislativo.planos-eleitorais.read"])].sort()
      : legacy;
    if (JSON.stringify(data.permissionIds) !== JSON.stringify(current) &&
        JSON.stringify(data.permissionIds) !== JSON.stringify(previous) &&
        JSON.stringify(data.permissionIds) !== JSON.stringify(legacy))
      v2Fail("POLICY_UNAVAILABLE");
    // Old system rows remain readable; the explicit C02 profile entitlement is applied
    // by the server and still intersected with the C10 plan ceiling at authorization.
    return { ...data, permissionIds: current };
  }
  return data;
}
export function v2ReadMember(uid: string, data: V2Data | undefined, tenantId: string) {
  if (
    !isCursorDocumentId(uid) ||
    !data ||
    data.tenantId !== tenantId ||
    data.governanceTenantId !== tenantId ||
    data.policyVersion !== 2 ||
    data.onboardingOnly === true ||
    typeof data.active !== "boolean" ||
    !v2Revision(data.revision)
  )
    v2Fail("POLICY_UNAVAILABLE");
  try {
    if (JSON.stringify(v2ProfileIds(data.profileIds)) !== JSON.stringify(data.profileIds))
      v2Fail("POLICY_UNAVAILABLE");
  } catch {
    v2Fail("POLICY_UNAVAILABLE");
  }
  return data;
}
export function v2Summary(id: string, row: V2Data) {
  return {
    id,
    name: row.name as string,
    kind: row.kind as "system" | "custom",
    status: row.status as "active" | "archived",
    revision: row.revision as number,
  };
}
export const v2MemberSummary = (uid: string, row: V2Data) => ({
  uid,
  displayName:
    typeof row.name === "string" && row.name.trim() ? row.name.trim().slice(0, 160) : "Membro",
  active: row.active as boolean,
  profileIds: [...row.profileIds] as string[],
  revision: row.revision as number,
});
export async function readMandatoV2Context(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  support?: { token: unknown; operation: string; iamProof?: IamPlatformProof; umbrella?: boolean; umbrellaBinding?: UmbrellaBinding },
) {
  if (!isCursorDocumentId(uid)) v2Fail("AUTH_REQUIRED", "unauthenticated");
  const user = (await tx.get(db.doc(`users/${uid}`))).data();
  const supportAccess = support
    ? support.umbrellaBinding
      ? await readUmbrellaBindingGrant(db, tx, uid, support.umbrellaBinding, support.operation)
      : support.umbrella
      ? await readUmbrellaContext(db, tx, uid, support.token, support.operation)
      : await readMandatoSupportSession(db, tx, uid, support.token, undefined, support.operation, support.iamProof)
    : null;
  const tenantId = supportAccess?.tenantId ?? user?.tenantId;
  if (!isCursorDocumentId(tenantId) || (!supportAccess && (!user || user.active !== true)))
    v2Fail("ACTION_FORBIDDEN", "permission-denied");
  const [tenantSnapshot, guardSnapshot] = await tx.getAll(
      db.doc(`tenants/${tenantId}`),
      db.doc(`mandatoGovernance/${tenantId}`),
    ),
    tenant = tenantSnapshot.data(),
    guard = guardSnapshot.data();
  if (tenant?.status !== "active") v2Fail("TENANT_UNAVAILABLE");
  if (
    !guard ||
    guard.policyVersion !== 2 ||
    guard.catalogVersion !== 2 ||
    guard.state !== "ready" ||
    guard.legacyConverged !== true ||
    !v2Revision(guard.policyRevision) ||
    !v2Revision(guard.revision) ||
    !Number.isSafeInteger(guard.managerCount) ||
    guard.managerCount < 1 ||
    !Number.isSafeInteger(guard.profileCount) ||
    guard.profileCount < Object.keys(MANDATO_PROFILES).length ||
    guard.profileCount > 200
  )
    v2Fail("POLICY_UNAVAILABLE");
  const ceiling = await readMandatoPlanCeiling(db, tx, tenantId, tenant!);
  if (supportAccess) {
    const delegable = new Set(v2PermissionIds(guard.delegablePermissionIds));
    if (supportAccess.permissionIds.some((id) => !delegable.has(id))) v2Fail("POLICY_UNAVAILABLE");
    const permissionIds = supportAccess.permissionIds.filter((id) => !ceiling || ceiling.has(id));
    const allowed = new Set(permissionIds);
    return {
      uid: uid!,
      tenantId,
      umbrellaBinding: "umbrellaBinding" in supportAccess ? supportAccess.umbrellaBinding as UmbrellaBinding : undefined,
      member: {
        tenantId,
        governanceTenantId: tenantId,
        policyVersion: 2,
        active: true,
        revision: guard.policyRevision,
        profileIds: [],
        name: typeof user?.name === "string" ? user.name : "Suporte da plataforma",
      } as V2Data,
      guard,
      root: db.doc(`mandatoGovernance/${tenantId}`),
      profiles: db.doc(`mandatoGovernance/${tenantId}`).collection("profiles"),
      permissionIds,
      assert(action: string) {
        if (!allowed.has(action)) v2Fail("ACTION_FORBIDDEN", "permission-denied");
      },
      canRemove(ids: readonly string[]) {
        return ids
          .filter((id) => !ceiling || ceiling.has(id))
          .every((id) => allowed.has(id) && delegable.has(id));
      },
      canDelegate(_ids: readonly string[]) {
        return _ids.every((id) => allowed.has(id) && delegable.has(id));
      },
    };
  }
  const member = v2ReadMember(uid!, user, tenantId),
    root = db.doc(`mandatoGovernance/${tenantId}`),
    profiles = root.collection("profiles"),
    ids = member.profileIds as string[],
    docs = ids.length ? await tx.getAll(...ids.map((id) => profiles.doc(id))) : [];
  const assignedPermissionIds = [
    ...new Set(
      docs.flatMap((doc, i) => {
        const row = v2ReadProfile(ids[i], doc.data(), tenantId);
        if (row.status !== "active") v2Fail("POLICY_UNAVAILABLE");
        return row.permissionIds as string[];
      }),
    ),
  ].sort();
  const cabinetAdministrator = member.profileIds.includes("gestor_gabinete");
  const permissionIds = [...new Set([
    ...assignedPermissionIds,
    ...(cabinetAdministrator ? V2_ADMIN_ACTIONS : []),
  ])].filter((id) => !ceiling || ceiling.has(id)).sort();
  let delegable: string[];
  try {
    // ADR 059 extends the effective delegation ceiling for historical guards
    // without rewriting their persisted policy snapshot.
    delegable = v2PermissionIds([...new Set([...guard.delegablePermissionIds, ...V2_STRATEGY_ACTIONS, ...V2_DELIVERY_ACTIONS])]);
  } catch {
    v2Fail("POLICY_UNAVAILABLE");
  }
  const allowed = new Set(permissionIds);
  const planAdministrator = ceiling !== null &&
    await isMandatoPlanAdministrator(db, tx, { uid: uid!, tenantId, member });
  const mayDelegate = (id: string) => delegable.includes(id) &&
    (planAdministrator
      ? ceiling!.has(id)
      : cabinetAdministrator
        ? !ceiling || ceiling.has(id)
        : allowed.has(id));
  return {
    uid: uid!,
    tenantId,
    umbrellaBinding: undefined,
    member,
    guard,
    root,
    profiles,
    permissionIds,
    assert(action: string) {
      if (!allowed.has(action)) v2Fail("ACTION_FORBIDDEN", "permission-denied");
    },
    canRemove(ids: readonly string[]) {
      return ids
        .filter((id) => !ceiling || ceiling.has(id))
        .every(mayDelegate);
    },
    canDelegate(ids: readonly string[]) {
      return ids.every(mayDelegate);
    },
  };
}
