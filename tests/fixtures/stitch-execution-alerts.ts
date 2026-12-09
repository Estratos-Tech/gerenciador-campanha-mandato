import { alertPriority, filterExecutionAlerts, sortExecutionAlerts, summarizeExecutionAlerts, validateAlertRequest, type ExecutionAlert, type ExecutionAlertPage, type ExecutionAlertSource, type AlertRequest, type ExecutionAlertType } from '../../lib/stitch-execution-alerts';
export type AlertScenario = 'normal'|'partial'|'empty'|'unavailable'|'denied'|'malformed';
export const alertFixtureClock = '2026-12-07T12:00:00-03:00';
const types: ExecutionAlertType[]=['official_blocker','financial_conflict','official_deadline','official_pending'];
/** Synthetic evidence and financial facts; never returned by a remote API. */
export function alertFixtureItems(): ExecutionAlert[] {
  const make=(n:number,type:ExecutionAlertType,title:string,amountCents:number|null,due:string|null=null):ExecutionAlert=>({
    id:`synthetic-occurrence-${n}`,occurrenceKey:`synthetic-condition-${n}`,episode:1,revision:1,ruleId:`fixture-${type}`,ruleVersion:1,type,
    ...alertPriority(type,due,alertFixtureClock),state:'open',origin:'change',year:2026,amendment:`20269001000${n}`,cnpj:'00000000000191',source:n===1?'SIOP':n===4?'FNS':'Transferegov',officialRecordId:`SYNTHETIC-${n}`,
    title,beneficiary:`Entidade demonstrativa ${n}`,officialText:`Exemplo sintético de ${title.toLocaleLowerCase('pt-BR')}. Nenhuma consulta oficial foi realizada.`,interpretation:'Classificação calculada pela regra C04-A1 no relógio demonstrativo.',treatment:null,
    evidence:{sourceUrl:null,sourcePublishedAt:null,checkedAt:alertFixtureClock,snapshotId:'synthetic-2026',evidenceRef:`fixture-evidence-${n}`},
    value:{amountCents,coverage:amountCents===null?'unavailable':'confirmed',basis:type==='official_blocker'?'explicit_blocked_parcel':'explicit_affected_parcel',financialFactId:amountCents===null?null:`synthetic-fact-${n}`},
    firstDetectedAt:'2026-12-06T12:00:00-03:00',lastObservedAt:alertFixtureClock,resolvedAt:null,read:false,eventRef:{kind:'amendments',id:String(n).padStart(64,'0')}
  });
  const resolved=make(6,'official_pending','Pendência atendida na fonte demonstrativa',56500000);
  resolved.state='resolved';resolved.resolvedAt='2026-12-03T10:00:00-03:00';resolved.read=true;
  resolved.officialText='Exemplo sintético de publicação posterior confirmando o atendimento da mesma pendência.';
  const baseline=make(4,'official_pending','Aguardando documento complementar',null);
  baseline.origin='baseline';baseline.read=true;baseline.eventRef=null;
  return [make(1,'official_blocker','Impedimento técnico publicado',230000000),make(2,'financial_conflict','Divergência na conciliação financeira',null),make(3,'official_deadline','Cláusula suspensiva próxima do vencimento',320000000,'2026-12-25'),baseline,make(5,'official_deadline','Entrega documental com prazo vencido',null,'2026-12-06'),resolved];
}
export function createExecutionAlertFixture(tenantId='gabinete-test',identityKey='synthetic-identity-1',uid='test-assessor') {
  const reads=new Set<string>(),cursors=new Map<string,{fingerprint:string;offset:number;expires:number}>();
  const fingerprint=(request:AlertRequest)=>JSON.stringify({...request,cursor:undefined,uid,identityKey});
  const source: ExecutionAlertSource & {scenario:AlertScenario} = {
    scenario:'normal',
    async page(request) {
      // Delay only simulates I/O; the rules use the fixed, visible fixture clock.
      await new Promise(resolve=>setTimeout(resolve,180));
      validateAlertRequest(request,tenantId,[2024,2025,2026]);
      if(source.scenario==='unavailable')throw new Error('unavailable');
      if(source.scenario==='denied')throw new Error('permission-denied');
      if(source.scenario==='malformed')return {contractVersion:7};
      const partial=source.scenario==='partial',empty=source.scenario==='empty';
      const all=empty?[]:alertFixtureItems().map(a=>({...a,read:a.read||!!a.eventRef&&reads.has(`${a.eventRef.kind}:${a.eventRef.id}`)}));
      const key=fingerprint(request);let offset=0;
      if(request.cursor){const cursor=cursors.get(request.cursor);if(!cursor||cursor.fingerprint!==key||cursor.expires<Date.now())throw new Error('CURSOR_EXPIRED');offset=cursor.offset;}
      const selected=sortExecutionAlerts(filterExecutionAlerts(all,request)),limit=request.limit??20;
      let nextCursor:string|null=null;
      if(offset+limit<selected.length){nextCursor=crypto.randomUUID();cursors.set(nextCursor,{fingerprint:key,offset:offset+limit,expires:Date.now()+900000});}
      const response:ExecutionAlertPage={contractVersion:1,ruleVersion:1,scope:{tenantId,identityKey,years:[...request.years]},
        snapshot:{id:`synthetic-${source.scenario}`,generatedAt:alertFixtureClock,sources:['SIOP','Transferegov','FNS'].map(name=>({source:name,coverage:partial?'partial':'confirmed',lastAttemptAt:alertFixtureClock,lastSuccessAt:partial?'2026-12-06T12:00:00-03:00':alertFixtureClock,stale:partial,reason:partial?'Última tentativa incompleta no cenário sintético.':null}))},
        evaluatedAt:alertFixtureClock,capabilities:{synthetic:true,navigation:false,types},items:selected.slice(offset,offset+limit),summary:summarizeExecutionAlerts(all,request,alertFixtureClock,!partial),nextCursor};
      return response;
    },
    async markRead(event) {
      if(source.scenario==='denied')throw new Error('permission-denied');
      if(source.scenario==='unavailable')throw new Error('unavailable');
      if(!alertFixtureItems().some(a=>a.eventRef?.kind===event.kind&&a.eventRef.id===event.id))throw new Error('permission-denied');
      reads.add(`${event.kind}:${event.id}`);
      cursors.clear();
    }
  };
  return source;
}
