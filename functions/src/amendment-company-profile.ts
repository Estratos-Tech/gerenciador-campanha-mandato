import * as cheerio from 'cheerio';
import {Timestamp} from 'firebase-admin/firestore';
import type {Unified} from './amendments-unified';
import {projectAmendmentFinancials} from './amendment-financial-projection';

export type CompanyProfile = {
  cnpj:string; legalName:string; tradeName:string|null; openedAt:string|null;
  size:string|null; legalNature:string|null; branchType:string|null; mei:string|null; simples:string|null; registrationStatus:string|null;
  registrationStatusAt:string|null; responsibleEntity:string|null; address:string|null;
  district:string|null; postalCode:string|null; municipality:string|null; state:string|null;
  primaryActivity:string|null; secondaryActivities:string[]; capitalSocial:string|null;
  shareholders:{name:string;qualification:string|null}[];
  sourceName:string; sourceUrl:string; checkedAt:string; stale:boolean;
};

export function normalizeCnpj(value:unknown){return String(value||'').replace(/\D/g,'');}

export const beneficiaryFinancialVersion=2;
type Stage='indicated'|'proposed'|'committed'|'transferred'|'received';
type FinancialItem={source:string;recordId:string;amendment:string;value:number;collectedAt:string|null;identity:string};
export type BeneficiaryModalFinancialSummary={version:number;cnpj:string;year:number;partial:boolean;metrics:Record<Stage,{amount:number|null;coverage:'confirmed'|'partial'|'unavailable';meaning:string;records:FinancialItem[];note:string}>};
const meanings:Record<Stage,string>={indicated:'Indicações publicadas para este CNPJ',proposed:'Parcelas de propostas atribuídas à emenda e a este CNPJ',committed:'Empenhos publicados com vínculo direto a este CNPJ',transferred:'Repasses publicados com vínculo direto a este CNPJ',received:'Recebimento pelo CNPJ comprovado por evidência de crédito'};
export function projectBeneficiaryFinancial(rows:Unified[],cnpj:string,year:number,authorCode:string,partial:boolean):BeneficiaryModalFinancialSummary{
  const selected=matchingBeneficiaryAmendments(rows,cnpj,year,authorCode);
  const metrics={} as BeneficiaryModalFinancialSummary['metrics'];
  for(const stage of Object.keys(meanings) as Stage[]){
    if(stage==='indicated'||stage==='proposed'){
      const key=stage==='indicated'?'indications':'proposals';
      const projected=selected.map(item=>{
        const own=rows.find(row=>row.amendment===item.amendment)?.rows.filter(record=>normalizeCnpj(record.beneficiaryDocument||record.beneficiary)===cnpj)||[];
        return {amendment:item.amendment,metric:projectAmendmentFinancials(item.amendment,own).metrics[key]};
      });
      const available=projected.filter(item=>item.metric.amount!==null);
      const records=available.flatMap(({amendment,metric})=>metric.included.flatMap(item=>item.value===null?[]:[{
        source:item.source,recordId:item.sourceRecordId,amendment,value:item.value,
        collectedAt:item.snapshotAt,identity:item.deduplicationKey,
      }]));
      const amount=available.length?available.reduce((sum,item)=>sum+item.metric.amount!,0):null;
      const coverage=amount===null?'unavailable':partial||projected.some(item=>item.metric.coverage!=='confirmed')?'partial':'confirmed';
      metrics[stage]={amount,coverage,meaning:meanings[stage],records,
        note:projected.some(item=>item.metric.coverage==='conflict')?'Há classificações conflitantes; parcelas sem conciliação não entram no total.':
          partial?'Cobertura parcial do retrato; o total pode estar incompleto.':amount===null?'Nenhum valor confirmado para esta etapa.':'Somente registros vigentes da etapa indicada, sem somar etapas entre si.'};
      continue;
    }
    const seen=new Map<string,FinancialItem>();let conflict=false;
    for(const amendment of selected){
      for(const record of amendment.records){
        const value=stage==='committed'?record.committed:
          stage==='transferred'&&record.amountLabel==='Valor do repasse'?record.amount:null;
        if(typeof value!=='number'||!Number.isFinite(value)||value<0)continue;
        // An issued bank order is evidence of a transfer, never proof of account credit.
        if(stage==='received')continue;
        if(stage==='committed'&&record.source!=='siop')continue;
        const identity=stage==='transferred'?[record.source,amendment.amendment,cnpj,record.instrumentId||record.id].join(':')
          :[record.source,amendment.amendment,cnpj,record.id].join(':');
        const prior=seen.get(identity);if(prior){if(prior.value!==value)conflict=true;continue;}
        seen.set(identity,{source:record.source,recordId:record.id,amendment:amendment.amendment,value,collectedAt:record.collectedAt,identity});
      }
    }
    const records=[...seen.values()];
    metrics[stage]={amount:records.length&&!conflict?records.reduce((sum,item)=>sum+item.value,0):null,
      coverage:records.length&&!conflict?(partial?'partial':'confirmed'):'unavailable',meaning:meanings[stage],records,
      note:conflict?'Registros com a mesma identidade divergem; total indisponível.':stage==='received'?'Não há comprovante de crédito atribuído ao CNPJ; pagamento agregado à emenda não foi atribuído.':partial?'Cobertura parcial do retrato; o total pode estar incompleto.':records.length?'Somente registros da etapa indicada, sem somar etapas entre si.':'Nenhum valor confirmado para esta etapa.'};
  }
  return {version:beneficiaryFinancialVersion,cnpj,year,partial,metrics};
}
const beneficiarySummaries=new Map<string,{expiresAt:number;value:BeneficiaryModalFinancialSummary}>();
const scopeRows=new Map<string,{expiresAt:number;value:Promise<Unified[]>}>();
/** One scoped read can serve several CNPJs while the materialized generation is unchanged. */
export function cachedBeneficiaryScopeRows(tenant:string,year:number,authorCode:string,scopePath:string,generation:string,load:()=>Promise<Unified[]>){
  const key=JSON.stringify([tenant,year,authorCode,scopePath,generation]);
  const cached=scopeRows.get(key);
  if(cached&&cached.expiresAt>Date.now())return cached.value;
  if(cached)scopeRows.delete(key);
  const value=load();
  if(scopeRows.size>=8)scopeRows.clear();
  scopeRows.set(key,{expiresAt:Date.now()+5*60*1000,value});
  void value.catch(()=>{if(scopeRows.get(key)?.value===value)scopeRows.delete(key);});
  return value;
}
/** Ephemeral materialization; a new scope generation produces a distinct key. */
export function cachedBeneficiaryFinancial(tenant:string,scopeGeneration:string|null,rows:Unified[],cnpj:string,year:number,authorCode:string,partial:boolean){
  const key=JSON.stringify([beneficiaryFinancialVersion,tenant,year,authorCode,cnpj,scopeGeneration,partial]);
  const cached=beneficiarySummaries.get(key);
  if(cached&&cached.expiresAt>Date.now())return cached.value;
  const value=projectBeneficiaryFinancial(rows,cnpj,year,authorCode,partial);
  if(beneficiarySummaries.size>=300)beneficiarySummaries.clear();
  beneficiarySummaries.set(key,{expiresAt:Date.now()+5*60*1000,value});
  return value;
}

