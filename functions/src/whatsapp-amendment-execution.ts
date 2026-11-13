import {consultationRows,normal,Query} from './whatsapp-query';
import {paymentDate} from './amendment-payments';
const brl=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const numeric=(v:unknown):number|undefined=>typeof v==='number'&&Number.isFinite(v)?v:undefined;
function labelled(detail:string,label:string):number|undefined {
 const raw=detail.match(new RegExp(label+':\\s*(?:R\\$\\s*)?([\\d.,]+)','i'))?.[1];
 if(!raw)return; const n=Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw);return Number.isFinite(n)?n:undefined;
}
export function executionEvidence(r:any){
 const cancelled=/estorn|anul|cancel/.test(normal(r.status)+' '+normal(r.species||String(r.detail||'').match(/espécie ([^.]+)/i)?.[1]||''));
 const document=String(r.documentCode||'');
 const consolidated=r.source==='transparencia'&&String(r.id||'').startsWith('emenda-');
 const paid=numeric(r.paid)??(consolidated?numeric(r.amount):undefined)??(r.status==='Pagamento registrado na emenda coletiva'?numeric(r.amount):undefined);
 const remainsPaid=numeric(r.remainsPaid)??(consolidated?labelled(r.detail||'','restos pagos'):undefined);
 const committed=numeric(r.committed)??(consolidated?labelled(r.detail||'','Empenhado'):undefined);
 const payment=!cancelled&&(r.payment===true||((paid??0)>0)||((remainsPaid??0)>0));
 const commitment=!cancelled&&((committed??0)>0||!!document&&(/NE\d{6}$/.test(document)||normal(r.status)==='empenho'));
 return {document,paid,remainsPaid,committed,payment,commitment,cancelled,date:paymentDate(r.date)};
}
/** Only a whole-amendment consolidated pair may establish full/partial payment.
 * Beneficiary slices, individual OBs and appropriation are not comparable totals. */
