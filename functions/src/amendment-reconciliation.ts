import {AmendmentRow, normalize} from './amendments-core';
import {canonicalizeFinancialFacts} from './amendment-financial-facts';

export type ReconciliationField='rp'|'year'|'amendment'|'budgetUnit'|'paid';
export type ReconciliationConflict={
  id:string;
  amendment:string;
  field:ReconciliationField;
  label:string;
  values:{source:string;value:string}[];
  resolvedValue:string;
  authoritativeSource:string;
  reason:string;
};

type Evidence=AmendmentRow&{paid?:number|null;remainsPaid?:number|null};

const fieldLabels:Record<ReconciliationField,string>={
  rp:'Resultado primário (RP)',year:'Exercício',amendment:'Número da emenda',
  budgetUnit:'Unidade orçamentária',paid:'Valor pago total',
};
const priorities:Record<ReconciliationField,string[]>={
  rp:['siop','transparencia','transferegov','coletivas'],
  year:['siop','transparencia','transferegov','coletivas'],
  amendment:['siop','transparencia','transferegov','coletivas'],
  budgetUnit:['siop','transparencia','transferegov','coletivas'],
  paid:['transparencia','transferegov','siop','coletivas'],
};
const reasons:Record<ReconciliationField,string>={
  rp:'O SIOP é a referência para a classificação orçamentária e o resultado primário.',
  year:'O exercício é conferido pelo código oficial da emenda; o SIOP tem prioridade para a classificação orçamentária.',
  amendment:'Somente o código oficial completo é usado para cruzar as fontes.',
  budgetUnit:'O SIOP é a referência para a classificação e a unidade orçamentária.',
  paid:'O Portal da Transparência é a referência para a execução e os valores pagos publicados.',
};

function sourceKey(source:string){
  const value=normalize(source);
  return value.includes('siop')?'siop':value.includes('transparencia')?'transparencia':value.includes('transferegov')?'transferegov':'coletivas';
}
function normalizeValue(field:ReconciliationField,value:string){
  if(field==='paid')return Number(value).toFixed(2);
  if(field==='rp')return value.toUpperCase().replace(/\s/g,'');
  if(field==='year'||field==='amendment')return value.replace(/\D/g,'');
  return normalize(value);
}
function sourceRank(field:ReconciliationField,source:string){
  const rank=priorities[field].indexOf(sourceKey(source));return rank===-1?999:rank;
}
function rpFromEvidence(row:Evidence){
  if(row.rp)return row.rp.toUpperCase().replace(/\s/g,'');
  const value=normalize(row.status);
  return value.includes('individual')?'RP6':value.includes('bancada')?'RP7':value.includes('comissao')?'RP8':value.includes('relator')?'RP9':'';
}

export function reconcileAmendment(records:Evidence[],year:number,amendment:string,clientAuthorCode=''){
  const observations:Record<ReconciliationField,{source:string;value:string}[]>={rp:[],year:[],amendment:[],budgetUnit:[],paid:[]};
  for(const row of records){
    const rp=rpFromEvidence(row);if(rp)observations.rp.push({source:row.source,value:rp});
    observations.year.push({source:row.source,value:String(row.year||year)});
    observations.amendment.push({source:row.source,value:row.amendment});
    if(row.budgetUnit)observations.budgetUnit.push({source:row.source,value:row.budgetUnit});
    if(typeof row.paid==='number'&&row.remainsPaid!==null)observations.paid.push({source:row.source,value:String(row.paid+(row.remainsPaid??0))});
  }
  const conflicts:ReconciliationConflict[]=[];
  const resolved:Partial<Record<ReconciliationField,string>>={};
  for(const field of Object.keys(observations) as ReconciliationField[]){
    const unique=[...new Map(observations[field].filter(x=>x.value!=='').map(x=>[`${x.source}:${normalizeValue(field,x.value)}`,x])).values()];
    const values=[...new Map(unique.map(x=>[normalizeValue(field,x.value),x])).values()];
    if(values.length){
      const ordered=[...values].sort((a,b)=>sourceRank(field,a.source)-sourceRank(field,b.source)),chosen=ordered[0];
      const topRank=sourceRank(field,chosen.source),topValues=ordered.filter(x=>sourceRank(field,x.source)===topRank);
      const ambiguous=topValues.length>1;
      if(!ambiguous)resolved[field]=chosen.value;
      const sources=new Set(unique.map(x=>sourceKey(x.source)));
      if(values.length>1&&sources.size>1)conflicts.push({id:`${amendment}:${field}`,amendment,field,label:fieldLabels[field],values:unique,resolvedValue:ambiguous?'Revisão necessária':chosen.value,authoritativeSource:ambiguous?'A fonte prioritária publicou mais de um valor':chosen.source,reason:ambiguous?'Não é seguro escolher automaticamente entre valores divergentes publicados pela fonte prioritária.':reasons[field]});
    }
  }
  const beneficiaries=[...new Set(records.map(r=>r.beneficiary.trim()).filter(Boolean))];
  const budgetUnits=[...new Set(records.map(r=>r.budgetUnit?.trim()||'').filter(Boolean))];
  const financialFacts=canonicalizeFinancialFacts(records);
  const commitments=financialFacts.filter(f=>f.phase==='COMMITMENT').map(f=>f.documentCode);
  const liquidations=financialFacts.filter(f=>f.phase==='LIQUIDATION').map(f=>f.documentCode);
  const payments=financialFacts.filter(f=>f.phase==='PAYMENT').map(f=>f.documentCode);
  const rp=resolved.rp||null,paid=resolved.paid===undefined?null:Number(resolved.paid);
  const isIndividual=rp==='RP6'||records.some(r=>normalize(r.status).includes('individual'));
  const belongsToClient=!!clientAuthorCode&&new RegExp(`^${year}${clientAuthorCode}\\d{4}$`).test(amendment);
  return {
    conflicts,
    essential:{rp,year,amendment,budgetUnits,beneficiaries,commitments,liquidations,payments,totalPaid:paid,
      clientAttributedPaid:isIndividual&&belongsToClient?paid:null,
      clientAttributionStatus:isIndividual&&belongsToClient?'Autoria individual confirmada pelo código oficial':'Pagamento não individualizado para o parlamentar nas fontes consultadas'},
  };
}
