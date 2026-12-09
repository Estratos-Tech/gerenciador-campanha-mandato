import {requireLegacyMandatoBoundary} from './mandato-authorization';
import { runtimeServiceAccount } from './runtime-project';
import { integrationSecretValue, integrationSecretBindings, configurationEncryptionKey, assertCredentialFirestoreProject } from './integration-credentials';
import {refreshOutcomeReport} from './bb-outcome-report';
import {productionPayer,productionExpense,productionPayload} from './bb-production-core';
import {buildConference} from './bb-conference';
import { bankConfig, environment, saveBankConfig, settingsSummary } from './bb-bank-settings';
import { createHash, randomInt } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import {
  payableExpense,
  sourceIds,
  expenseTestPayments,
  sameExpense,
} from './payment-expenses';
import {
  HttpsError,
  onCall,
  type CallableRequest,
} from 'firebase-functions/v2/https';
import {
  BbError,
  BbSandboxClient,
  BB_TEST_PAYER,
  buildPixPayload,
  missingConfiguration,
  object,
  payloadDigest,
  paymentOccurrences,
  requestStates,
  scalarText,
  validateDate,
  validatePayments,
  type BbSandboxConfig,
  type JsonObject,
} from './bb-pix-core';

if (!getApps().length) initializeApp();
const db = getFirestore();
const bankMasterKey = defineSecret('BB_BANK_CONFIG_KEY');
const configSecret = defineSecret('BB_PIX_SANDBOX_CONFIG');

async function campaignConfig(tenantId: string): Promise<Partial<BbSandboxConfig>> {
  let config: JsonObject;
  const value = await integrationSecretValue(configSecret);
  try {
    config = object(JSON.parse(value));
  } catch {
    throw new HttpsError(
      'failed-precondition',
      'A configuração BB do backend não é um JSON válido.',
    );
  }
  const tenants = object(config.tenants);
  const selected = object(tenants[tenantId]);
  const read = (key: string) =>
    typeof selected[key] === 'string' ? (selected[key] as string) : '';
  return {
    clientId: read('clientId'),
    clientSecret: read('clientSecret'),
    appKey: read('appKey'),
    pfxBase64: read('pfxBase64'),
    passphrase: read('passphrase'),
  };
}

async function authorize(request: CallableRequest) {
  if (!request.auth)
    throw new HttpsError('unauthenticated', 'Entre no sistema para continuar.');
  assertCredentialFirestoreProject(db);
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
  await requireLegacyMandatoBoundary(db,request.auth.uid,tenantId);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(tenantId))
    throw new HttpsError('invalid-argument', 'Informe a campanha.');
  const platformAdmin =
    profile.platformRole === 'platform_admin';
  if (!platformAdmin && profile.tenantId !== tenantId)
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

function batchId(value: unknown) {
  const id = typeof value === 'string' ? value : '';
  if (!/^[a-f0-9-]{36}$/.test(id))
    throw new HttpsError('invalid-argument', 'Identificador do lote inválido.');
  return id;
}

function statePatch(response: JsonObject) {
  const code = scalarText(response.estadoRequisicao);
  return {
    bankResponse: response,
    bankState: code,
    bankStateLabel: requestStates[code] || 'Resposta recebida do BB',
    updatedAt: FieldValue.serverTimestamp(),
  };
}

function publicBatch(id: string, data: JsonObject) {
  const { createdAt, updatedAt: _updatedAt, ...safe } = data;
  return {
    ...safe,
    id,
    createdAtIso:
      createdAt instanceof Timestamp ? createdAt.toDate().toISOString() : '',
  };
}