export function executionStage(rows:any[]){
 const candidates=rows.filter(r=>(r.source==='transparencia'&&String(r.id||'').startsWith('emenda-'))||String(r.id||'').startsWith('transparencia-bancada:'));
 const pairs=candidates.map(executionEvidence).filter(e=>!e.cancelled&&e.paid!==undefined&&e.remainsPaid!==undefined&&e.committed!==undefined&&e.paid>=0&&e.remainsPaid>=0&&e.committed>=0);
 const states=pairs.map(e=>{
  const paid=Math.round(e.paid!*100)+Math.round(e.remainsPaid!*100),committed=Math.round(e.committed!*100);
  return paid>committed?'unknown':committed===0&&paid===0?'uncommitted':paid===0?'unpaid':paid<committed?'partialPayment':'fullPayment';
 });
 const stage=states.length&&new Set(states).size===1?states[0]:'unknown';
 // Conflicting positive evidence must not become an assertion of zero.
 if((stage==='uncommitted'&&rows.some(r=>executionEvidence(r).commitment))||((stage==='unpaid'||stage==='uncommitted')&&rows.some(r=>executionEvidence(r).payment)))return 'unknown';
 return stage;
}
export function confirmedUncommitted(rows:any[]):boolean {
 if(rows.some(r=>executionEvidence(r).commitment||executionEvidence(r).payment))return false;
 if(executionStage(rows)==='uncommitted')return true;
 const summaries=rows.filter(r=>r.source==='siop'&&r.budgetSituation?.committed!==undefined&&!r.sourcePartial);
 if(summaries.length&&summaries.every(r=>r.budgetSituation.committed===0))return true;
 const siop=rows.filter(r=>r.source==='siop');
 return siop.length>0&&siop.every(r=>r.coverageStatus!=='partial'&&!r.sourcePartial&&!r.coverageMessage&&numeric(r.committed)===0);
}
export function amendmentExecutionData(data:any,q:Query):any|undefined {
 if(q.module!=='emendas'||!(q.execution||q.documentCode||q.id))return;
 const grouped=new Map<string,any[]>();
 for(const r of consultationRows(data)){
  if(!r.amendment||q.year&&Number(r.year)!==q.year||q.rp&&r.rp!==q.rp)continue;
  const key=`${r.year}:${r.amendment}`;grouped.set(key,[...(grouped.get(key)||[]),r]);
 }
 const records:any[]=[];let unclassified=0;
 const accounting={total:0,committed:0,uncommitted:0,reallocated:0,unknown:0};
 for(const rows of grouped.values()){
  const code=String(rows[0].amendment);if(q.id&&q.id!==code&&!rows.some(r=>r.id===q.id))continue;
  const documents=rows.filter(r=>q.documentCode&&executionEvidence(r).document.endsWith(q.documentCode));
  if(q.documentCode&&!documents.length)continue;
  if(q.beneficiary&&!rows.some(r=>normal(r.beneficiary).includes(normal(q.beneficiary))))continue;
  if(q.search&&!rows.some(r=>normal([r.amendment,r.beneficiary,r.detail].join(' ')).includes(normal(q.search))))continue;
  const evidence=rows.map(executionEvidence),paid=evidence.some(e=>e.payment),committed=evidence.some(e=>e.commitment)||rows.some(r=>r.source==='siop'&&!r.sourcePartial&&r.budgetSituation?.committed>0);
  const noCommitment=confirmedUncommitted(rows);
  const reallocated=noCommitment&&rows.some(r=>r.source==='siop'&&r.reallocations?.length);
  accounting.total++;if(committed)accounting.committed++;else if(noCommitment)accounting.uncommitted++;else accounting.unknown++;
  if(reallocated)accounting.reallocated++;
  const paidDates=evidence.filter(e=>e.payment&&e.document&&e.date).map(e=>e.date!),commitDates=evidence.filter(e=>e.commitment&&e.document&&e.date).map(e=>e.date!);
  const after=paidDates.some(p=>commitDates.some(c=>p>c));
  const zero=evidence.some(e=>e.paid===0&&e.remainsPaid===0)&&!paid;
  const stage=executionStage(rows);
  const stageFilters=['uncommitted','unpaid','partialPayment','fullPayment','incompletePayment'];
  if(stageFilters.includes(q.execution||'')){
   const confirmedZero=q.execution==='uncommitted'&&noCommitment;
   if(q.execution==='uncommitted'?!committed&&!noCommitment:stage==='unknown')unclassified++;
   const match=q.execution==='uncommitted'?confirmedZero:q.execution==='incompletePayment'?['unpaid','partialPayment','uncommitted'].includes(stage):q.execution==='unpaid'?['unpaid','uncommitted'].includes(stage):stage===q.execution;
   if(!match)continue;
  }
  if(q.execution==='paid'&&!paid||q.execution==='committed'&&!committed||q.execution==='afterCommitment'&&!after||q.execution==='awaitingPayment'&&!(committed&&zero))continue;
  const latest=paidDates.sort().at(-1)||'';
  if(q.date&&(!latest||latest<q.date||latest>(q.endDate||q.date)))continue;
  const totals=rows.map((r,i)=>({source:r.source,beneficiary:r.beneficiary,consolidated:r.source==='transparencia'&&String(r.id||'').startsWith('emenda-'),paid:evidence[i].paid,remainsPaid:evidence[i].remainsPaid,committed:evidence[i].committed})).filter(e=>e.paid!==undefined||e.committed!==undefined||e.remainsPaid!==undefined);
  if(q.minAmount!==undefined&&!totals.some(t=>t.paid!==undefined&&t.paid>=q.minAmount!)||q.maxAmount!==undefined&&!totals.some(t=>t.paid!==undefined&&t.paid<=q.maxAmount!))continue;
  records.push({amendment:code,year:rows[0].year,rp:[...new Set(rows.map(r=>r.rp).filter(Boolean))].join('/'),stage,reallocated,noCommitment,payment:paid,committed,afterCommitment:after,date:latest,totals,documents:q.documentCode?documents:rows.filter(r=>r.documentCode),beneficiaries:[...new Set(rows.map(r=>r.beneficiary).filter(Boolean))],checkedAt:[...new Set(rows.map(r=>r.checkedAt).filter(Boolean))],rows});
 }
 records.sort((a,b)=>b.date.localeCompare(a.date)||b.year-a.year||a.amendment.localeCompare(b.amendment));
 const failures=(data.records||[]).filter((g:any)=>g.status==='error'&&(!q.year||Number(g.year)===q.year)).map((g:any)=>`${g.source} ${g.year}${String(g.message||'').includes('Código do autor não confirmado na LOA')?' (autoria individual não confirmada na LOA; consulta bloqueada)':''}`);
 return {...data,records:records.slice(q.offset||0),matched:records.length,unclassified,accounting,budgetHistoryUnavailable:data.budgetHistoryUnavailable,offset:q.offset||0,query:q,failures};
}
export function renderAmendmentExecution(data:any):string {
 const q:Query=data.query;const titles:Record<string,string>={uncommitted:'Emendas não empenhadas',unpaid:'Emendas sem pagamento registrado',partialPayment:'Emendas pagas parcialmente',fullPayment:'Emendas com o empenhado integralmente pago',incompletePayment:'Emendas ainda não pagas integralmente'};
 const title=q.documentCode?`Documento ${q.documentCode}`:q.id?`Emenda ${q.id}`:titles[q.execution||'']||(q.execution==='paid'?'Emendas com pagamento registrado':q.execution==='committed'?'Emendas com empenho registrado':q.execution==='afterCommitment'?'Emendas com pagamento posterior ao empenho':'Emendas empenhadas com valor pago zero informado');
 const lines=[`*${title}*`,`${data.matched} emenda(s) identificada(s)${q.year?' em '+q.year:' nos exercícios disponíveis'}.`];
 if(q.rp)lines.push('Tipo: '+({RP6:'individuais',RP7:'bancada',RP8:'comissão',RP9:'relator'}[q.rp]||q.rp)+'.');
 if(['committed','uncommitted'].includes(q.execution||'')&&data.accounting){
  const a=data.accounting;lines.push(`No mesmo recorte: ${a.total} emendas = ${a.committed} com empenho + ${a.uncommitted} com empenhado zero confirmado + ${a.unknown} sem informação suficiente.`);
  if(a.reallocated)lines.push(`Das ${a.uncommitted} sem empenho, ${a.reallocated} têm recursos remanejados no SIOP: a dotação de origem foi zerada. Não são recursos ainda disponíveis para empenhar nessa emenda.`);
 }
 if(!data.records.length)lines.push('Não encontrei correspondência nos registros oficiais salvos. Isso não comprova inexistência de empenho ou pagamento.');
 if(q.execution==='uncommitted')lines.push('Critério: empenhado zero explicitamente informado no consolidado ou em todas as indicações retornadas pelo SIOP, sem evidência contrária.');
 else if(titles[q.execution||''])lines.push('Critério: pago no exercício mais restos pagos, comparados ao empenhado no mesmo consolidado da emenda. Completa significa 100% do empenhado; não necessariamente da dotação total.');
 if(data.unclassified)lines.push(`${data.unclassified} emenda(s) sem valores comparáveis ou com divergências ficaram fora deste filtro; dado ausente não foi tratado como zero.`);
 for(const r of data.records.slice(0,q.id||q.documentCode?2:6)){
  const block=[`\n*${r.amendment} · ${r.year} · ${r.rp||'RP não informado'}*`,`Empenho: ${r.committed?'há registro':r.noCommitment?'zero confirmado no SIOP/consolidado':'não confirmado nesta consulta'}. Pagamento: ${r.payment?'há registro':'não confirmado nesta consulta'}.`];
  if(r.reallocated)block.push('Situação: recursos remanejados. Dotação e empenhado da origem zerados, com saneamento aprovado no SIOP.');
  if(r.date)block.push(`Último documento de pagamento: ${r.date.split('-').reverse().join('/')}.`);
  const totals=[...new Set([...r.totals].sort((a:any,b:any)=>Number(b.paid!==undefined||b.remainsPaid!==undefined)-Number(a.paid!==undefined||a.remainsPaid!==undefined)).map((t:any)=>`${t.source}${t.consolidated?' (consolidado)':t.beneficiary?' · '+t.beneficiary:' (registro parcial)'}: ${[t.committed!==undefined?'empenhado '+brl(t.committed):'',t.paid!==undefined?'pago no exercício '+brl(t.paid):'',t.remainsPaid!==undefined?'restos pagos '+brl(t.remainsPaid):''].filter(Boolean).join('; ')}`))] as string[];
  const displayed=q.id||q.documentCode?totals.slice(0,3):(totals.filter(t=>/pago no exercício|restos pagos/.test(t)).slice(0,3).length?totals.filter(t=>/pago no exercício|restos pagos/.test(t)).slice(0,3):totals.slice(0,1));
  block.push(...displayed);
  if(totals.length>displayed.length)block.push('Há outros registros parciais por beneficiário; não são somados ao consolidado.');
  if(!totals.some(t=>/pago/.test(t)))block.push('Valor pago: não informado nos registros consultados.');
  if(q.id||q.documentCode){
   block.push('Beneficiário(s): '+r.beneficiaries.slice(0,3).join('; '));
   const docs=[...new Map<string,any>(r.documents.map((d:any)=>[d.documentCode,d])).values()];
   for(const d of docs.slice(0,6))block.push(`${d.documentCode} · ${d.status||'situação não informada'} · ${d.date||'data não informada'} · valor do documento: ${typeof d.documentAmount==='number'?brl(d.documentAmount):'não informado'}`);
   if(docs.length>6)block.push(`${docs.length} documentos encontrados; detalhe pelo código do documento.`);
  }
  if(q.execution==='afterCommitment'||q.documentCode?.includes('NE'))block.push('Datas na mesma emenda não comprovam que uma OB liquida este empenho. É necessário o vínculo publicado entre documentos.');
  if(lines.join('\n').length+block.join('\n').length>3000)break;lines.push(...block);
 }
 if(data.records.length>6&&!q.id&&!q.documentCode)lines.push('\nExibindo até 6 emendas. Peça um exercício, beneficiário ou código para detalhar.');
 if(data.budgetHistoryUnavailable?.length)lines.push('Histórico orçamentário SIOP indisponível em '+data.budgetHistoryUnavailable.join(', ')+'. Não presumi remanejamento nem empenhado zero.');
 if(data.documentDetailUnavailable)lines.push('O detalhamento atualizado do documento está indisponível. Mantive os registros salvos, sem estimar valores.');
 if(data.failures?.length)lines.push('\nCobertura parcial: '+data.failures.join(', ')+'.');
 const times=[...new Set(data.records.flatMap((r:any)=>r.checkedAt||[]))].sort();if(times.length)lines.push('\nAtualização das fontes consultadas: '+String(times[0]).slice(0,10)+(times.length>1?' a '+String(times.at(-1)).slice(0,10):'')+'.');
 lines.push('\nDados da última consulta oficial salva. Valores de fontes diferentes não são somados. Pagamento registrado não confirma crédito na conta do beneficiário. Emendas coletivas não comprovam parcela exclusiva do parlamentar.');
 return lines.join('\n').slice(0,3950);
}