export function matchingBeneficiaryAmendments(rows:Unified[],cnpj:string,year:number,authorCode:string){
  const pattern=new RegExp(`^${year}${authorCode}\\d{4}$`);
  return rows.flatMap(row=>{
    if(!pattern.test(row.amendment))return [];
    const records=row.rows.filter(record=>normalizeCnpj(record.beneficiaryDocument||record.beneficiary)===cnpj);
    return records.length?[{amendment:row.amendment,year,records:records.map(record=>({
      id:record.id,source:record.source,role:record.beneficiaryRole||null,
      name:normalizeCnpj(record.beneficiary)===cnpj?'':record.beneficiary,
      proposalNumber:record.proposalNumber||null,status:record.status||null,object:record.object||null,
      municipality:record.municipality||null,date:record.date||null,
      amount:(record.objectStage==='indication'||(record.source==='siop'&&record.beneficiaryAmount!=null))?record.beneficiaryAmount??record.amount:
        record.objectStage==='proposal'?record.amendmentAttributedAmount??null:
        record.operationKind==='fund_transfer'?record.amount:null,
      amountLabel:record.objectStage==='indication'||(record.source==='siop'&&record.beneficiaryAmount!=null)?'Valor indicado':record.objectStage==='proposal'?'Parcela atribuída à emenda':record.operationKind==='fund_transfer'?'Valor do repasse':null,
      committed:record.source==='siop'&&typeof record.committed==='number'?record.committed:null,
      budgetProgrammingCode:record.budgetProgrammingCode||null,budgetClassificationCode:record.budgetClassificationCode||null,
      expenseGroup:record.expenseGroup||null,proposalId:record.proposalId||null,instrumentId:record.instrumentId||null,
      collectedAt:record.sourcePublishedAt||record.firstObservedAt||record.date||null,
    }))}]:[];
  });
}

