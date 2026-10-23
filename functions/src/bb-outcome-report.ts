import {describeBbCode} from './bb-error-codes';
import {FieldValue, type DocumentReference} from 'firebase-admin/firestore';
import {buildConference} from './bb-conference';
import {object, paymentOccurrences, type JsonObject, type BbSandboxClient} from './bb-pix-core';

export function buildOutcomeReport(batch: JsonObject, response: JsonObject, details:Record<string,JsonObject>={}) {
  const conference = buildConference(batch,response);
  const payments = (response.pagamentos as unknown[]).map(object);
  const rows = conference.rows.map(row => {
    const payment = payments.find(p=>String(p.identificadorPagamento)===row.paymentId)!;
    const state = row.bankState.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
    // Unknown/transient states never make the report final.
    const kind = state === 'CANCELADO' ? 'cancelled' : ['PAGO','EFETIVADO'].includes(state) ? 'paid' : ['REJEITADO','DEVOLVIDO','NAO EFETIVADO','RECUSADO'].includes(state) ? 'failed' : 'pending';
    const errors = Array.isArray(payment.erros) ? payment.erros.filter(e=>e!==0&&e!=='0') : [];
    const detail=details[row.paymentId]||{};
    const returnedReasons=Array.isArray(detail.listaDevolucao) ? detail.listaDevolucao.map(object).map(r=>[r.codigoMotivo ? describeBbCode(r.codigoMotivo) : '', typeof r.descricaoMotivo==='string' ? r.descricaoMotivo : ''].filter(Boolean).join(' — ')).filter(Boolean) : [];
    const cancellationReview=detail.cancellationRequested===true && state!=='CANCELADO';
    const cancellationReason=cancellationReview ? `Cancelamento solicitado anteriormente. Situação individual no BB: ${String(detail.estadoPagamento||'indisponível')}; situação no lote: ${row.bankState}. Cancelamento não confirmado de forma consistente; requer atenção.` : '';
    const reason=[cancellationReason,...returnedReasons,paymentOccurrences(detail),errors.length ? errors.map(describeBbCode).join('; ') : ''].filter(Boolean).join('; ');
    return {paymentId:row.paymentId,expenseId:row.expenseId,name:row.expectedName,cpf:row.expectedCpf,amountCents:row.amountCents,bankState:row.bankState,kind,cancellationReview,errors,reason:reason || (kind==='cancelled' ? 'Cancelamento confirmado pelo BB.' : kind==='failed' ? 'O BB informou a rejeição/devolução, mas ainda não disponibilizou o motivo nesta consulta.' : ''),detailUnavailable:detail.lookupFailed===true};
  });
  const pending = rows.filter(r=>r.kind==='pending').length;
  return {version:1,requestNumber:conference.requestNumber,generatedAtIso:new Date().toISOString(),final:pending===0,total:rows.length,pending,paidOccurrences:rows.filter(r=>r.kind==='paid'&&r.errors.length),paid:rows.filter(r=>r.kind==='paid').length,rows:rows.filter(r=>r.kind==='cancelled'||r.kind==='failed'||(r.kind!=='paid'&&r.errors.length)||r.cancellationReview)};
}

export async function refreshOutcomeReport(ref:DocumentReference,client:BbSandboxClient) {
  const batch=(await ref.get()).data()!;
  const startedAt=new Date().toISOString();
  const response=await client.call(`/requisicoes/${Number(batch.requestNumber)}`);
  // Resolve transient batch states using current individual evidence, without
  // downgrading final batch states. Retain both observations for auditing.
  buildConference(batch,response);
  const reconciliation:JsonObject[]=[];
  const unresolved=(response.pagamentos as unknown[]).map(object).filter(p=>!['PAGO','EFETIVADO','REJEITADO','DEVOLVIDO','CANCELADO','NAO EFETIVADO','RECUSADO'].includes(String(p.estadoPagamento||'').toUpperCase()));
  const resolvedDetails:Record<string,JsonObject>={};
  for(let i=0;i<unresolved.length;i+=4) await Promise.all(unresolved.slice(i,i+4).map(async p=>{
    const id=String(p.identificadorPagamento);
    try {
      const detail=await client.call(`/pix/${id}`);
      const individual=String(detail.estadoPagamento||'').toUpperCase();
      reconciliation.push({paymentId:id,batchState:String(p.estadoPagamento||''),individualState:individual});
      resolvedDetails[id]=detail;
      if(['PAGO','EFETIVADO','REJEITADO','DEVOLVIDO','CANCELADO','NAO EFETIVADO','RECUSADO'].includes(individual)) p.estadoPagamento=individual;
    } catch {reconciliation.push({paymentId:id,batchState:String(p.estadoPagamento||''),lookupFailed:true});}
  }));
  const initial=buildOutcomeReport(batch,response);
  const details:Record<string,JsonObject>={...resolvedDetails};
  const candidates=initial.rows.filter(r=>r.kind==='failed'||r.errors.length||r.cancellationReview);
  for(let i=0;i<candidates.length;i+=4) await Promise.all(candidates.slice(i,i+4).map(async row=>{
    try {details[row.paymentId]=await client.call(`/pix/${row.paymentId}`);}
    catch {details[row.paymentId]={lookupFailed:true};}
  }));
  // Cancellation requests remain visible even when the bank's batch endpoint regresses.
  const cancellationRequests=await ref.collection('cancellationRequests').get();
  const cancelledIds=[...new Set(cancellationRequests.docs.map(d=>String(d.data().paymentId||'')).filter(Boolean))];
  for(const id of cancelledIds) {
    try {details[id]={...await client.call(`/pix/${id}`),cancellationRequested:true};}
    catch {details[id]={...details[id],lookupFailed:true,cancellationRequested:true};}
  }
  const report={...buildOutcomeReport(batch,response,details),generatedAtIso:startedAt,reconciliation};
  // Serialize concurrent refreshes; an older query must not overwrite newer evidence.
  await ref.firestore.runTransaction(async tx=>{
    const target=ref.collection('outcomeReports').doc('current');
    const [existing,latestBatch]=await tx.getAll(target,ref);
    if (String(existing.data()?.generatedAtIso||'')>report.generatedAtIso) return;
    const previous=object(latestBatch.data()?.paymentStatuses);
    const statuses:Record<string,string>={};
    for (const payment of (response.pagamentos as unknown[]).map(object)) {
      const id=String(payment.identificadorPagamento),state=String(payment.estadoPagamento||'');
      const old=String(previous[id]||'');
      statuses[id]=['PAGO','CANCELADO'].includes(old.toUpperCase()) && ['PENDENTE',''].includes(state.toUpperCase()) ? old : state;
    }
    tx.set(target,{...report,tenantId:batch.tenantId});
    tx.set(ref,{paymentStatuses:statuses},{merge:true});
    tx.set(ref,{outcomeSummary:{final:report.final,pending:report.pending,occurrences:report.rows.length,generatedAtIso:report.generatedAtIso},updatedAt:FieldValue.serverTimestamp()},{merge:true});
  });
  return report;
}
