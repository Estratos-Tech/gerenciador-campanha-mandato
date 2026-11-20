import { runtimeServiceAccount } from './runtime-environment';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { bankConfig, environment, saveBankConfig, settingsSummary } from './bb-bank-settings';
import { object } from './bb-pix-core';
if (!getApps().length) initializeApp();
const db = getFirestore();
const master = defineSecret('BB_BANK_CONFIG_KEY');
const legacySecret = defineSecret('BB_PIX_SANDBOX_CONFIG');
async function authorize(request: CallableRequest) {
  if (!request.auth)
    throw new HttpsError('unauthenticated', 'Entre no sistema para continuar.');
  const snapshot = await db.collection('users').doc(request.auth.uid).get();
  const profile = snapshot.data();
  if (
    !profile ||
    profile.active !== true ||
    profile.role !== 'admin' ||
    profile.accessScope === 'territory_agenda'
  )
    throw new HttpsError(
      'permission-denied',
      'Somente administradores financeiros podem acessar os lotes Pix.',
    );
  const tenantId = String(request.data?.tenantId || '');
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(tenantId))
    throw new HttpsError('invalid-argument', 'Informe a campanha.');
  const platformAdmin =
    profile.platformRole === 'platform_admin' ||
    request.auth.token.email === 'gabrielols381@gmail.com';
  if (!platformAdmin && (profile.tenantId || 'ulissis-lima-2026') !== tenantId)
    throw new HttpsError(
      'permission-denied',
      'Esta campanha não pertence ao seu acesso.',
    );
  const tenant = await db.collection('tenants').doc(tenantId).get();
  if (!tenant.exists || tenant.data()?.status !== 'active')
    throw new HttpsError(
      'failed-precondition',
      'A campanha precisa estar ativa.',
    );
  return { uid: request.auth.uid, tenantId };
}

export const manageBbBankSettings = onCall({region:'southamerica-east1',cors:true,timeoutSeconds:60,serviceAccount:runtimeServiceAccount(),secrets:[master,legacySecret]}, async request => {
  const {uid,tenantId} = await authorize(request);
  const data = object(request.data), env = environment(data.environment);
  const legacy = object(object(object(JSON.parse(legacySecret.value() || '{}')).tenants)[tenantId]);
  if (data.action === 'settingsGet') {
    const saved = await bankConfig(tenantId,env,master.value(),legacy);
    return settingsSummary(saved.config,saved.version,env);
  }
  if (data.action === 'settingsSave') return saveBankConfig(tenantId,env,master.value(),legacy,data,uid);
  throw new HttpsError('invalid-argument','Operação de configuração inválida.');
});
