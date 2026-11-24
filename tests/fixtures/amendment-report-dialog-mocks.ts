import {amendmentProgramPage} from '../../functions/src/amendment-program';
export const control={showCollectiveRows:false,calls:[] as any[],holdDetails:false,detailQueue:[] as {request:any;resolve:()=>void;reject:(error:Error)=>void}[],hold:false,queue:[] as {request:any;resolve:()=>void}[]};
const financialMetric=(amount:number|null)=>({amount,coverage:'confirmed',formula:'Fixture visual.',included:[],excluded:[]});
export function fixtureRows(year=2026){return Array.from({length:30},(_,i)=>{
 const code=`${year}9999${String(i+1).padStart(4,'0')}`,cnpj='00000000000001',block=Math.floor(i/10),locality=['Cidade Á','Cidade B','Cidade C'][block],program=['5018','5020','5030'][block],action=['2E89','2E90','2E91'][block],unit=['36901','30101','52901'][block];
 const common={amendment:code,year,date:'2026-06',payment:false,beneficiary:cnpj,amount:null};
 const rows=[{...common,id:`class-${i}`,source:'transparencia',officialClassification:true,budgetProgramCode:program,budgetProgramName:'Programa fictício '+['Alfa','Beta','Gama'][block],actionCode:action,budgetUnit:unit,beneficiary:locality,status:'Classificação publicada',detail:'Localidade: '+locality+'.'},
 {...common,id:`link-${i}`,source:'parcerias',beneficiaryRole:'indication',beneficiaryDocument:cnpj,beneficiary:'Entidade fictícia',beneficiaryAmount:800,amount:800,objectStage:'indication',status:'Vínculo oficial',detail:'Município: '+locality+'; UF: RO.'},
 {...common,id:`proposta-${i}`,source:'parcerias',beneficiaryDocument:cnpj,beneficiary:'Entidade fictícia',amount:501,objectStage:'proposal',status:i===0?'Proposta/Plano de Trabalho em Complementação':'Observação A',detail:i===0?'Último parecer: 23/10/2026.':'Descrição fictícia A.'},
 {...common,id:`proposta-${i}`,source:'parcerias',beneficiaryDocument:cnpj,beneficiary:'Entidade fictícia',amount:702,objectStage:'proposal',status:'Observação B',detail:'Descrição fictícia B.'},
 {...common,id:`doc-${i}`,source:'transparencia',documentCode:'000001000012026OB000001',status:'Pagamento',detail:'Documento publicado.'}];
 if(i===0)rows.push({...common,id:'link-beneficiario-2',source:'parcerias',beneficiaryRole:'indication',beneficiaryDocument:'00000000000002',beneficiary:'Segunda entidade fictícia',beneficiaryAmount:50,amount:50,objectStage:'indication',status:'Beneficiário indicado',detail:'Valor indicado sem proposta associada nesta fixture.'});
 if(i===0)rows.push({...common,id:'fns-proposta-1',source:'investsus-fns',beneficiaryDocument:cnpj,beneficiary:'Entidade fictícia',amount:300,objectStage:'proposal',status:'Proposta Paga',detail:'Proposta publicada no portal FNS.'});
 const financial=i===0?{amendment:code,paidIncludesRemains:true,reconciliationAlert:null,sourceCoverage:[],metrics:{budget:financialMetric(1000),indications:financialMetric(800),proposals:financialMetric(702),committed:financialMetric(200),paidInYear:financialMetric(100),remainsPaid:financialMetric(0),paid:financialMetric(100),withoutCommitment:financialMetric(800),withoutIndication:financialMetric(200),excessIndication:financialMetric(0),indicatedNotCommitted:financialMetric(600)}}:undefined;
 return {id:code,amendment:code,rows,essential:{rp:'RP6',year,amendment:code,budgetUnits:[unit],beneficiaries:[cnpj],commitments:[],liquidations:[],payments:['000001000012026OB000001'],totalPaid:100,clientAttributedPaid:100,clientAttributionStatus:'Fixture'},paymentStatus:i===19?'Sem pagamento registrado na fonte':'Pagamento registrado',paid:100,committed:200,settled:150,lastPaymentDate:i===19?null:i<10?'2026-11-01':'2026-10-15',conflicts:[],...(financial?{financial}:{})};
});}
function fixtureCollectiveRows(year:number){
 const record={type:'RP7',author:'Bancada fictícia',supporter:'Parlamentar fictício',beneficiary:'Entidade fictícia',municipality:'Cidade Á',uf:'RO',reference:'Fixture',budgetUnit:'36901',relationship:'Vínculo institucional',indicated:null,committed:200,paid:100,cancelled:null,source:'Fixture',sourceUrl:'https://example.org',date:''};
 return [
  {...record,id:'collective-91',amendment:`${year}99990091`,lastPaymentDate:'2026-10-15'},
  {...record,id:'collective-92',amendment:`${year}99990092`,lastPaymentDate:'2026-11-01'},
  {...record,id:'collective-93',amendment:`${year}99990093`,lastPaymentDate:null},
  {...record,id:'collective-94',amendment:`${year}99990094`},
 ];
}

