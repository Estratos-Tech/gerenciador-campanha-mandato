import {createHash,randomUUID} from 'node:crypto';
import {Timestamp,type Firestore} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {legislativeContext} from './mandato-legislative-context';
import {MandatoPolicyError} from './mandato-policy';
import {officialJson} from './legislative-research';
import {captureSourcePayloads} from './amendments-core';
import {writeLegislativeEvidence} from './mandato-legislative-evidence';

type Data=Record<string,any>;
type Owner={source:'camara'|'senado';id:string};
export type ProductionRequest=typeof officialJson;
type Filters={year:number;page:number;relation:'author'|'rapporteur';scope?:'self'|'party'|'state';commission?:string;phase?:string};
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const invalid=():never=>{throw new MandatoPolicyError('INVALID_REQUEST');};
const numeric=(value:unknown)=>/^\d{1,18}$/.test(String(value??''));
const excerpt=(value:unknown,length:number)=>typeof value==='string'?value.slice(0,length):'';
function owner(data:Data|undefined):Owner{
  if(!data||!['camara','senado'].includes(data.source)||typeof data.id!=='string'||!numeric(data.id))
    throw new HttpsError('failed-precondition','Identidade parlamentar oficial indisponível no gabinete.');
  return {source:data.source,id:data.id};
}

/** URLs and parliamentary identity are exclusively server-derived. */
export async function collectLegislativeProduction(identity:Owner,q:Filters,request:ProductionRequest=officialJson):Promise<{rows:Data[];hasMore:boolean;truncated:boolean;supported:boolean;scope:string;nextPage?:number}>{
  if(q.scope && q.scope!=='self')return collectCaucusProduction(identity,q,request);
  const source=identity.source;
  if(source==='camara'&&q.relation==='rapporteur')return {rows:[],hasMore:false,truncated:false,supported:false,scope:'PROVIDER_PAGE'};
  if(source==='camara'){
    const base='https://dadosabertos.camara.leg.br/api/v2/proposicoes';
    const data=await request(`${base}?${new URLSearchParams({idDeputadoAutor:identity.id,ano:String(q.year),pagina:String(q.page),itens:'20',ordem:'DESC',ordenarPor:'id'})}`);
    if(!Array.isArray(data?.dados)||!Array.isArray(data.links)||data.dados.length>20)throw Error('Formato inesperado da Câmara.');
    const seen=new Set<string>();
    for(const row of data.dados){if(!numeric(row.id)||Number(row.ano)!==q.year||seen.has(String(row.id)))throw Error('Identificação ou exercício incompatível na Câmara.');seen.add(String(row.id));}
    const rows:Data[]=[];
    for(let start=0;start<data.dados.length;start+=4){
      const part=await Promise.all(data.dados.slice(start,start+4).map(async(row:Data)=>{
        let detail:Data|null=null;
        try{const response=await request(`${base}/${row.id}`);if(String(response?.dados?.id)!==String(row.id)||Number(response.dados.ano)!==q.year)throw Error('Detalhe divergente.');detail=response.dados;}
        catch{/* Keep the membership record and explicitly mark the missing detail. */}
        const status=detail?.statusProposicao;
        const commission=/^https:\/\/dadosabertos\.camara\.leg\.br\/api\/v2\/orgaos\/(\d+)$/.exec(status?.uriOrgao??'')?.[1]??null;
        return {id:`camara-${row.id}`,kind:'OFFICIAL_PROPOSITION',relation:q.relation,year:q.year,
          title:`${excerpt(row.siglaTipo,20)} ${row.numero}/${row.ano}`,summary:excerpt(detail?.ementa??row.ementa,1200),
          url:`https://www.camara.leg.br/propostas-legislativas/${row.id}`,commission,
          commissionLabel:typeof status?.siglaOrgao==='string'?status.siglaOrgao:null,
          phase:numeric(status?.codSituacao)?String(status.codSituacao):null,phaseLabel:typeof status?.descricaoSituacao==='string'?status.descricaoSituacao:null,
          sourceUpdatedAt:typeof status?.dataHora==='string'?status.dataHora:null,detailAvailable:detail!==null};
      }));rows.push(...part);
    }
    return {rows,hasMore:data.links.some((link:Data)=>link.rel==='next'),truncated:false,supported:true,scope:'PROVIDER_PAGE'};
  }
  const params=new URLSearchParams({ano:String(q.year)});
  const base='https://legis.senado.leg.br/dadosabertos';
  params.set(q.relation==='author'?'codigoParlamentarAutor':'codigoParlamentar',identity.id);
  if(q.commission)params.set(q.relation==='author'?'codigoColegiadoTramitando':'codigoColegiado',q.commission);
  if(q.phase)params.set('siglaSituacao',q.phase);
  const response=await request(`${base}/${q.relation==='author'?'processo':'processo/relatoria'}?${params}`);
  if(!Array.isArray(response))throw Error('Formato inesperado do Senado.');
  const seen=new Set<string>();
  const rows=response.slice(0,500).map((row:Data)=>{
    const id=q.relation==='author'?row.id:row.idProcesso;
    if(!numeric(id)||q.relation==='rapporteur'&&String(row.codigoParlamentar)!==identity.id)throw Error('Vínculo parlamentar divergente no Senado.');
    const title=q.relation==='author'?row.identificacao:row.identificacaoProcesso;
    if(typeof title!=='string'||!title.trim()||!new RegExp(`/${q.year}\\b`).test(title))throw Error('Identificação ou exercício divergente no Senado.');
    const key=q.relation==='author'?String(id):`${id}:${row.id}`;
    if(seen.has(key))throw Error('Registro repetido no Senado.');seen.add(key);
    return {id:`senado-${key}`,kind:'OFFICIAL_PROPOSITION',relation:q.relation,year:q.year,title:excerpt(title,300),
      summary:excerpt(q.relation==='author'?row.ementa:row.ementaProcesso,1200),url:`${base}/processo?idProcesso=${id}`,
      commission:q.relation==='rapporteur'&&numeric(row.codigoColegiado)?String(row.codigoColegiado):q.commission??null,
      commissionLabel:typeof row.siglaColegiado==='string'?row.siglaColegiado:null,
      phase:q.phase??null,phaseLabel:typeof row.situacaoAtual==='string'?row.situacaoAtual:null,
      sourceUpdatedAt:row.dataUltimaAtualizacao??row.dataDesignacao??null,
      relationshipStartedAt:row.dataDesignacao??null,relationshipEndedAt:row.dataDestituicao??null,
      relationshipStatus:row.dataDestituicao?'ended':'published',detailAvailable:true};
  });
  return {rows,hasMore:false,truncated:response.length>500,supported:true,scope:'SOURCE_QUERY'};
}