type BeneficiaryMetric={amount:number|null;coverage:'confirmed'|'partial'|'unavailable';note:string};
export type BeneficiaryFinancialSummary={
  indicated:BeneficiaryMetric;proposals:BeneficiaryMetric;committed:BeneficiaryMetric;
  transfers:BeneficiaryMetric;paid:BeneficiaryMetric;received:BeneficiaryMetric;
};

function beneficiaryRows(rows:Unified[],cnpj:string,year:number,authorCode:string){
  const pattern=new RegExp(`^${year}${authorCode}\\d{4}$`);
  return rows.flatMap(row=>pattern.test(row.amendment)
    ?row.rows.filter(record=>normalizeCnpj(record.beneficiaryDocument||record.beneficiary)===cnpj)
    :[]);
}
function sumUnique<T>(rows:T[],value:(row:T)=>number|null|undefined,key:(row:T)=>string){
  const unique=new Map<string,number>();
  for(const row of rows){const amount=value(row);if(typeof amount==='number'&&Number.isFinite(amount)&&!unique.has(key(row)))unique.set(key(row),amount);}
  return unique.size?[...unique.values()].reduce((sum,amount)=>sum+amount,0):null;
}
function beneficiaryMetric(amount:number|null,partial:boolean,note:string):BeneficiaryMetric{
  return {amount,coverage:amount===null?'unavailable':partial?'partial':'confirmed',note};
}
export function beneficiaryFinancialSummary(rows:Unified[],cnpj:string,year:number,authorCode:string,scopePartial:boolean):BeneficiaryFinancialSummary{
  const matched=beneficiaryRows(rows,cnpj,year,authorCode);
  const amendments=[...new Set(matched.map(row=>row.amendment))];
  const projected=amendments.map(amendment=>projectAmendmentFinancials(amendment,matched.filter(row=>row.amendment===amendment)));
  const projectedTotal=(key:'indications'|'proposals')=>{
    const values=projected.map(item=>item.metrics[key]).filter(metric=>metric.amount!==null);
    return {amount:values.length?values.reduce((sum,metric)=>sum+metric.amount!,0):null,partial:scopePartial||values.some(metric=>metric.coverage!=='confirmed')};
  };
  const indicated=projectedTotal('indications'),proposals=projectedTotal('proposals');
  const siopCommitted=matched.filter(row=>row.source==='siop'&&typeof row.committed==='number');
  const fallbackCommitted=matched.filter(row=>row.source==='fnas'&&row.operationKind==='fund_programming'&&typeof row.committed==='number');
  const committedRows=siopCommitted.length?siopCommitted:fallbackCommitted;
  const committed=sumUnique(committedRows,row=>row.committed,row=>`${row.amendment}:${row.source}:${row.id}`);
  const transferRows=matched.filter(row=>row.operationKind==='fund_transfer'&&typeof row.amount==='number');
  const transfers=sumUnique(transferRows,row=>row.amount,row=>`${row.amendment}:${row.source}:${row.instrumentId||row.id}`);
  const paidRows=matched.filter(row=>typeof row.paid==='number');
  const paid=sumUnique(paidRows,row=>row.paid,row=>`${row.amendment}:${row.source}:${row.id}`);
  return {
    indicated:beneficiaryMetric(indicated.amount,indicated.partial,'Indicações vigentes publicadas para este CNPJ; fontes alternativas não são somadas ao SIOP.'),
    proposals:beneficiaryMetric(proposals.amount,proposals.partial,'Propostas vigentes com parcela atribuída à emenda e ao beneficiário; valores globais ficam fora.'),
    committed:beneficiaryMetric(committed,scopePartial||!siopCommitted.length,'Empenho publicado especificamente para este CNPJ; não usa o total consolidado da emenda.'),
    transfers:beneficiaryMetric(transfers,true,'Ordens bancárias ou repasses fundo a fundo publicados para este CNPJ, deduplicados por instrumento.'),
    paid:beneficiaryMetric(paid,scopePartial,'Pagamento publicado e atribuído ao CNPJ. Totais agregados de proposta ou da emenda não entram.'),
    received:beneficiaryMetric(null,true,'As fontes consultadas não comprovam crédito efetivo na conta do beneficiário.'),
  };
}