export async function invoke(request:any){
 control.calls.push(structuredClone(request));
 const action=request.amendmentsAction,year=request.filter?.year||2026;
 if(action==='context')return {data:{name:'Parlamentar fictício',terms:[],years:[2026,2025],sourceUrl:'https://example.org'}};
 if(action==='state')return {data:{settings:{sourceMode:'public'},sources:[],notifications:[],programNotifications:[],programsUf:'RO',programMonitor:null}};
 if(action==='programAlerts')return {data:{programs:[],programNotifications:[],programsUf:'RO'}};
 if(action==='notificationPage')return {data:{items:[],hasMore:false,nextCursor:null}};
 if(action==='unifiedSearch'){
  const filter=request.filter||{},selected=amendmentProgramPage(fixtureRows(year),[],filter);
  const data={...selected,matchedRows:undefined,programFilterVersion:1,programKey:filter.programKey||'all',programCatalogAvailable:true,sources:[{source:'transparencia',status:'ok',message:'Fixture'}],conflictCount:0,conflicts:[],cacheStatus:'fresh',stale:false,partial:false,cacheAgeMs:0,generatedAt:1,lastSuccessAt:1};
  if(control.hold)await new Promise<void>(resolve=>control.queue.push({request,resolve}));
  return {data};
 }
 if(action==='collectiveSearch')return {data:{rows:control.showCollectiveRows?fixtureCollectiveRows(year):[],sources:[],checkedAt:'2026-11-22T12:00:00Z',partial:false,coverage:'Fixture',conflictCount:1,conflicts:[{id:'collective-fixture',amendment:'202699990099',label:'Conflito fictício coletivo',values:[],resolvedValue:'Não definido',authoritativeSource:'Fixture',reason:'Somente ensaio de escopo.'}]}};
 if(action==='unifiedDetails'){
  const row=fixtureRows(year).find(row=>row.amendment===request.amendment),id=row?.rows.find(record=>'objectStage' in record&&record.objectStage==='proposal')?.id||'';
  const financialFacts=[501,702].map((amount,index)=>({factId:'fact-'+index,key:'fact-'+index,year,managementUnit:'000001',management:'00001',documentType:'NE',documentNumber:'00000'+(index+1),documentCode:'00000100001'+year+'NE00000'+(index+1),phase:'COMMITMENT',sources:['parcerias'],sourceRecords:[{source:'parcerias',sourceRecordId:id,amount}],amount,amountConflict:false}));
  const ordinal=control.calls.filter(call=>call.amendmentsAction==='unifiedDetails').length;
  const rows=(row?.rows||[]).map(record=>({...record,detail:record.detail+` Detalhe fictício #${ordinal}`}));
  if(control.holdDetails)await new Promise<void>((resolve,reject)=>control.detailQueue.push({request,resolve,reject}));
  return {data:{rows,financialFacts,sources:[{source:'transparencia',status:'ok',message:'Fixture'}],provenance:[]}};
 }
 throw new Error('Ação inesperada no ensaio: '+action);
}
