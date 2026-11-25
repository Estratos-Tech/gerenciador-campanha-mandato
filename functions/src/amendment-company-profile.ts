import * as cheerio from 'cheerio';
import {Timestamp} from 'firebase-admin/firestore';
import type {Unified} from './amendments-unified';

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
    }))}]:[];
  });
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