export const manageBbPixSandbox = onCall(
  {
    region: 'southamerica-east1',
    cors: true,
    timeoutSeconds: 180,
    serviceAccount:
      runtimeServiceAccount(),
    secrets: integrationSecretBindings([configSecret, bankMasterKey]),
  },
  async (request) => {
    try {
      const { tenantId, uid } = await authorize(request);
      const action = String(request.data?.action || 'status');
      const legacy = () => campaignConfig(tenantId);
      if (action === 'settingsGet' || action === 'settingsSave') {
        const env = environment(request.data?.environment);
        if (action === 'settingsSave') return await saveBankConfig(tenantId, env, () => configurationEncryptionKey(bankMasterKey), legacy, request.data, uid);
        const saved = await bankConfig(tenantId, env, () => configurationEncryptionKey(bankMasterKey), legacy, undefined, true);
        return settingsSummary(saved.config, saved.version, env);
      }
      const modeRef=db.collection('bbPaymentModes').doc(tenantId);
      const activeEnv=environment((await modeRef.get()).data()?.environment||'sandbox');
      const env=request.data?.environment===undefined?activeEnv:environment(request.data.environment);
      const real=env==='production';
      const batchCollection=real?'bbPixProductionBatches':'bbPixSandboxBatches';
      const claimsCollection=real?'bbPixProductionExpenseClaims':'bbPixSandboxExpenseClaims';
      if(real&&action==='release')throw new HttpsError('permission-denied','Aprovação exclusivamente no app ou Gerenciador Financeiro BB PJ.');
      const savedConfig = await bankConfig(tenantId, env, configurationEncryptionKey(bankMasterKey), legacy);
      if(action==='activateEnvironment'){
        if(missingConfiguration(savedConfig.config).length)throw new HttpsError('failed-precondition','Complete as credenciais e o certificado deste ambiente.');
        if(real)productionPayer(savedConfig.config.account);
        await modeRef.set({tenantId,environment:env,updatedBy:uid,updatedAt:FieldValue.serverTimestamp()});
        await db.collection('auditLogs').add({tenantId,actorId:uid,action:'bb.environment.activated',environment:env,createdAt:FieldValue.serverTimestamp()});
        return {environment:env,message:'Ambiente de pagamentos atualizado.'};
      }
      if(real&&['prepare','send'].includes(action)&&activeEnv!=='production')throw new HttpsError('failed-precondition','Ative produção nas configurações antes de preparar pagamentos.');
      const config = savedConfig.config;
      const missing = missingConfiguration(config);
      if (action === 'payables') {
        const [expenses, claims] = await Promise.all([
          db
            .collection('campaignExpenses')
            .where('tenantId', '==', tenantId)
            .get(),
          db
            .collection(claimsCollection)
            .where('tenantId', '==', tenantId)
            .get(),
        ]);
        const claimed = new Set(
          claims.docs.map((item) => item.data().expenseId),
        );
        return {
          expenses: expenses.docs
            .filter((item) => !claimed.has(item.id))
            .sort((a, b) => {
              const x = a.data(), y = b.data();
              return String(x.importReference || '').localeCompare(String(y.importReference || ''))
                || (Number(x.sourceRow) || Number.MAX_SAFE_INTEGER) - (Number(y.sourceRow) || Number.MAX_SAFE_INTEGER)
                || a.id.localeCompare(b.id);
            })
            .map((item) => payableExpense(item.id, item.data(), tenantId))
            .filter(Boolean),
        };
      }
      if (action === 'status')
        return {
          environment: env,
          configured: missing.length === 0,
          missing,
          payer: real ? config.account||{} : BB_TEST_PAYER,
        };
      if (action === 'list') {
        const result = await db
          .collection(batchCollection)
          .where('tenantId', '==', tenantId)
          .orderBy('createdAt', 'desc')
          .limit(30)
          .get();
        return {
          batches: result.docs.map((item) => {
            const data = item.data();
            if (!request.data?.summariesOnly) return publicBatch(item.id, data);
            const transfers = data.bankResponse?.listaTransferencias || [];
            return {
              id:item.id, requestNumber:data.requestNumber, status:data.status,
              date:data.date, totalCents:data.totalCents, payments:[],
              paymentCount:data.payments?.length || 0, summaryOnly:true,
              allPaid:transfers.length>0 && transfers.every((p:JsonObject)=>String(data.paymentStatuses?.[String(p.identificadorPagamento)]||'').toUpperCase()==='PAGO'),
              bankState:data.bankState || '', bankStateLabel:data.bankStateLabel || '',
              paymentStatuses:data.paymentStatuses || {},
              conferenceSummary:data.conferenceSummary || null,
              outcomeSummary:data.outcomeSummary || null,
            };
          }),
        };
      }
      if (missing.length)
        throw new HttpsError(
          'failed-precondition',
          `Falta configurar no backend: ${missing.join(', ')}.`,
        );
      let client = new BbSandboxClient(config as BbSandboxConfig,undefined,env,real?productionPayer(config.account):BB_TEST_PAYER);
      if (action === 'testConnection') {
        await client.call('/proximos-numeros-requisicao');
        await db.collection('auditLogs').add({
          tenantId,
          actorId: uid,
          action: `bb.${env}.connection_tested`,
          createdAt: FieldValue.serverTimestamp(),
        });
        return {
          ok: true,
          environment: env,
          message: `Autenticação e conexão HTTPS com ${env==='production'?'produção':'sandbox'} confirmadas.`,
        };
      }

      const id = batchId(request.data?.batchId);
      const ref = db
        .collection(batchCollection)
        .doc(`${tenantId}--${id}`);
      if (action === 'prepare') {
        const ids =
          request.data?.expenseIds === undefined
            ? []
            : sourceIds(request.data.expenseIds,real?250:7);
        const expenseSources: JsonObject[] = [];
        if (ids.length) {
          const documents = await db.getAll(
            ...ids.map((id) => db.collection('campaignExpenses').doc(id)),
          );
          for (const item of documents) {
            const source = (real?productionExpense:payableExpense)(item.id, item.data() || {}, tenantId);
            if (!source)
              throw new HttpsError(
                'failed-precondition',
                'Uma despesa não está disponível para pagamento. Atualize a lista.',
              );
            expenseSources.push(source);
          }
        }
        if(real&&!ids.length)throw new HttpsError('invalid-argument','Produção exige despesas cadastradas no Financeiro.');
        const payments = real?expenseSources.map(s=>({keyType:s.keyType,key:s.key,amountCents:s.amountCents})) as import('./bb-pix-core').SandboxPayment[]:validatePayments(
          ids.length
            ? expenseTestPayments(expenseSources as { amountCents: number }[])
            : request.data?.payments,
          ids.length > 0,
        );
        const date = validateDate(request.data?.date);
        const digest = payloadDigest({ payments, date, expenseSources });
        // A reserva é compartilhada por credencial/conta do BB, mesmo em campanhas distintas.
        const accountKey = createHash('sha256')
          .update(
            `${env}:${real?JSON.stringify(productionPayer(config.account)):JSON.stringify(BB_TEST_PAYER)}`,
          )
          .digest('hex');
        let result: JsonObject = {};
        for (let attempt = 0; attempt < 5; attempt++) {
          const number = randomInt(1, 10_000_000);
          const reservation = db
            .collection(real?'bbPixProductionNumbers':'bbPixSandboxNumbers')
            .doc(`${accountKey}--${number}`);
          const saved = await db.runTransaction(async (transaction) => {
            const existing = await transaction.get(ref);
            if (existing.exists) {
              if (existing.data()?.digest !== digest)
                throw new HttpsError(
                  'already-exists',
                  'Este identificador já corresponde a outro lote.',
                );
              result = existing.data()!;
              return true;
            }
            if ((await transaction.get(reservation)).exists) return false;
            const payload = real?productionPayload(number,date,payments,productionPayer(config.account)):buildPixPayload(number,date,payments);
            result = {
              tenantId,
              environment: env,
              configVersion: savedConfig.version,
              requestNumber: number,
              status: 'draft',
              date,
              payments,
              expenseSources,
              digest,
              payload,
              totalCents: payments.reduce(
                (sum, payment) => sum + payment.amountCents,
                0,
              ),
              actorId: uid,
            };
            transaction.create(ref, {
              ...result,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            transaction.create(reservation, {
              batchPath: ref.path,
              createdAt: FieldValue.serverTimestamp(),
            });
            return true;
          });
          if (saved) return { batch: publicBatch(ref.id, result) };
        }
        throw new HttpsError(
          'aborted',
          'Não foi possível reservar um número de requisição. Tente novamente.',
        );
      }

      const snapshot = await ref.get();
      const batch = snapshot.data();
      if (
        !batch ||
        batch.tenantId !== tenantId ||
        batch.environment !== env
      )
        throw new HttpsError(
          'not-found',
          'Lote de teste não encontrado nesta campanha.',
        );
      if (action === 'batchGet') return {batch:publicBatch(ref.id,batch)};
      if (action === 'outcomeReportGet') return {outcomeReport:(await ref.collection('outcomeReports').doc('current').get()).data() || null};
      // Historical lots keep their original bank account after credential changes.
      if (action === 'conference' || action === 'conferenceGet') {
        const reportRef = ref.collection('conferences').doc('initial');
        const stored = await reportRef.get();
        if (stored.exists) return {conference:stored.data()};
        if (action === 'conferenceGet') throw new HttpsError('not-found','Este lote ainda não tem conferência salva.');
        if (!real || !['submitted','released','release_unknown','releasing'].includes(String(batch.status)))
          throw new HttpsError('failed-precondition','A conferência exige um lote de produção com envio confirmado.');
        const historical = await bankConfig(tenantId, env, configurationEncryptionKey(bankMasterKey), legacy, String(batch.configVersion || 'legacy'));
        const reader = new BbSandboxClient(historical.config as BbSandboxConfig,undefined,env,productionPayer(historical.config.account));
        const response = await reader.call(`/requisicoes/${Number(batch.requestNumber)}`);
        const sources = Array.isArray(batch.expenseSources) ? batch.expenseSources.map(object) : [];
        const metadata: Record<string, JsonObject> = {};
        if (sources.length) {
          const docs = await db.getAll(...sources.map(s=>db.collection('campaignExpenses').doc(String(s.id))));
          for (const doc of docs) if (doc.data()?.tenantId === tenantId) metadata[doc.id] = doc.data()!;
        }
        let report;
        try {report = {...buildConference(batch,response,metadata),tenantId,environment:env,generatedBy:uid};}
        catch (error) {throw new HttpsError('failed-precondition',error instanceof Error ? error.message : 'Consulta incompleta.');}
        const saved = await db.runTransaction(async tx=>{
          const existing = await tx.get(reportRef);
          if (existing.exists) return existing.data();
          tx.create(reportRef,report);
          tx.update(ref,{conferenceSummary:{generatedAtIso:report.generatedAtIso,counts:report.counts,total:report.total},updatedAt:FieldValue.serverTimestamp()});
          return report;
        });
        return {conference:saved};
      }
      const historical = await bankConfig(tenantId, env, configurationEncryptionKey(bankMasterKey), legacy, String(batch.configVersion || 'legacy'));
      client = new BbSandboxClient(historical.config as BbSandboxConfig,undefined,env,real?productionPayer(historical.config.account):BB_TEST_PAYER);
      if (action === 'outcomeReport') return {outcomeReport:await refreshOutcomeReport(ref,client)};
      const number = Number(batch.requestNumber);
      if (action === 'send') {
        if (request.data?.confirmation !== (real?'ENVIAR PARA APROVACAO NO BB':'ENVIAR TESTE'))
          throw new HttpsError(
            'failed-precondition',
            'Confirme a revisão e o envio do lote ao BB.',
          );
        validateDate(batch.date);
        const locked = await db.runTransaction(async (transaction) => {
          const current = await transaction.get(ref);
          if (current.data()?.status !== 'draft') return false;
          const sources = (current.data()?.expenseSources ||
            []) as JsonObject[];
          // A trava é pela despesa, não pelo lote, data ou filtro. Um timeout
          // também mantém a reserva: outro lote não pode repetir o pagamento.
          const claims = sources.map((source) =>
            db
              .collection(claimsCollection)
              .doc(`${tenantId}--${scalarText(source.id)}`),
          );
          const expenseDocs = sources.map((source) =>
            db.collection('campaignExpenses').doc(String(source.id)),
          );
          const expenses = expenseDocs.length
            ? await transaction.getAll(...expenseDocs)
            : [];
          const existingClaims = claims.length
            ? await transaction.getAll(...claims)
            : [];
          sources.forEach((source, index) => {
            sameExpense(
              source,
              (real?productionExpense:payableExpense)(
                String(source.id),
                expenses[index].data() || {},
                tenantId,
              ),
            );
            if (existingClaims[index].exists)
              throw new HttpsError(
                'already-exists',
                'Uma despesa já foi enviada em outro lote. Consulte o histórico; ela não pode ser paga novamente.',
              );
          });
          claims.forEach((claim, index) =>
            transaction.create(claim, {
              tenantId,
              expenseId: sources[index].id,
              batchId: ref.id,
              environment: env,
              createdAt: FieldValue.serverTimestamp(),
            }),
          );
          transaction.update(ref, {
            status: 'sending',
            updatedAt: FieldValue.serverTimestamp(),
          });
          return true;
        });
        if (!locked)
          return {
            batch: publicBatch(ref.id, (await ref.get()).data()!),
            alreadySubmitted: true,
          };
        try {
          const response = await client.call(
            '/lotes-transferencias-pix',
            'POST',
            batch.payload,
          );
          if (
            Number(response.numeroRequisicao) !== number ||
            !Array.isArray(response.listaTransferencias)
          )
            throw new BbError(
              'unavailable',
              'O BB retornou um lote inesperado. Consulte o número reservado antes de continuar.',
            );
          await ref.update({ ...statePatch(response), status: 'submitted' });
        } catch (error) {
          const uncertain =
            !(error instanceof BbError) ||
            !error.httpStatus ||
            error.httpStatus >= 500;
          await ref.update({
            status: uncertain ? 'submission_unknown' : 'rejected',
            lastError:
              error instanceof BbError
                ? error.message
                : 'Não foi possível persistir a confirmação. Consulte o lote.',
            updatedAt: FieldValue.serverTimestamp(),
          });
          throw error;
        }
        await db.collection('auditLogs').add({
          tenantId,
          actorId: uid,
          action: `bb.${env}.batch_submitted`,
          targetId: ref.id,
          requestNumber: number,
          createdAt: FieldValue.serverTimestamp(),
        });
      } else if (action === 'refresh') {
        if (batch.status === 'draft')
          return { batch: publicBatch(ref.id, batch) };
        const response = await client.call(
          `/lotes-transferencias-pix/${number}/solicitacao`,
        );
        if (
          Number(response.numeroRequisicao) !== number ||
          !Array.isArray(response.listaTransferencias)
        )
          throw new HttpsError(
            'data-loss',
            'A resposta do BB não corresponde ao lote solicitado.',
          );
        const submitted = ![
          'released',
          'releasing',
          'release_unknown',
        ].includes(String(batch.status));
        await ref.update({
          ...statePatch(response),
          ...(submitted ? { status: 'submitted' } : {}),
        });
        if (real) {
          const outcomeReport=await refreshOutcomeReport(ref,client);
          return {batch:publicBatch(ref.id,(await ref.get()).data()!),outcomeReport};
        }
      } else if (action === 'release') {
        if (request.data?.confirmation !== 'LIBERAR TESTE')
          throw new HttpsError(
            'failed-precondition',
            'Confirme a liberação de teste.',
          );
        // Confirmar o acolhimento e a consistência antes da liberação.
        const bank = await client.call(
          `/lotes-transferencias-pix/${number}/solicitacao`,
        );
        const transfers = Array.isArray(bank.listaTransferencias)
          ? bank.listaTransferencias
          : [];
        if (
          Number(bank.numeroRequisicao) !== number ||
          !['1', '4', '8'].includes(String(bank.estadoRequisicao)) ||
          transfers.length !== batch.payments.length ||
          !transfers.every(
            (row) => object(row).indicadorMovimentoAceito === 'S',
          )
        )
          throw new HttpsError(
            'failed-precondition',
            'O BB ainda não confirmou todos os lançamentos como consistentes. Consulte o lote e confira os erros.',
          );
        const locked = await db.runTransaction(async (transaction) => {
          const current = await transaction.get(ref);
          if (current.data()?.status !== 'submitted') return false;
          const sources = (current.data()?.expenseSources ||
            []) as JsonObject[];
          const refs = sources.map((source) =>
            db.collection('campaignExpenses').doc(String(source.id)),
          );
          const currentExpenses = refs.length
            ? await transaction.getAll(...refs)
            : [];
          sources.forEach((source, index) =>
            sameExpense(
              source,
              (real?productionExpense:payableExpense)(
                String(source.id),
                currentExpenses[index].data() || {},
                tenantId,
              ),
            ),
          );

          transaction.update(ref, {
            status: 'releasing',
            updatedAt: FieldValue.serverTimestamp(),
          });
          return true;
        });
        if (!locked)
          throw new HttpsError(
            'failed-precondition',
            'Este lote já foi liberado ou tem uma operação pendente. Consulte o estado no BB.',
          );
        try {
          const response = await client.call('/liberar-pagamentos', 'POST', {
            numeroRequisicao: number,
            indicadorFloat: 'N',
          });
          if (
            typeof response.mensagemRetorno !== 'string' ||
            !response.mensagemRetorno
          )
            throw new BbError(
              'unavailable',
              'Resposta de liberação inesperada. Consulte o lote.',
            );
          await ref.update({
            status: 'released',
            releaseResponse: response,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } catch (error) {
          const uncertain =
            !(error instanceof BbError) ||
            !error.httpStatus ||
            error.httpStatus >= 500;
          await ref.update({
            status: uncertain ? 'release_unknown' : 'submitted',
            lastError:
              error instanceof BbError
                ? error.message
                : 'Consulte o resultado da liberação no BB.',
            updatedAt: FieldValue.serverTimestamp(),
          });
          throw error;
        }
        try {
          const updated = await client.call(`/lotes-transferencias-pix/${number}/solicitacao`);
          if (Number(updated.numeroRequisicao) === number && Array.isArray(updated.listaTransferencias))
            await ref.update(statePatch(updated));
        } catch {
          // Liberação confirmada: falha na consulta posterior não autoriza reenviar.
        }
        await db.collection('auditLogs').add({
          tenantId,
          actorId: uid,
          action: 'bb.sandbox.batch_released',
          targetId: ref.id,
          requestNumber: number,
          createdAt: FieldValue.serverTimestamp(),
        });
      } else if (action === 'payment' || action === 'receipt') {
        const paymentId = String(request.data?.paymentId || '');
        const transfers = object(batch.bankResponse).listaTransferencias;
        if (
          !/^\d{17}$/.test(paymentId) ||
          !Array.isArray(transfers) ||
          !transfers.some(
            (row) => String(object(row).identificadorPagamento) === paymentId,
          )
        )
          throw new HttpsError(
            'permission-denied',
            'Este lançamento não pertence ao lote da campanha.',
          );
        if (action === 'receipt') {
          const stored = (await ref.collection('paymentChecks').doc(paymentId).get()).data();
          const receipt = stored?.receipt;
          const lines = receipt?.['Lista Linhas Comprovante'] || receipt?.listaLinhasComprovante;
          if (stored?.receiptAvailable && Array.isArray(lines) && lines.length && lines.every((line: unknown) => typeof line === 'string')) {
            return {environment:env, response:receipt, receiptAvailable:true};
          }
        }
        const paymentDetail = async () => {
          const payment = await client.call(`/pix/${paymentId}`);
          try {
            const requestState = await client.call(`/requisicoes/${number}`);
            const rows = Array.isArray(requestState.pagamentos) ? requestState.pagamentos : [];
            const row = rows.map(object).find((item) => String(item.identificadorPagamento) === paymentId);
            if (row) {
              payment.estadoPagamentoNoLote = scalarText(row.estadoPagamento);
              payment.errosNoLote = Array.isArray(row.erros) ? row.erros.filter((code) => Number.isInteger(code)) : [];
            }
          } catch {
            // Uma consulta secundária indisponível não apaga o retorno individual.
          }
          return payment;
        };
        const stateSummary = (payment: JsonObject) => {
          const individual = scalarText(payment.estadoPagamento) || 'Não informado';
          const inBatch = scalarText(payment.estadoPagamentoNoLote);
          return inBatch && inBatch !== individual ? `${individual} (consulta individual); ${inBatch} (consulta do lote)` : individual;
        };
        let response: JsonObject;
        try {
          response = action === 'receipt'
            ? await client.call(`/pix/${paymentId}/comprovante`)
            : await paymentDetail();
        } catch (error) {
          if (action !== 'receipt' || !(error instanceof BbError) || !['21001', '22001'].includes(error.bankCode || '')) throw error;
          const payment = await paymentDetail();
          const paymentState = stateSummary(payment);
          const receiptReason = error.bankCode === '22001' ? 'pagamento não efetuado' : 'pagamento não localizado no serviço de comprovantes';
          const nextStep = ['REJEITADO', 'CANCELADO', 'DEVOLVIDO'].includes(paymentState.toUpperCase()) ? 'O banco não confirmou uma transferência concluída. Verifique a ocorrência antes de qualquer novo envio.' : 'Consulte novamente após o processamento e a atualização bancária; não reenvie o lote.';
          const occurrences = paymentOccurrences(payment);
          const message = `Comprovante indisponível no BB (código ${error.bankCode}: ${receiptReason}). Situação consultada no BB: ${paymentState}.${occurrences ? ` Motivo retornado pelo BB: ${occurrences}.` : ''} A liberação do lote não significa pagamento concluído. ${nextStep}`;
          await ref.set({ paymentStatuses: { [paymentId]: paymentState } }, { merge: true });
          await ref.collection('paymentChecks').doc(paymentId).set({ payment, receiptAvailable: false, receiptErrorCode: error.bankCode, checkedAt: FieldValue.serverTimestamp() }, { merge: true });
          return { environment: env, receiptAvailable: false, message, payment };
        }
        if (action === 'payment') {
          response = { ...response, motivosPagamento: paymentOccurrences(response) };
          await ref.set({ paymentStatuses: { [paymentId]: stateSummary(response) } }, { merge: true });
        }
        if (action === 'receipt') {
          const lines = response['Lista Linhas Comprovante'] || response.listaLinhasComprovante;
          if (!Array.isArray(lines) || !lines.length || !lines.every((line) => typeof line === 'string'))
            throw new HttpsError('data-loss', 'O BB não retornou linhas válidas de comprovante. Não foi gerado comprovante pelo sistema.');
        }
        await ref
          .collection('paymentChecks')
          .doc(paymentId)
          .set(
            { [action]: response, checkedAt: FieldValue.serverTimestamp(), ...(action === 'receipt' ? { receiptAvailable: true, receiptErrorCode: FieldValue.delete() } : {}) },
            { merge: true },
          );
        return { environment: env, response, ...(action === 'receipt' ? { receiptAvailable: true } : {}) };
      } else {
        throw new HttpsError(
          'invalid-argument',
          'Operação de teste não reconhecida.',
        );
      }
      return { batch: publicBatch(ref.id, (await ref.get()).data()!) };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      if (error instanceof BbError)
        throw new HttpsError(
          error.code === 'invalid-argument'
            ? 'invalid-argument'
            : error.code === 'unavailable'
              ? 'unavailable'
              : 'failed-precondition',
          error.message,
        );
      // Nunca expor erros brutos que possam conter parâmetros bancários ou segredos.
      throw new HttpsError(
        'internal',
        'Não foi possível concluir a operação. Atualize o histórico antes de tentar novamente.',
      );
    }
  },
);
