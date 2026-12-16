// One-time, revision-guarded recovery for the C10 plan administrator in HML.
// Restores only the grants needed to read/manage profiles and open Dashboard.
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootRequire = createRequire(new URL('../package.json', import.meta.url));
const functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { Firestore } = functionsRequire('@google-cloud/firestore');
const { Timestamp } = functionsRequire('firebase-admin/firestore');
const { v2PermissionIds, v2ReadProfile, v2ReadMember } = functionsRequire('./lib/mandato-policy-v2');
const { effectiveTerms } = functionsRequire('./lib/mandato-plan-entitlements');
const PROJECT = 'campanha-ulissis-lima-hml';
const TENANT = 'fernando-maximo-mandato';
const PROFILE = 'plan_administrator';
const EXPECTED_PROFILE_REVISION = 5;
const EXPECTED_POLICY_REVISION = 18;
const EXPECTED_PERMISSIONS = [
  'legislativo.minutas.write', 'legislativo.monitores.manage', 'legislativo.proposicoes.read',
  'politica.estrategias.analyze', 'politica.estrategias.read', 'politica.estrategias.write',
];
const RESTORED_PERMISSIONS = ['gabinete.perfis.read', 'gabinete.perfis.update', 'orcamento.emendas.read'];
const hash = value => createHash('sha256').update(value).digest('hex');

export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--preview', '--apply'].includes(args[0]))
    throw Error('Use --preview ou --apply.');
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].some(value => value && value !== PROJECT))
    throw Error('Esta recuperação usa apenas o projeto HML remoto.');
  const cli = rootRequire('firebase-tools/lib/auth');
  const api = rootRequire('firebase-tools/lib/api');
  const account = cli.getProjectDefaultAccount(process.cwd()) || cli.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token || !account.user?.email) throw Error('Firebase CLI sem identidade administrativa.');
  const db = new Firestore({ projectId: PROJECT, preferRest: true, credentials: {
    client_id: api.clientId(), client_secret: api.clientSecret(),
    refresh_token: account.tokens.refresh_token, type: 'authorized_user',
  } });
  try {
    const result = await db.runTransaction(async tx => {
      const root = db.doc(`mandatoGovernance/${TENANT}`);
      const profileRef = root.collection('profiles').doc(PROFILE);
      const [tenantDoc, guardDoc, agreementDoc, profileDoc] = await tx.getAll(
        db.doc(`tenants/${TENANT}`), root, db.doc(`mandatoBillingAgreements/${TENANT}`), profileRef,
      );
      const tenant = tenantDoc.data(), guard = guardDoc.data(), agreement = agreementDoc.data();
      if (!agreement?.administratorUid) throw Error('Administrador C10 ausente.');
      const memberDoc = await tx.get(db.doc(`users/${agreement.administratorUid}`));
      const member = memberDoc.data();
      if (tenant?.status !== 'active' || tenant.systemMode !== 'mandate' || tenant.platformBillingVersion !== 1 ||
          guard?.state !== 'ready' || guard.policyVersion !== 2 || guard.catalogVersion !== 2 ||
          guard.legacyConverged !== true || guard.policyRevision !== EXPECTED_POLICY_REVISION ||
          !Number.isSafeInteger(guard.revision) || guard.revision >= Number.MAX_SAFE_INTEGER - 1 ||
          agreement.tenantId !== TENANT || member?.active !== true || member.role !== 'admin' ||
          member.tenantId !== TENANT || !member.profileIds?.includes('gestor_gabinete') ||
          !member.profileIds?.includes(PROFILE)) throw Error('Autoridade do gabinete divergiu; nenhuma escrita aplicada.');
      v2ReadMember(memberDoc.id, member, TENANT);
      const profile = v2ReadProfile(PROFILE, profileDoc.data(), TENANT);
      if (profile.kind !== 'custom' || profile.status !== 'active' ||
          profile.revision !== EXPECTED_PROFILE_REVISION ||
          JSON.stringify(profile.permissionIds) !== JSON.stringify(EXPECTED_PERMISSIONS))
        throw Error('Perfil mudou desde o diagnóstico; nenhuma escrita aplicada.');
      const current = effectiveTerms(agreement.terms);
      if (!current || RESTORED_PERMISSIONS.some(permission => !current.permissionIds?.includes(permission)))
        throw Error('O plano vigente não permite a recuperação solicitada.');
      const nextPermissions = v2PermissionIds([...profile.permissionIds, ...RESTORED_PERMISSIONS]);
      const summary = { project: PROJECT, tenant: TENANT, profile: PROFILE,
        currentPlan: current.planId, currentCompetence: current.effectiveCompetence,
        beforeCount: profile.permissionIds.length, addedPermissions: RESTORED_PERMISSIONS,
        afterCount: nextPermissions.length, profileRevision: profile.revision + 1,
        policyRevision: guard.policyRevision + 1, applied: args[0] === '--apply' };
      if (args[0] === '--apply') {
        const operationId = randomUUID(), now = Timestamp.now();
        tx.update(profileRef, { permissionIds: nextPermissions, revision: profile.revision + 1, updatedAt: now });
        tx.update(root, { revision: guard.revision + 1, policyRevision: guard.policyRevision + 1 });
        tx.create(root.collection('administrativeAccessChanges').doc(operationId), {
          schemaVersion: 1, action: 'recoverPlanAdministratorAccess', operationId,
          operatorHash: hash(account.user.email.toLowerCase()), memberUid: memberDoc.id,
          beforePermissionIds: profile.permissionIds, afterPermissionIds: nextPermissions,
          beforeProfileRevision: profile.revision, beforePolicyRevision: guard.policyRevision,
          createdAt: now,
        });
        tx.create(root.collection('v2Audit').doc(hash(`recoverPlanAdministratorAccess:${operationId}`)), {
          action: 'administrativeAccessRecovery', operationId,
          operatorHash: hash(account.user.email.toLowerCase()), resourceHash: hash(JSON.stringify(PROFILE)),
          addedPermissionIds: RESTORED_PERMISSIONS, profileRevision: profile.revision + 1,
          policyRevision: guard.policyRevision + 1, createdAt: now,
        });
        return { ...summary, operationId };
      }
      return summary;
    }, { readOnly: args[0] === '--preview' });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.terminate();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => { console.error(error.code ?? error.message); process.exitCode = 1; });