export function parseCnpjBizHtml(html:string,cnpj:string,checkedAt=new Date().toISOString()):CompanyProfile{
  if(!/^\d{14}$/.test(cnpj))throw new Error('CNPJ inválido.');
  const $=cheerio.load(html);
  const entities=$('script[type="application/ld+json"]').toArray().flatMap(node=>{
    try{const parsed=JSON.parse($(node).html()||'null');return Array.isArray(parsed)?parsed:[parsed];}catch{return [];}
  });
  const entity=entities.find(value=>value&&normalizeCnpj(value.taxID)===cnpj && value['@type']==='LocalBusiness');
  if(!entity)throw new Error('CNPJ não confirmado no conteúdo da fonte.');
  const field=(label:string)=>{
    const paragraph=$('p').filter((_,node)=>$(node).text().trim().startsWith(label+':')).first();
    const value=paragraph.find('b').first().text().trim().replace(/\s+/g,' ');
    return value||null;
  };
  const address=entity.address||{};
  const principal=$('h2').filter((_,node)=>$(node).text().trim()==='Atividades - CNAES').first().next('.row').text().trim().replace(/^Principal:\s*/,'').replace(/⇩.*$/,'').trim();
  return {
    cnpj,legalName:field('Razão Social')||String(entity.legalName||'').trim(),
    tradeName:field('Nome Fantasia'),openedAt:field('Data da Abertura')||String(entity.foundingDate||'').trim()||null,
    size:field('Porte'),legalNature:field('Natureza Jurídica'),branchType:field('Tipo'),
    mei:field('Opção pelo MEI'),simples:field('Opção pelo Simples'),
    registrationStatus:field('Situação'),registrationStatusAt:field('Data Situação Cadastral'),
    responsibleEntity:field('Ente Federativo Responsável'),address:field('Logradouro')||address.streetAddress||null,
    district:field('Bairro'),postalCode:field('CEP')||address.postalCode||null,
    municipality:field('Município')||address.addressLocality||null,state:field('Estado')||address.addressRegion||null,
    primaryActivity:principal||null,secondaryActivities:[],capitalSocial:field('Capital Social'),shareholders:[],
    sourceName:'CNPJ.biz',sourceUrl:`https://cnpj.biz/${cnpj}`,checkedAt,stale:false,
  };
}

export function parseMinhaReceita(value:unknown,cnpj:string,checkedAt=new Date().toISOString()):CompanyProfile{
  const data=value&&typeof value==='object'?value as Record<string,unknown>:{};
  if(normalizeCnpj(data.cnpj)!==cnpj)throw new Error('CNPJ não confirmado na fonte de contingência.');
  const str=(key:string)=>typeof data[key]==='string'&&data[key].trim()?data[key].trim():null;
  const option=(key:string)=>typeof data[key]==='boolean'?(data[key]?'Sim':'Não'):null;
  const activity=(code:unknown,description:unknown)=>[code,description].filter(part=>typeof part==='string'||typeof part==='number').map(String).filter(Boolean).join(' - ')||null;
  const secondary=Array.isArray(data.cnaes_secundarios)?data.cnaes_secundarios.flatMap(item=>{
    if(!item||typeof item!=='object')return [];
    const row=item as Record<string,unknown>;
    const title=activity(row.codigo,row.descricao);return title?[title]:[];
  }).slice(0,50):[];
  const shareholders=Array.isArray(data.qsa)?data.qsa.flatMap(item=>{
    if(!item||typeof item!=='object')return [];
    const row=item as Record<string,unknown>;
    const name=typeof row.nome_socio==='string'?row.nome_socio.trim():'';
    const qualification=typeof row.qualificacao_socio==='string'?row.qualificacao_socio.trim():null;
    return name?[{name,qualification}]:[];
  }).slice(0,50):[];
  const address=[str('descricao_tipo_de_logradouro'),str('logradouro'),str('numero'),str('complemento')].filter(Boolean).join(' ');
  return {cnpj,legalName:str('razao_social')||'',tradeName:str('nome_fantasia'),openedAt:str('data_inicio_atividade'),
    size:str('porte'),legalNature:str('natureza_juridica'),branchType:str('descricao_identificador_matriz_filial'),
    mei:option('opcao_pelo_mei'),simples:option('opcao_pelo_simples'),registrationStatus:str('descricao_situacao_cadastral'),
    registrationStatusAt:str('data_situacao_cadastral'),responsibleEntity:str('ente_federativo_responsavel'),
    address:address||null,district:str('bairro'),postalCode:str('cep'),municipality:str('municipio'),state:str('uf'),
    primaryActivity:activity(data.cnae_fiscal,data.cnae_fiscal_descricao),secondaryActivities:secondary,
    capitalSocial:str('capital_social'),shareholders,sourceName:'Minha Receita',sourceUrl:`https://minhareceita.org/${cnpj}`,
    checkedAt,stale:false};
}