async function collectCaucusProduction(identity:Owner,q:Filters,request:ProductionRequest):Promise<{rows:Data[];hasMore:boolean;truncated:boolean;supported:boolean;scope:string;nextPage?:number}>{
  if(q.relation!=='author')throw new HttpsError('invalid-argument','Bancadas admitem consulta por autoria.');
  let members:Array<{id:string;party:string;state:string}>=[];
  if(identity.source==='camara'){
    for(let page=1;page<=10;page++){
      const data=await request(`https://dadosabertos.camara.leg.br/api/v2/deputados?itens=100&pagina=${page}&ordem=ASC&ordenarPor=id`);
      if(!Array.isArray(data?.dados)||!Array.isArray(data.links))throw Error('Composição da bancada indisponível.');
      members.push(...data.dados.map((row:Data)=>({id:String(row.id),party:row.siglaPartido,state:row.siglaUf})));
      if(!data.links.some((link:Data)=>link.rel==='next'))break;
      if(page===10)throw Error('Composição acima do limite de leitura.');
    }
  }else{
    const data=await request('https://legis.senado.leg.br/dadosabertos/senador/lista/atual.json');
    const rows=data?.ListaParlamentarEmExercicio?.Parlamentares?.Parlamentar;
    if(!Array.isArray(rows))throw Error('Composição da bancada indisponível.');
    members=rows.map((row:Data)=>({id:String(row.IdentificacaoParlamentar?.CodigoParlamentar),party:row.IdentificacaoParlamentar?.SiglaPartidoParlamentar,state:row.IdentificacaoParlamentar?.UfParlamentar}));
  }
  const current=members.find(row=>row.id===identity.id),field=q.scope==='party'?'party':'state';
  if(!current||typeof current[field]!=='string'||!current[field].trim())throw new HttpsError('failed-precondition','Partido ou UF atual não confirmado pela fonte oficial.');
  members=members.filter(row=>row[field]===current[field]);
  if(members.some(row=>!numeric(row.id)))throw Error('Identificador parlamentar inválido.');
  members.sort((a,b)=>Number(a.id)-Number(b.id));
  if(identity.source==='camara'){
    // The Câmara accepts a comma-separated list of official author IDs.
    return collectLegislativeProduction({...identity,id:members.map(row=>row.id).join(',')},{...q,scope:'self'},request);
  }
  // Each member gets 25 pages (up to the reader's 500-record limit). This avoids an unbounded fan-out.
  const index=Math.floor((q.page-1)/25),member=members[index];
  if(!member)return {rows:[],hasMore:false,truncated:false,supported:true,scope:'CURRENT_CAUCUS_MEMBER_PAGE'};
  const data=await collectLegislativeProduction({...identity,id:member.id},{...q,scope:'self'},request);
  return {...data,rows:data.rows.slice(((q.page-1)%25)*20,(((q.page-1)%25)+1)*20),
    hasMore:index<members.length-1||(q.page%25!==0&&((q.page-1)%25+1)*20<data.rows.length),
    nextPage:q.page%25!==0&&((q.page-1)%25+1)*20<data.rows.length?q.page+1:(index+1)*25+1,scope:'CURRENT_CAUCUS_MEMBER_PAGE'};
}

