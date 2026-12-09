import { runtimeServiceAccount } from './runtime-project';
import { integrationSecretValue, integrationSecretBindings, configurationEncryptionKey } from './integration-credentials';
import {refreshOutcomeReport} from './bb-outcome-report';
import {getApps, initializeApp} from 'firebase-admin/app';
import {getFirestore, FieldValue} from 'firebase-admin/firestore';
import {onRequest} from 'firebase-functions/v2/https';
import {onDocumentCreated} from 'firebase-functions/v2/firestore';
import {defineSecret} from 'firebase-functions/params';
import {webhookEdgeChecks, parseWebhookEvents, webhookEventId, batchContainsWebhook, type BbWebhookEvent} from './bb-webhook-core';
import {warn} from 'firebase-functions/logger';
import {bankConfig} from './bb-bank-settings';
import {BbSandboxClient, type BbSandboxConfig} from './bb-pix-core';
import {productionPayer} from './bb-production-core';

if (!getApps().length) initializeApp();
const db = getFirestore();
const edgeKey = defineSecret('BB_WEBHOOK_EDGE_KEY');
const masterKey = defineSecret('BB_BANK_CONFIG_KEY');
const region = 'southamerica-east1';
const serviceAccount = runtimeServiceAccount();

export const receiveBbPaymentsWebhook = onRequest({region, serviceAccount,
  ingressSettings:'ALLOW_INTERNAL_AND_GCLB', secrets: integrationSecretBindings([edgeKey]), timeoutSeconds:60,
  maxInstances:5, cors:false,
}, async (req,res) => {
  res.set('Cache-Control','no-store');
  // A server-managed pin registry supports the bank's certificate rotation.
  try {
    const trust = (await db.doc('bbWebhookInfrastructure/production').get()).data();
    const pins = Array.isArray(trust?.fingerprints) ? trust.fingerprints : [];
    const edgeChecks = webhookEdgeChecks(name => req.get(name) || '', (await integrationSecretValue(edgeKey)), pins);
    if (!edgeChecks.accepted) {
      warn('BB webhook authentication rejected', edgeChecks);
      res.sendStatus(403); return;
    }
    if (req.method !== 'POST') {res.sendStatus(405); return;}
    const path = /^\/v1\/pagamentos\/([a-f0-9-]{36})\/?$/.exec(req.path);
    if (!path) {res.sendStatus(404); return;}
    const route = (await db.doc(`bbWebhookRoutes/${path[1]}`).get()).data();
    if (!route?.enabled || route.environment !== 'production' || !route.tenantId) {res.sendStatus(404); return;}
    let events: BbWebhookEvent[];
    try {events = parseWebhookEvents(req.rawBody);} catch {res.sendStatus(400); return;}
    const unique = new Map(events.map(e => [webhookEventId(path[1],e), e]));
    // Commit before acknowledging. Redeliveries cannot create another event.
    await db.runTransaction(async tx => {
      const refs = [...unique.keys()].map(id => db.doc(`bbWebhookEvents/${id}`));
      const existing = await tx.getAll(...refs);
      refs.forEach((ref,i) => {
        if (!existing[i].exists) tx.create(ref, {tenantId:route.tenantId,
          contract:String(route.contract), applicationId:String(route.applicationId),
          routeId:path[1], environment:'production', event:unique.get(ref.id),
          status:'received', receivedAt:FieldValue.serverTimestamp()});
      });
    });
    res.status(200).json({received:true});
  } catch {
    // No payloads, personal data or credential-bearing exceptions in logs.
    console.error('BB webhook persistence unavailable');
    res.sendStatus(503);
  }
});

export const reconcileBbPaymentWebhook = onDocumentCreated({region, serviceAccount,
  document:'bbWebhookEvents/{eventId}', secrets: integrationSecretBindings([masterKey]), retry:true,
  timeoutSeconds:180, maxInstances:3,
}, async trigger => {
  const snap = trigger.data;
  if (!snap) return;
  const current = (await snap.ref.get()).data();
  if (!current || current.status === 'processed') return;
  const event = current.event as BbWebhookEvent;
  const tenantId = String(current.tenantId);
  const batches = await db.collection('bbPixProductionBatches')
    .where('tenantId','==',tenantId).where('requestNumber','==',event.requestNumber).limit(2).get();
  // Never infer ownership from beneficiary names, CPF, or amount.
  if (batches.size !== 1 || !batchContainsWebhook(batches.docs[0].data(),tenantId,event)) {
    await snap.ref.set({status:'awaiting_reconciliation',reason:'batch_or_payment_not_matched',updatedAt:FieldValue.serverTimestamp()},{merge:true});
    return;
  }
  const batch = batches.docs[0];
  const saved = await bankConfig(tenantId,'production',configurationEncryptionKey(masterKey),{},String(batch.data().configVersion));
  if (Number(saved.config.account?.contract) !== Number(current.contract)) {
    await snap.ref.set({status:'awaiting_reconciliation',reason:'contract_mismatch'},{merge:true});return;
  }
  const client = new BbSandboxClient(saved.config as BbSandboxConfig,undefined,'production',productionPayer(saved.config.account));
  // This component has no release/send action. Only receipt reads are performed.
  const receipt = event.state === 1 ? await client.call(`/pix/${event.paymentId}/comprovante`) : null;
  if (receipt) {
    const lines = receipt['Lista Linhas Comprovante'] || receipt.listaLinhasComprovante;
    if (!Array.isArray(lines) || !lines.length || !lines.every(x => typeof x === 'string')) throw new Error('BB receipt not available yet');
  }
  await refreshOutcomeReport(batch.ref,client);
  await db.runTransaction(async tx => {
    const [latestBatch, latestEvent] = await tx.getAll(batch.ref,snap.ref);
    if (latestEvent.data()?.status === 'processed') return;
    if (!batchContainsWebhook(latestBatch.data() || {},tenantId,event)) throw new Error('Batch changed');
    tx.set(batch.ref.collection('paymentChecks').doc(event.paymentId), {
      webhook:event, checkedAt:FieldValue.serverTimestamp(),
      ...(receipt ? {receipt,receiptAvailable:true,receiptErrorCode:FieldValue.delete()} : {}),
    },{merge:true});
    // Non-paid notifications must not downgrade an already settled payment.
    if (event.state === 1) tx.set(batch.ref,{paymentStatuses:{[event.paymentId]:'Pago'},updatedAt:FieldValue.serverTimestamp()},{merge:true});
    tx.set(snap.ref,{status:'processed',batchId:batch.id,processedAt:FieldValue.serverTimestamp()},{merge:true});
  });
});
