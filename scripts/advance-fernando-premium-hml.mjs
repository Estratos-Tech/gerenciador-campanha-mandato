// One-time HML maintenance authorized by the tenant owner: Premium access now, billing unchanged.
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootRequire = createRequire(new URL('../package.json', import.meta.url));
const functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { Firestore } = functionsRequire('@google-cloud/firestore');
const { Timestamp } = functionsRequire('firebase-admin/firestore');
const { civilDate, effectiveTerms } = functionsRequire('./lib/mandato-plan-entitlements');

const PROJECT = 'campanha-ulissis-lima-hml';
const TENANT = 'fernando-maximo-mandato';
const TARGET = { planId: 'premium', planRevision: 2, effectiveCompetence: '2027-01' };
const EXPECTED = { agreementRevision: 9, policyRevision: 19, guardRevision: 18 };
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
      const tenantRef = db.doc(`tenants/${TENANT}`);
      const agreementRef = db.doc(`mandatoBillingAgreements/${TENANT}`);
      const guardRef = db.doc(`mandatoGovernance/${TENANT}`);
      const [tenantDoc, agreementDoc, guardDoc] = await tx.getAll(
        tenantRef, agreementRef, guardRef);
      const tenant = tenantDoc.data(), agreement = agreementDoc.data();
      const guard = guardDoc.data();
      const month = civilDate().slice(0, 7);
      if (month !== '2026-12' || tenant?.status !== 'active' ||
          tenant.platformBillingVersion !== 1 || tenant.systemMode !== 'mandate' ||
          agreement?.tenantId !== TENANT || !agreement.activatedAt ||
          agreement.revision !== EXPECTED.agreementRevision || agreement.earlyAccess ||
          guard?.state !== 'ready' || guard.policyVersion !== 2 ||
          guard.catalogVersion !== 2 || guard.legacyConverged !== true ||
          guard.policyRevision !== EXPECTED.policyRevision ||
          guard.revision !== EXPECTED.guardRevision)
        throw Error('Estado do acordo ou da política divergiu; nenhuma escrita aplicada.');

      const current = effectiveTerms(agreement.terms, month);
      const next = agreement.terms.filter(term => term.effectiveCompetence > month)
        .sort((a, b) => a.effectiveCompetence.localeCompare(b.effectiveCompetence))[0];
      if (!current || !Array.isArray(current.permissionIds) || !next ||
          next.planId !== TARGET.planId || next.planRevision !== TARGET.planRevision ||
          next.effectiveCompetence !== TARGET.effectiveCompetence ||
          !Array.isArray(next.permissionIds))
        throw Error('O plano Premium agendado divergiu; nenhuma escrita aplicada.');
      const before = new Set(current.permissionIds);
      const premium = new Set(next.permissionIds);
      const added = [...premium].filter(permission => !before.has(permission));
      if (added.length !== 20 || [...before].some(permission => !premium.has(permission)))
        throw Error('A diferença de permissões divergiu; nenhuma escrita aplicada.');

      const commercialDigest = hash({ terms: agreement.terms, dueDay: agreement.dueDay });
      const summary = { project: PROJECT, tenantId: TENANT, premiumCompetence: TARGET.effectiveCompetence,
        addedToCeiling: added.length,
        agreementRevision: agreement.revision + 1, policyRevision: guard.policyRevision + 1,
        commercialDigest, applied: args[0] === '--apply' };
      if (args[0] === '--preview') return summary;

      const operationId = randomUUID();
      const at = Timestamp.now();
      const activatedAt = at.toDate().toISOString();
      const operatorHash = hash(['firebase-cli', account.user.email.toLowerCase()]);
      const receipt = { version: 1, operationId, status: 'completed', resourceId: TENANT,
        revision: agreement.revision + 1, accessActivatedAt: activatedAt,
        billingEffectiveCompetence: TARGET.effectiveCompetence };
      tx.update(agreementRef, { earlyAccess: { ...TARGET, activatedAt }, revision: agreement.revision + 1 });
      tx.update(guardRef, { policyRevision: guard.policyRevision + 1, revision: guard.revision + 1 });
      tx.create(db.doc(`mandatoBillingOperations/${operatorHash}/operations/${operationId}`), {
        requestHash: hash([TENANT, TARGET, EXPECTED]), result: receipt, createdAt: at,
        source: 'scoped-hml-maintenance',
      });
      tx.create(db.doc(`mandatoBillingAudit/${hash([operatorHash, operationId])}`), {
        action: 'advancePlanAccessMaintenance', resourceId: TENANT,
        revision: agreement.revision + 1, actorHash: operatorHash, at,
        addedToCeiling: added.length,
        commercialDigest, source: 'scoped-hml-maintenance',
      });
      return { ...summary, operationId, activatedAt };
    }, { readOnly: args[0] === '--preview' });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.terminate();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
