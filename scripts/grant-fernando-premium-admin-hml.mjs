// One-time HML profile update explicitly requested by the tenant owner.
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootRequire = createRequire(new URL('../package.json', import.meta.url));
const functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { Firestore } = functionsRequire('@google-cloud/firestore');
const { Timestamp } = functionsRequire('firebase-admin/firestore');
const { civilDate, effectiveAccessTerms, effectiveTerms } = functionsRequire('./lib/mandato-plan-entitlements');
const { v2PermissionIds } = functionsRequire('./lib/mandato-policy-v2');

const PROJECT = 'campanha-ulissis-lima-hml';
const TENANT = 'fernando-maximo-mandato';
const EXPECTED = { agreementRevision: 10, policyRevision: 20, guardRevision: 19, profileRevision: 6 };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--preview', '--apply'].includes(args[0]))
    throw Error('Use --preview ou --apply.');
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].some(value => value && value !== PROJECT))
    throw Error('Operação permitida somente no projeto HML remoto.');

  const cli = rootRequire('firebase-tools/lib/auth');
  const api = rootRequire('firebase-tools/lib/api');
  const account = cli.getProjectDefaultAccount(process.cwd()) || cli.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token || !account.user?.email)
    throw Error('Identidade Firebase CLI indisponível.');
  const db = new Firestore({ projectId: PROJECT, preferRest: true, credentials: {
    client_id: api.clientId(), client_secret: api.clientSecret(),
    refresh_token: account.tokens.refresh_token, type: 'authorized_user',
  } });
  try {
    const result = await db.runTransaction(async tx => {
      const root = db.doc(`mandatoGovernance/${TENANT}`);
      const profileRef = root.collection('profiles').doc('plan_administrator');
      const [tenantDoc, agreementDoc, guardDoc, profileDoc] = await tx.getAll(
        db.doc(`tenants/${TENANT}`), db.doc(`mandatoBillingAgreements/${TENANT}`), root, profileRef);
      const tenant = tenantDoc.data(), agreement = agreementDoc.data();
      const guard = guardDoc.data(), profile = profileDoc.data();
      const month = civilDate().slice(0, 7);
      if (month !== '2026-12' || tenant?.status !== 'active' ||
          tenant.platformBillingVersion !== 1 || tenant.systemMode !== 'mandate' ||
          agreement?.tenantId !== TENANT || agreement.revision !== EXPECTED.agreementRevision ||
          agreement.earlyAccess?.planId !== 'premium' ||
          agreement.earlyAccess?.planRevision !== 2 ||
          agreement.earlyAccess?.effectiveCompetence !== '2027-01' ||
          guard?.state !== 'ready' || guard.policyVersion !== 2 ||
          guard.catalogVersion !== 2 || guard.legacyConverged !== true ||
          guard.policyRevision !== EXPECTED.policyRevision ||
          guard.revision !== EXPECTED.guardRevision ||
          profile?.kind !== 'custom' || profile.status !== 'active' ||
          profile.revision !== EXPECTED.profileRevision ||
          !Array.isArray(profile.permissionIds))
        throw Error('Estado do gabinete divergiu; nenhuma escrita aplicada.');

      const commercial = effectiveTerms(agreement.terms, month);
      const premium = effectiveAccessTerms(agreement, month);
      if (!commercial || !premium || premium.planId !== 'premium' ||
          premium.effectiveCompetence !== '2027-01' ||
          !Array.isArray(commercial.permissionIds) || !Array.isArray(premium.permissionIds))
        throw Error('Plano efetivo divergiu; nenhuma escrita aplicada.');
      const oldSet = new Set(commercial.permissionIds);
      const newActions = premium.permissionIds.filter(permission => !oldSet.has(permission));
      if (newActions.length !== 20 || commercial.permissionIds.some(permission => !premium.permissionIds.includes(permission)))
        throw Error('Conjunto de ações Premium divergiu; nenhuma escrita aplicada.');

      const uid = agreement.administratorUid;
      if (typeof uid !== 'string' || !uid) throw Error('Administrador ausente.');
      const memberDoc = await tx.get(db.doc(`users/${uid}`));
      const member = memberDoc.data();
      const members = await tx.get(db.collection('users').where('tenantId', '==', TENANT));
      const assignees = members.docs.filter(doc => doc.get('active') === true &&
        (doc.get('profileIds') || []).includes('plan_administrator'));
      if (member?.active !== true || member.role !== 'admin' || member.tenantId !== TENANT ||
          !member.profileIds?.includes('gestor_gabinete') ||
          !member.profileIds?.includes('plan_administrator') ||
          assignees.length !== 1 || assignees[0].id !== uid)
        throw Error('Atribuição administrativa divergiu; nenhuma escrita aplicada.');
      const activeProfiles = await tx.getAll(...member.profileIds.map(id => root.collection('profiles').doc(id)));
      const assigned = new Set(activeProfiles.filter(doc => doc.get('status') === 'active')
        .flatMap(doc => doc.get('permissionIds') || []));
      const missing = newActions.filter(permission => !assigned.has(permission));
      const delegable = new Set(guard.delegablePermissionIds || []);
      if (missing.length !== 17 || missing.some(permission => !delegable.has(permission)))
        throw Error('Permissões administrativas divergiram; nenhuma escrita aplicada.');
      const updated = v2PermissionIds([...profile.permissionIds, ...missing]);
      const summary = { project: PROJECT, tenantId: TENANT, profileId: 'plan_administrator',
        assignees: assignees.length, addedPermissions: missing, beforeCount: profile.permissionIds.length,
        afterCount: updated.length, profileRevision: profile.revision + 1,
        policyRevision: guard.policyRevision + 1, agreementRevision: agreement.revision,
        applied: args[0] === '--apply' };
      if (args[0] === '--preview') return summary;

      const operationId = randomUUID(), at = Timestamp.now();
      const operatorHash = hash(['firebase-cli', account.user.email.toLowerCase()]);
      tx.update(profileRef, { permissionIds: updated, revision: profile.revision + 1, updatedAt: at });
      tx.update(root, { revision: guard.revision + 1, policyRevision: guard.policyRevision + 1 });
      tx.create(root.collection('administrativeAccessChanges').doc(operationId), {
        schemaVersion: 1, action: 'grantEarlyPremiumToPlanAdministrator', operationId,
        operatorHash, memberUid: uid, beforePermissionIds: profile.permissionIds,
        afterPermissionIds: updated, beforeProfileRevision: profile.revision,
        beforePolicyRevision: guard.policyRevision, createdAt: at,
      });
      tx.create(root.collection('v2Audit').doc(hash(['grantEarlyPremiumToPlanAdministrator', operationId])), {
        action: 'administrativeProfileGrant', operationId, actorHash: operatorHash,
        resourceHash: hash('plan_administrator'), addedPermissionIds: missing,
        revision: profile.revision + 1, policyRevision: guard.policyRevision + 1,
        completedAt: at,
      });
      return { ...summary, operationId };
    }, { readOnly: args[0] === '--preview' });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.terminate();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