/** Only documents already present in the authorized client's official snapshots may be enriched. */
export async function enrichExecutionDocument(data:any,q:Query,config:any):Promise<void>{
 if(!q.documentCode||!config.portalKey)return;
 const rows=consultationRows(data),matches=rows.filter(r=>r.source==='transparencia'&&String(r.documentCode||'').endsWith(q.documentCode!)&&(!q.id||r.amendment===q.id));
 const unique=[...new Map(matches.map(r=>[`${r.amendment}:${r.documentCode}`,r])).values()];
 if(unique.length!==1)return; // A short code can exist in more than one management unit.
 const row=unique[0];
 try{
  const {executionDocument,collectiveExecutionDocument}=await import('./amendment-documents');
  const cfg={...config,year:Number(row.year)};
  const individual=new RegExp(`^\\d{4}${config.authorCode}\\d{4}$`).test(row.amendment);
  const result=individual?await executionDocument(cfg,row.amendment,row.documentCode):await collectiveExecutionDocument(cfg,row.amendment,row.documentCode,rows.map(r=>r.amendment));
  for(const g of data.records||[])for(const r of g.records||[])if(r.amendment===row.amendment&&r.documentCode===row.documentCode){r.documentAmount=result.amount;r.beneficiary=result.beneficiary||r.beneficiary;r.budgetUnit=result.budgetUnit||r.budgetUnit;r.date=result.date||r.date;r.species=result.species;}
 }catch {data.documentDetailUnavailable=true;}
}

