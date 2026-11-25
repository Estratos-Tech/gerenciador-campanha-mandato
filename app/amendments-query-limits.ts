import type { Unified } from './amendments-types';
import { proposalSummary } from './amendment-prototype-model';
import { fnasAwaitingCollection, fnasAwaitingCollectionMessage } from './amendment-fnas-coverage';
export const amendmentsQueryLimitsId = 'amendments-query-limits';
export const amendmentsQueryLimitsHref = `#${amendmentsQueryLimitsId}`;
export const amendmentLimitId = (code:string) => `amendments-limit-${code}`;
export function focusAmendmentLimit(code:string) {
  requestAnimationFrame(() => {
    const target=document.getElementById(amendmentLimitId(code));
    target?.querySelector('details')?.setAttribute('open','');
    target?.focus();
  });
}
export function amendmentLimits(row:Unified):string[] {
  const limits=new Set<string>();
  const year=Number(row.amendment.slice(0,4));
  const proposal=proposalSummary(row.rows,row.financial,row.essential?.budgetUnits||[]);
  const units=row.rows.map(r=>r.budgetUnit||'');
  const relevant=new Set(['siop','transparencia','parcerias',...row.rows.map(r=>r.source)]);
  if(units.some(u=>u.startsWith('36')))relevant.add('investsus-fns');
  if(units.some(u=>u==='55901'))relevant.add('fnas');
  if(units.some(u=>u.startsWith('26')))relevant.add('fnde');
  for(const source of row.financial?.sourceCoverage || []) {
    if(!relevant.has(source.source))continue;
    if(!['ok','not_applicable'].includes(source.status))limits.add(fnasAwaitingCollection(source.source,source.status,year)?`FNAS: ${fnasAwaitingCollectionMessage}${source.checkedAt?` Estado anterior registrado em ${source.checkedAt}.`:''}`:`${source.source}: ${source.status === 'not_connected' ? 'fonte não conectada' : source.status === 'unauthorized' ? 'acesso recusado na tentativa registrada; não comprova recusa atual' : source.status}. ${source.message || ''}${source.checkedAt ? ` Tentativa: ${source.checkedAt}.` : ''}`);
  }
  for(const record of row.rows)if(record.coverageMessage)limits.add(record.coverageMessage);
  if (proposal.limitedSources.some(s => s.source === 'discricionarias')) limits.add('Transferegov — Discricionárias e Legais: o retrato não cobre integralmente os vínculos de propostas de convênio, contrato de repasse ou termo de fomento com a emenda.');
  if(proposal.missingCount){
    const count=`${proposal.missingCount} ${proposal.missingCount===1?'indicação':'indicações'}`;
    if(proposal.coverageComplete){
      limits.add(`${count} sem proposta vinculada nas fontes aplicáveis com cobertura confirmada neste retrato. A constatação vale apenas para as fontes consultadas.`);
    }else{
      const sourceNames:Record<string,string>={discricionarias:'Discricionárias e Legais',parcerias:'Parcerias',transferegov:'Transferegov', 'investsus-fns':'FNS público',fnde:'FNDE'};
      const statusNames:Record<string,string>={partial:'cobertura parcial',not_connected:'fonte não conectada',not_configured:'acesso não configurado',unavailable:'indisponível',unauthorized:'acesso recusado na tentativa registrada',error:'falha na coleta',never_checked:'ainda não consultada'};
      const sources=proposal.limitedSources.map(s=>`${sourceNames[s.source]||s.source}: ${statusNames[s.status]||s.status}`).join('; ');
      limits.add(`${count} com proposta ainda não localizada neste retrato. ${sources?`Cobertura das integrações aplicáveis: ${sources}. `:''}O indicador de propostas não tem confirmação completa; isso não comprova ausência de proposta.`);
    }
  }
  const missing=Object.entries(row.financial?.metrics||{}).filter(([key,m])=>m.coverage!=='confirmed'&&!(key==='proposals'&&proposal.missingCount)).map(([key])=>({budget:'dotação',proposals:'propostas',committed:'empenhado',paid:'pago',indications:'indicações'}[key])).filter(Boolean);
  if(row.financial?.metrics.indications?.coverage==='conflict' && row.financial.metrics.indications.excluded.some(item=>item.source==='parcerias' && /sem correspondência segura|vínculo ambíguo/i.test(item.reason)))
    limits.add('Indicações do SIOP e vínculos de Parcerias não conciliados por beneficiário, valor ou classificação. Os registros de Parcerias permanecem como evidência; excesso e saldo de indicação não são confirmados.');
  if(row.financial?.metrics.indications?.coverage==='partial' && row.financial.metrics.indications.excluded.some(item=>item.source==='parcerias' && /FNAS corrobora/.test(item.reason)))
    limits.add('As programações FNAS coincidem com a indicação SIOP por CNPJ e valor, mas a exportação FNAS tem cobertura parcial e Parcerias publica valores diferentes. O total SIOP é conhecido; os saldos de indicação ainda não são confirmados.');
  if(missing.length)limits.add(`Cobertura incompleta: ${[...new Set(missing)].join(', ')}. Ausência de dado não equivale a zero.`);
  if(!row.financial)limits.add('Retrato anterior sem projeção financeira completa. Atualize a coleta para materializar as operações.');
  if(units.some(u=>u==='55901')&&!row.financial?.sourceCoverage?.some(s=>s.source==='fnas'))limits.add(year===2026?`FNAS: ${fnasAwaitingCollectionMessage} Propostas de Parcerias não equivalem a repasses fundo a fundo.`:'FNAS não conectado para este exercício: propostas de Parcerias não equivalem a repasses fundo a fundo.');
  if(units.some(u=>u.startsWith('26'))&&!row.financial?.sourceCoverage?.some(s=>s.source==='fnde'))limits.add('FNDE não conectado: não é possível confirmar ausência de beneficiário ou proposta.');
  if(units.some(u=>u.startsWith('36'))&&!row.financial?.sourceCoverage?.some(s=>s.source==='investsus-fns'))limits.add('FNS sem tentativa neste retrato. Estado histórico não confirma disponibilidade atual.');
  return [...limits];
}