const freshMs=7*24*60*60*1000,staleMs=30*24*60*60*1000,negativeMs=60*60*1000;
const adapterVersion=2;
type CompanyResult={profile:CompanyProfile|null;status:string;message:string};
const pending=new Map<string,Promise<CompanyResult>>();

export async function companyProfileForTenant(parent:FirebaseFirestore.DocumentReference,cnpj:string){
  const ref=parent.collection('companyProfiles').doc(cnpj);
  const now=Date.now(),stored=(await ref.get()).data();
  const attemptAge=now-(stored?.checkedAt?.toMillis?.()||0);
  const profileAge=now-Date.parse(stored?.profile?.checkedAt||'');
  if(stored?.status==='ok'&&stored.profile&&profileAge<freshMs)return {profile:stored.profile as CompanyProfile,status:'cached',message:''};
  if(stored?.status==='unavailable'&&stored.adapterVersion===adapterVersion&&attemptAge<negativeMs)return {profile:stored.profile&&profileAge<staleMs?{...stored.profile,stale:true} as CompanyProfile:null,status:'unavailable',message:String(stored.message||'Fonte empresarial indisponível.')};
  const key=ref.path,existing=pending.get(key);if(existing)return existing;
  const work=(async()=>{
    try{
      const response=await fetch(`https://cnpj.biz/${cnpj}`,{headers:{'user-agent':'Mozilla/5.0 (compatible; MandatoPrime/1.0; public CNPJ lookup)','accept':'text/html'},redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const size=Number(response.headers.get('content-length')||0);
      if(size>500_000)throw new Error('Resposta acima do limite.');
      const html=await response.text();if(html.length>500_000)throw new Error('Resposta acima do limite.');
      const profile=parseCnpjBizHtml(html,cnpj);
      await ref.set({profile,status:'ok',message:'',adapterVersion,checkedAt:Timestamp.now()});
      return {profile,status:'ok',message:''};
    }catch(error){
      try{
        const response=await fetch(`https://minhareceita.org/${cnpj}`,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!response.ok||Number(response.headers.get('content-length')||0)>250_000)throw new Error('Contingência indisponível.');
        const raw=await response.text();if(raw.length>250_000)throw new Error('Resposta acima do limite.');
        const profile=parseMinhaReceita(JSON.parse(raw),cnpj);
        await ref.set({profile,status:'ok',message:'Cadastro obtido de Minha Receita; CNPJ.biz indisponível nesta tentativa.',adapterVersion,checkedAt:Timestamp.now()});
        return {profile,status:'ok',message:'Cadastro obtido de Minha Receita; CNPJ.biz indisponível nesta tentativa.'};
      }catch{/* A source failure does not erase a previous valid profile. */}
      const message=error instanceof Error&&/^HTTP (403|429)$/.test(error.message)
        ? error.message==='HTTP 403'?'A fonte recusou a consulta automatizada (HTTP 403).':'A fonte limitou as consultas (HTTP 429).'
        :'Fonte empresarial indisponível nesta tentativa.';
      const profile=stored?.profile&&profileAge<staleMs?{...stored.profile,stale:true} as CompanyProfile:null;
      await ref.set({profile,status:'unavailable',message,adapterVersion,checkedAt:Timestamp.now()});
      return {profile,status:'unavailable',message};
    }
  })();pending.set(key,work);try{return await work;}finally{pending.delete(key);}
}
