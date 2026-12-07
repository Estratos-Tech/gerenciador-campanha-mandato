import type {Firestore} from 'firebase-admin/firestore';
import {verifiedAmendmentAuthorScope,amendmentScopeHash} from './amendment-cache';
import {readMaterializedAmendments} from './amendments';
import {combineMandatoBudgetSummaries,type projectMandatoBudgetSummary} from './mandato-budget-summary';
import {validExecutiveYear,validExecutiveQuery,type Query} from './whatsapp-query';
import {applyDeliveryPreference} from './whatsapp-delivery';
import {assertCredentialFirestoreProject} from './integration-credentials';
import {organEntries,renderBudgetOrgans} from './whatsapp-budget-organs';
import {budgetMunicipalitySelection,budgetTerritorySelection,renderBudgetTerritory,territoryEntries} from './whatsapp-budget-territory';

export type ExecutiveData={
  records:never[];query:Query;notice:string;
  executiveSummary?:ReturnType<typeof projectMandatoBudgetSummary>|ReturnType<typeof combineMandatoBudgetSummaries>;
  exercises?:{year:number;summary?:ReturnType<typeof projectMandatoBudgetSummary>;generatedAt:number|null;
    evidence?:{scopeId:string;contentHash:string|null;sources:{source:string;status:string;checkedAt:string|null;successAt:string|null}[]}}[];
  unavailableYears?:number[];
  generatedAt?:number|null;
};

export function executiveBudgetQuestion(question:string,previous:Query|null):Query|null {
  const text=question.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const organs=/por (?:ministerios?|orgaos?)/.test(text);
  const municipal=budgetMunicipalitySelection(question);
  const territory=budgetTerritorySelection(municipal.geographicQuestion);
  if(territory.invalid||organs&&(municipal.requested||territory.requested)||!organs&&/minist|orgao/.test(text))return null;
  const continuation=previous?.module==='emendas'&&previous.view==='executive'&&
    /^(?:e\s+)?(?:(?:de|entre)\s+)?(?:20\d{2}|todos os (?:anos|exercicios))/.test(text.trim());
  if(!continuation&&!territory.requested&&!municipal.requested&&!organs&&!/funil|resumo executivo|panorama orcamentario|taxa de execucao|compar(?:e|ar|ativo|acao)/.test(text))return null;
  if(!/emenda|orcament|dotacao|empenh|taxa de execucao/.test(text)&&previous?.module!=='emendas')return null;
  if(/beneficiar|programa|regiao|rp\s*\d|individu|bancada|comissao|cliente|senha|token|acima|abaixo|somente/.test(text))return null;
  let years=[...new Set((text.match(/\b20\d{2}\b/g)??[]).map(Number))];
  const range=/(?:de|entre)\s+(20\d{2})\s*(?:a|ate|e|-)\s*(20\d{2})/.exec(text);
  if(/\bentre\b/.test(text)&&!range)return null;
  if(range){
    const first=Number(range[1]),last=Number(range[2]);
    if(first>last||!validExecutiveYear(first)||!validExecutiveYear(last))return null;
    years=Array.from({length:last-first+1},(_,index)=>first+index);
  }
  const all=/todos os (?:anos|exercicios)|geral/.test(text);
  const prior=previous?.module==='emendas'?previous:undefined;
  const selection=years.length===1?{year:years[0]}:years.length?{years}:
    all?{}:prior?.years?{years:prior.years}:prior?.year?{year:prior.year}:{};
  if(municipal.requested&&!territory.uf&&!prior?.uf)return null;
  const geographic=organs?{groupBy:'ministry' as const}:municipal.requested?{groupBy:'municipality' as const,uf:territory.uf??prior!.uf!,...(municipal.municipality?{municipality:municipal.municipality}:{})}:territory.requested?{groupBy:'uf' as const,...(territory.uf?{uf:territory.uf}:{})}:
    continuation&&prior?.groupBy?{groupBy:prior.groupBy,...(prior.uf?{uf:prior.uf}:{}),...(prior.municipality?{municipality:prior.municipality}:{})}:{};
  return applyDeliveryPreference({module:'emendas',view:'executive',...selection,...geographic},question);
}

export function executiveBudgetContinuation(question:string,previous:Query|null,nextOffset:number):Query|null {
  if(previous?.view!=='executive'||previous.module!=='emendas'||
    !/^(?:mais|continue|continuar|proximos exercicios|proximas ufs)[.!?\s]*$/i.test(question.trim()))return null;
  return applyDeliveryPreference({...previous,offset:nextOffset>0?nextOffset:10000},question);
}