export function renderAmendmentExecutionReport(data:any):string {
 const pages=[];for(let i=0;i<data.records.length;i+=1)pages.push(renderAmendmentExecution({...data,records:[data.records[i]],query:{...data.query,id:data.records[i].amendment}}));
 return pages.join('\n\n--------------------\n\n')||renderAmendmentExecution(data);
}

/** Same official aggregate/history used by the website; only enrich known tenant snapshots. */
export async function enrichBudgetExecution(data:any,q:Query,config:any,load?: (c:any)=>Promise<any>):Promise<void>{
 if(q.module!=='emendas'||!['committed','uncommitted'].includes(q.execution||''))return;
 const groups=(data.records||[]).filter((g:any)=>g.source==='siop'&&g.status==='ok'&&(!q.year||Number(g.year)===q.year));
 const years=[...new Set<number>(groups.map((g:any)=>Number(g.year)).filter((y:number)=>Number.isInteger(y)))];
 const loader=load??(await import('./amendment-reallocation')).reallocationHistory;
 await Promise.all(years.map(async year=>{
  try{
   const history=await loader({...config,year});
   for(const group of groups.filter((g:any)=>Number(g.year)===year))for(const row of group.records||[]){
    if(row.rp&&row.rp!=='RP6')continue;
    row.budgetSituation=history.situations.get(row.amendment);
    row.reallocations=history.reallocations.get(row.amendment);
   }
  }catch{(data.budgetHistoryUnavailable??=[]).push(year);}
 }));
}