export async function readLegislativeProduction(db:Firestore,uid:string|undefined,input:Data,request:ProductionRequest=officialJson){
  if(input.version!==1||input.action!=='getProduction'||Object.keys(input).some(key=>!['version','action','year','relation','page','commission','phase','scope'].includes(key)))invalid();
  const q:Filters={year:input.year??new Date().getUTCFullYear(),page:input.page??1,relation:input.relation??'author',
    scope:input.scope??'self',
    ...(input.commission!==undefined?{commission:input.commission}:{}),...(input.phase!==undefined?{phase:input.phase}:{})};
  if(!['self','party','state'].includes(q.scope!)||q.scope!=='self'&&q.relation!=='author'||!Number.isInteger(q.year)||q.year<1990||q.year>new Date().getUTCFullYear()||!Number.isInteger(q.page)||q.page<1||q.page>(q.scope==='self'?100:2500)||
    !['author','rapporteur'].includes(q.relation)||q.commission!==undefined&&(typeof q.commission!=='string'||!/^\d{1,18}$/.test(q.commission))||
    q.phase!==undefined&&(typeof q.phase!=='string'||!/^[A-Z0-9]{1,20}$/.test(q.phase)))invalid();
  const token=randomUUID();
  const reserved=await db.runTransaction(async tx=>{
    const actor=await legislativeContext(db,tx,uid,'legislativo.proposicoes.read');
    const tenant=(await tx.get(db.doc(`tenants/${actor.tenantId}`))).data(),identity=owner(tenant?.parliamentarian);
    if(identity.source==='camara'&&q.phase&&!/^\d{1,8}$/.test(q.phase))invalid();
    const key=digest([identity,q.year,q.relation,identity.source==='camara'||q.scope!=='self'?q.page:null,identity.source==='senado'?q.commission??null:null,identity.source==='senado'?q.phase??null:null,...(q.scope!=='self'?[q.scope]:[])]);
    const ref=actor.root.collection('productionQueries').doc(key),saved=(await tx.get(ref)).data();
    if(saved?.data&&Date.now()-(saved.generatedAt?.toMillis()??0)<15*60*1000)return {cached:saved.data,identity};
    if(saved?.lease?.until?.toMillis()>Date.now())throw new HttpsError('aborted','Consulta legislativa em andamento.');
    const control=(await tx.get(actor.root)).data();
    if(Date.now()-(control?.lastProductionAttemptAt?.toMillis()??0)<10000)throw new HttpsError('resource-exhausted','Aguarde dez segundos entre consultas externas.');
    tx.set(actor.root,{lastProductionAttemptAt:Timestamp.now()},{merge:true});
    tx.set(ref,{lease:{token,until:Timestamp.fromMillis(Date.now()+600000)}},{merge:true});
    return {work:{path:ref.path,tenantId:actor.tenantId,identity},identity};
  });
  const render=(data:Data,fromCache:boolean,stale=false)=>{
    const identity=reserved.identity,rows=identity.source==='camara'||q.scope!=='self'?data.rows:data.rows.slice((q.page-1)*20,q.page*20);
    const selected=identity.source==='camara'?rows.filter((row:Data)=>(!q.commission||row.commission===q.commission)&&(!q.phase||row.phase===q.phase)):rows;
    const unverified=rows.filter((row:Data)=>!row.detailAvailable||q.commission&&row.commission===null||q.phase&&row.phase===null).length;
    return {version:1,kind:'OFFICIAL_PRODUCTION',year:q.year,relation:q.relation,source:identity.source,parliamentarianId:identity.id,
      rows:selected,page:q.page,hasMore:identity.source==='camara'||q.scope!=='self'?data.hasMore:q.page*20<data.rows.length,
      nextPage:data.nextPage??q.page+1,
      coverage:stale||data.truncated||unverified?'partial':data.supported?'confirmed_page':'unavailable',
      supported:data.supported,filterScope:data.scope,total:null,loaded:rows.length,matched:selected.length,unverified,fromCache,stale,
      checkedAt:data.checkedAt,evidenceRunId:data.evidenceRunId,
      notice:stale?'Fonte indisponível; último resultado autorizado preservado, possivelmente desatualizado.':q.scope!=='self'?'Autoria dos membros atuais da bancada '+(q.scope==='party'?'do partido':'da UF')+' na mesma casa legislativa, conforme composição oficial consultada. No Senado, a continuação percorre os parlamentares da bancada; uma página vazia não certifica ausência nos demais membros. Não certifica composição histórica nem total exaustivo.':!data.supported?'Relatoria da Câmara indisponível neste conector. Não confirma ausência de relatorias.':
        stale?'Fonte indisponível; último resultado autorizado preservado, possivelmente desatualizado.':
        'Consulta oficial do parlamentar do gabinete. Filtros da Câmara aplicam-se à página carregada; não há total exaustivo. Minutas internas são documentos separados.'};
  };
  if('cached' in reserved)return render(reserved.cached,true);
  const work=reserved.work!;
  try{
    const captured=await captureSourcePayloads(()=>collectLegislativeProduction(work.identity,q,request));
    if(captured.error)throw captured.error;
    const data={...captured.result!,checkedAt:new Date().toISOString(),evidenceRunId:token};
    if(Buffer.byteLength(JSON.stringify(data),'utf8')>600000)throw Error('Recorte legislativo acima do limite.');
    await db.runTransaction(async tx=>{
      const actor=await legislativeContext(db,tx,uid,'legislativo.proposicoes.read');
      const tenant=(await tx.get(db.doc(`tenants/${actor.tenantId}`))).data();
      if(actor.tenantId!==work.tenantId||digest(owner(tenant?.parliamentarian))!==digest(work.identity))throw new HttpsError('failed-precondition','Identidade parlamentar alterada durante a consulta.');
      const ref=db.doc(work.path),saved=(await tx.get(ref)).data();
      if(saved?.lease?.token!==token||saved.lease.until.toMillis()<=Date.now())throw new HttpsError('aborted','A posse da consulta mudou.');
      writeLegislativeEvidence(tx,ref.collection('runs').doc(token),captured.payloads,{checkedAt:data.checkedAt,sources:[{source:work.identity.source}],limits:'Página da Câmara ou até 500 registros da consulta do Senado; não exaustivo.'});
      tx.set(ref,{data,generatedAt:Timestamp.now(),lease:null});
    });
    return render(data,false);
  }catch(error){
    const fallback=await db.runTransaction(async tx=>{
      const actor=await legislativeContext(db,tx,uid,'legislativo.proposicoes.read');
      const tenant=(await tx.get(db.doc(`tenants/${actor.tenantId}`))).data();
      if(actor.tenantId!==work.tenantId||digest(owner(tenant?.parliamentarian))!==digest(work.identity))throw new HttpsError('failed-precondition','Identidade parlamentar alterada durante a consulta.');
      const ref=db.doc(work.path),saved=(await tx.get(ref)).data();
      if(saved?.lease?.token===token)tx.update(ref,{lease:null});
      return saved?.data;
    });
    if(error instanceof HttpsError)throw error;
    if(fallback)return render(fallback,true,true);
    throw new HttpsError('unavailable','Fonte de produção legislativa indisponível; nenhum resultado vazio foi confirmado.');
  }
}