/** Caller must revalidate the linked contact and module authorization first. */
export async function readAssistantBudgetExecutive(db:Firestore,tenantId:string,query:Query):Promise<ExecutiveData>{
  const empty={records:[] as never[],query};
  if(!validExecutiveQuery(query))
    return {...empty,notice:'Seleção de exercícios ou filtros indisponíveis para o resumo executivo.'};
  assertCredentialFirestoreProject(db);
  const tenant=(await db.doc(`tenants/${tenantId}`).get()).data();
  if(tenant?.status!=='active')throw new Error('Cliente inativo.');
  const monitor=(await db.doc(`amendmentMonitors/${tenantId}`).get()).data();
  const available=Array.isArray(monitor?.activeScopes)?monitor.activeScopes.map(scope=>scope?.year).filter(validExecutiveYear):[];
  const years=[...new Set(query.years??(query.year?[query.year]:available))].sort((a,b)=>a-b);
  const effectiveQuery=query.year!==undefined||query.years!==undefined?query:{...query,years};
  if(!years.length)return {...empty,notice:'Autoria materializada indisponível. Atualize o monitoramento do gabinete.'};
  const exercises:NonNullable<ExecutiveData['exercises']>=[];
  let hasAuthorizedScope=false;
  for(const year of years){
    const scope=verifiedAmendmentAuthorScope(tenant.parliamentarian,monitor,year);
    if(!scope){exercises.push({year,generatedAt:null});continue;}
    hasAuthorizedScope=true;
    try{
      const result=await readMaterializedAmendments(tenantId,{
        name:scope.ownerName,year,authorCode:scope.authorCode,enabled:false,
      },1,false);
      exercises.push({year,summary:result.executiveSummary,generatedAt:result.generatedAt,evidence:{
        scopeId:amendmentScopeHash(year,scope.authorCode,result.schemaVersion===1?1:2),contentHash:result.contentHash,
        sources:result.sources.map(source=>({source:source.source,status:String(source.status),checkedAt:source.checkedAt??null,successAt:source.successAt??null})),
      }});
    }catch{
      exercises.push({year,generatedAt:null});
    }
  }
  const summaries=exercises.flatMap(exercise=>exercise.summary&&exercise.generatedAt?[exercise.summary]:[]);
  const unavailableYears=exercises.filter(exercise=>!exercise.summary||!exercise.generatedAt).map(exercise=>exercise.year);
  if(!summaries.length)return {...empty,exercises,unavailableYears,
    notice:hasAuthorizedScope?'Retrato materializado indisponível para os exercícios solicitados. Atualize o monitoramento do gabinete.':
      'Autoria materializada indisponível para os exercícios solicitados. Atualize o monitoramento do gabinete.'};
  const executiveSummary=years.length===1?summaries[0]:combineMandatoBudgetSummaries(summaries,years);
  return {...empty,query:effectiveQuery,executiveSummary,exercises,unavailableYears,generatedAt:years.length===1?exercises[0].generatedAt:undefined,
    notice:'Fonte do cálculo: projeção financeira dos retratos oficiais salvos para este gabinete e exercícios.'};
}

function exerciseLines(data:ExecutiveData){
  return (data.exercises??[]).map(exercise=>{
    const paid=exercise.summary?.metrics.find(metric=>metric.key==='paid');
    const value=paid?.amount!==null&&paid?.amount!==undefined?
      paid.amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'indisponível';
    const comparison=data.executiveSummary?.year===null?data.executiveSummary.yearComparisons.find(item=>item.year===exercise.year):undefined;
    const change=comparison?.metrics.find(metric=>metric.key==='paid');
    const difference=change?.amountChange!=null?change.amountChange.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'indisponível';
    const percentage=change?.changePercent!=null?change.changePercent.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%':'percentual indisponível';
    const reasons:Record<string,string>={MISSING_EXERCISE:'exercício sem retrato confirmado',CONFLICT:'indicador em conflito',
      INCOMPLETE_COVERAGE:'cobertura incompleta',PRECISION_LIMIT:'limite de precisão',NO_POSITIVE_BASE:'base anterior sem valor positivo'};
    const reason=change&&change.reason!=='CALCULATED'?`; ${reasons[change.reason]}`:'';
    const variation=comparison?`; variação nominal do pago vs ${comparison.previousYear}: ${difference} (${percentage}${reason})`:'';
    return `${exercise.year}: pago ${value}; ${exercise.summary?.scopeComplete?'cobertura completa':'cobertura incompleta'}; posição ${exercise.generatedAt?new Date(exercise.generatedAt).toISOString():'indisponível'}${variation}.`;
  });
}

export function renderBudgetExecutive(data:ExecutiveData):string{
  if(data.query.groupBy==='ministry')return renderBudgetOrgans(data);
  if(data.query.groupBy)return renderBudgetTerritory(data);
  const summary=data.executiveSummary;
  if(!summary)return data.notice;
  const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const labels:Record<string,string>={budget:'Dotação',indications:'Indicações',committed:'Empenhado',settled:'Liquidado',paid:'Pago total'};
  const period=summary.year===null?summary.years.join(', '):String(summary.year);
  const lines=[`Resumo executivo de emendas — ${period}`,`Recorte: ${summary.amendments} emenda(s).`];
  for(const stage of summary.funnel.stages){
    const value=stage.amount!==null?money(stage.amount):stage.knownAmount!==null?
      `${money(stage.knownAmount)} de parcelas confirmadas; total indisponível`:'indisponível';
    lines.push(`${labels[stage.key]}: ${value}.`);
  }
  for(const comparison of summary.funnel.comparisons){
    const label=`${labels[comparison.key]} / ${labels[comparison.base]}`;
    const value=comparison.ratePercent===null?'indisponível':
      comparison.ratePercent.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
    lines.push(`${label}: ${value}.`);
    if(comparison.numerator!==null&&comparison.denominator!==null)
      lines.push(`Base comparável (${comparison.amendments.length}/${comparison.total} emendas): ${money(comparison.numerator)} / ${money(comparison.denominator)}.`);
    if(comparison.ratePercent===null)lines.push(`Motivo: ${comparison.reason==='NO_POSITIVE_BASE'?'base confirmada sem valor positivo':
      comparison.reason==='INCOMPLETE_COVERAGE'?'cobertura incompleta':'faltam emendas com ambos os indicadores confirmados'}.`);
  }
  if(!summary.scopeComplete)lines.push('Cobertura parcial do retrato.');
  if(data.generatedAt)lines.push(`Retrato gerado em ${new Date(data.generatedAt).toISOString()}.`);
  if(data.exercises&&data.exercises.length>1){
    lines.push(...exerciseLines(data));
  }
  if(summary.year===null)lines.push('Variações nominais entre totais dos exercícios selecionados; valores sem correção monetária.');
  if(data.unavailableYears?.length)lines.push(`Exercícios sem retrato confirmado: ${data.unavailableYears.join(', ')}.`);
  lines.push(data.notice,'Pagamento publicado não confirma crédito bancário.');
  return lines.join('\n');
}

export function renderBudgetExecutivePage(data:ExecutiveData){
  const territorial=!!data.query.groupBy;
  const years=data.query.groupBy==='ministry'?organEntries(data):territorial?territoryEntries(data):exerciseLines(data);
  const unit=data.query.groupBy==='ministry'?'itens por órgão':territorial?'itens territoriais':'exercícios';
  const start=data.query.offset??0;
  if(!data.executiveSummary)return {body:renderBudgetExecutive(data),nextOffset:0};
  if(start>=Math.max(years.length,1))return {body:`Todos os ${unit} deste recorte já foram exibidos.`,nextOffset:0};
  if(years.length<=1)return {body:renderBudgetExecutive(data),nextOffset:0};
  let body=data.query.groupBy==='ministry'?renderBudgetOrgans(data,false):territorial?renderBudgetTerritory(data,false):renderBudgetExecutive({...data,exercises:undefined});
  body+=territorial?'\n\nDetalhamento territorial e posições anuais\n':'\n\nDetalhamento por exercício\n';
  let next=start;
  while(next<years.length&&next-start<5){
    if(body.length+years[next].length+100>3900)break;
    body+=years[next]+'\n';
    next++;
  }
  if(next===start)throw new Error('Resumo executivo excede o limite de resposta.');
  const hasMore=next<years.length;
  body+=hasMore?`Responda “mais” para continuar os ${unit} deste recorte.`:`Todos os ${unit} deste recorte foram exibidos.`;
  return {body,nextOffset:hasMore?next:0};
}
