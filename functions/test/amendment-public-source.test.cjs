const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {zipSync}=require('fflate');
const {Serializer}=require('@google-cloud/firestore/build/src/serializer');
const {normalizePublicSummary,normalizePublicDocuments,collectPublicPortal,publicSummaryUrl}=require('../lib/amendments-public-portal');
const {publicBeneficiaryRows,publicPlanHistoryRows,publicTransferPages}=require('../lib/amendments-public-transfers');
const {publicMonitorDelta,publicEventId,publicSourcesComplete,sourceIsPartial,verifiedIndicationDocuments,sourceRetryAfter,sourceFailureRetry}=require('../lib/amendment-public-policy');
const {archiveCsv,archiveVersion}=require('../lib/amendments-public-archive');
const {amendmentProgramPage}=require('../lib/amendment-program');
const {sectorMonitorTargets}=require('../lib/amendments-sector');
const {mergeAmendments}=require('../lib/amendments-unified');
const originalFetch=global.fetch;after(()=>global.fetch=originalFetch);
global.fetch=async()=>{throw new Error('Unexpected external request in unit test');};
const c={name:'FICTITIOUS AUTHOR',year:2026,authorCode:'9999',enabled:false},code='202699990001';
const serializer=new Serializer({_settings:{ignoreUndefinedProperties:false}});
const summary=(extra={})=>({codigodaemenda:code,anodaemenda:'2026',codigodoautordaemenda:'9999',tipodeemenda:'Individual',codigoprograma:'1111',nomeprograma:'Programa fictício',codigoacao:'2E90',nomeacao:'Ação fictícia',localidadedeaplicacaodorecurso:'Localidade fictícia',valorempenhado:'100,01',valorliquidado:'80,00',valorpago:'60,00',valorrestosapagarpagos:'0,00',...extra});
const doc=(extra={})=>({codigodaemenda:code,anodaemenda:'2026',codigodoautordaemenda:'9999',tipodeemenda:'Individual',codigodocumento:'360001000012026OB000001',fasedadespesa:'Pagamento',datadocumento:'20/11/2026',favorecido:'FAVORECIDO FICTÍCIO',codigofavorecido:'99999999000199',codigounidadeorcamentaria:'36901',unidadeorcamentaria:'Fundo público fictício',codigoacao:'2E90',acao:'Ação fictícia',codigoprograma:'1111',programa:'Programa fictício',...extra});
test('CSV agrega apenas o recorte oficial, preserva centavos e separa classificações dos totais',()=>{
 const rows=normalizePublicSummary([summary(),summary({codigoprograma:'2222',nomeprograma:'Outro programa',valorempenhado:'20,02',valorpago:'10,00'})],c,'2026-11-19T00:00:00Z');
 assert.equal(rows.length,3);assert.equal(rows[0].committed,120.03);assert.equal(rows[0].paid,70);assert.equal(rows.filter(r=>r.paid!==undefined).length,1);
 assert.equal(rows[1].amount,null);assert.equal(rows[1].paid,undefined);assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 assert.equal(rows[1].actionName,'Ação fictícia');
 const merged=mergeAmendments(rows,c.year,c.authorCode);assert.equal(merged[0].paid,70);
 const filtered=amendmentProgramPage(merged,[],{programKey:'siop:2026:2222'});assert.equal(filtered.total,1);assert.equal(filtered.programOptions.length,2);assert.equal(filtered.programOptions[0].name,'Outro programa');
});
test('ausência monetária não vira zero; duplicação ou outro escopo invalidam o lote',()=>{
 assert.equal(normalizePublicSummary([summary({valorpago:''})],c,null)[0].paid,null);
 assert.throws(()=>normalizePublicSummary([summary(),summary()],c,null),/repetida/);
 for(const extra of [{anodaemenda:'2025'},{codigodoautordaemenda:'8888'},{codigodaemenda:'202688880001'}])assert.throws(()=>normalizePublicSummary([summary(extra)],c,null),/autor|exercício/);
});
test('documento financeiro preserva fase, ação, unidade e vínculo sem virar indicação para o FNS',()=>{
 const rows=normalizePublicDocuments([doc()],c,null);assert.equal(rows[0].payment,true);assert.equal(rows[0].amount,null);assert.equal(rows[0].actionName,'Ação fictícia');assert.equal(rows[0].budgetUnitName,'Fundo público fictício');assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 assert.deepEqual(verifiedIndicationDocuments(rows,code),[]);
 assert.throws(()=>normalizePublicDocuments([doc({codigodocumento:'OB000001'})],c,null),/identificação/);
});
test('Parcerias fornece CNPJ de indicação; FNS exige também classificação oficial da mesma emenda',()=>{
 const rows=publicBeneficiaryRows([{aa_emenda:2026,cd_parlamentar:'9999',nr_emenda:'99990001',id_beneficiario_emenda_parlamentar_programa:1,nr_cnpj_beneficiario_emenda:'99999999000199',nm_beneficiario_emenda:'ENTIDADE FICTÍCIA',vl_total_emenda:50,id_programa:2}],c);
 assert.equal(rows[0].amount,50);assert.equal(rows[0].payment,false);assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 assert.deepEqual(verifiedIndicationDocuments(rows,code),['99999999000199']);
 assert.equal(sectorMonitorTargets(rows,2026)['investsus-fns'].length,0);
 const budget=normalizePublicDocuments([doc()],c,null);
 const targets=sectorMonitorTargets([...rows,...budget],2026)['investsus-fns'];assert.equal(targets.length,1);assert.ok(targets[0].siopRows.some(r=>r.source==='parcerias'));
 assert.deepEqual(verifiedIndicationDocuments(rows,'202699990002'),[]);
});
test('histórico público pertence ao plano e não confirma pagamento ou remanejamento',()=>{
 const plan={id_plano_acao:2,numero_emenda_parlamentar_plano_acao:code,ano_emenda_parlamentar_plano_acao:2026,codigo_parlamentar_emenda_plano_acao:'9999'};
 const history={id_historico_plano_acao:3,id_plano_acao:2,situacao_historico_plano_acao:'Aceito',operacao_historico_plano_acao:'Alteração',data_hora_historico_plano_acao:'2026-11-20T10:00:00'};
 const rows=publicPlanHistoryRows([history],plan,c);assert.equal(rows[0].payment,false);assert.match(rows[0].detail,/Não equivale/);assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 assert.throws(()=>publicPlanHistoryRows([{...history,id_plano_acao:9}],plan,c),/outro plano/);
});
test('SIOP não configurado não torna a coleta pública incompleta; falha pública permanece explícita',()=>{
 const states={transparencia:'ok',transferegov:'ok',parcerias:'ok',siop:'not_configured'};
 assert.equal(publicSourcesComplete(states),true);assert.equal(Object.values(states).some(sourceIsPartial),false);
 assert.equal(publicSourcesComplete({...states,parcerias:'error'}),false);assert.equal(sourceIsPartial('error'),true);
});
test('baseline, conteúdo idêntico, mudança, nova linha e reentrega geram os eventos corretos',()=>{
 const row=normalizePublicSummary([summary()],c,null)[0],first=publicMonitorDelta(null,[row],'2026-11-20T10:00:00Z');assert.equal(first.changed.length,0);
 const same=publicMonitorDelta(first.rows,[{...row,sourcePublishedAt:'2026-11-21T00:00:00Z'}],'2026-11-21T10:00:00Z');assert.equal(same.changed.length,0);assert.equal(same.rows[0].firstObservedAt,first.rows[0].firstObservedAt);
 const second=publicMonitorDelta(first.rows,[{...row,paid:90}],'2026-11-21T10:00:00Z');assert.equal(second.changed.length,1);
 const id=publicEventId('scope','transparencia',second.rows[0],first.rows[0],1);assert.equal(id,publicEventId('scope','transparencia',second.rows[0],first.rows[0],1));assert.notEqual(id,publicEventId('other','transparencia',second.rows[0],first.rows[0],1));
 assert.equal(publicMonitorDelta(second.rows,second.rows,'later').changed.length,0);
 assert.equal(publicMonitorDelta([],second.rows,'later').changed.length,1);
 assert.equal(publicMonitorDelta(first.rows,[],'later').changed.length,0);
 assert.throws(()=>publicMonitorDelta(first.rows,[row,row],'later'),/repetidos/);
});
test('paginação valida todas as páginas, IDs únicos e total estável',async()=>{
 const calls=[];global.fetch=async url=>{const page=Number(new URL(url).searchParams.get('pagina'));calls.push(page);return Response.json({page_number:page,total_pages:2,total_items:2,data:[{id:page}]});};
 assert.equal((await publicTransferPages('parcerias','beneficiario_emenda_parlamentar',{},'id')).length,2);assert.deepEqual(calls,[1,2]);
 global.fetch=async url=>{const page=Number(new URL(url).searchParams.get('pagina'));return Response.json({page_number:page,total_pages:2,total_items:page===1?2:3,data:[{id:page}]});};
 await assert.rejects(publicTransferPages('parcerias','beneficiario_emenda_parlamentar',{},'id'),/alterada/);
 global.fetch=async url=>{const page=Number(new URL(url).searchParams.get('pagina'));return Response.json({page_number:page,total_pages:2,total_items:2,data:[{id:1}]});};
 await assert.rejects(publicTransferPages('parcerias','beneficiario_emenda_parlamentar',{},'id'),/repetido/);
 global.fetch=async()=>{throw Error('Unexpected network');};
});
function archiveFetch(zip,{corrupt=false,ignoreRange=false}={}){
 const bytes=Buffer.from(zip);if(corrupt){const cd=bytes.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));bytes.writeUInt32LE(0,cd+16);}
 return async(url,init={})=>{
  assert.equal(new URL(url).hostname,'dadosabertos-download.cgu.gov.br');assert.equal(new Headers(init.headers).has('Authorization'),false);
  if(init.method==='HEAD')return new Response(null,{headers:{etag:'"fixture"','last-modified':'Thu, 19 Nov 2026 00:00:00 GMT'}});
  const r=new Headers(init.headers).get('range');assert.equal(new Headers(init.headers).get('if-match'),'"fixture"');
  const m=/bytes=(\d*)-(\d*)/.exec(r),start=m[1]?Number(m[1]):Math.max(0,bytes.length-Number(m[2])),end=m[1]?Number(m[2]):bytes.length-1;
  return new Response(bytes.subarray(start,end+1),{status:ignoreRange?200:206,headers:{etag:'"fixture"','content-range':`bytes ${start}-${end}/${bytes.length}`}});
 };
}
test('arquivo ZIP/CSV valida versão, CRC, colunas, escopo e codificação antes de aceitar resultados',async()=>{
 const csv='"Código da Emenda";"Ano da Emenda";"Código do Autor da Emenda";"Nome"\r\n"202699990001";"2026";"9999";"Ação fictícia"\r\n"202688880001";"2026";"8888";"Outro"\r\n';
 const zip=zipSync({'fixture.csv':Buffer.from(csv,'latin1')},{level:6});
 global.fetch=archiveFetch(zip);const version=await archiveVersion(publicSummaryUrl);
 const result=await archiveCsv(version,'fixture.csv',r=>r.codigodoautordaemenda==='9999',['codigodaemenda','nome']);assert.equal(result.rows.length,1);assert.equal(result.rows[0].nome,'Ação fictícia');assert.match(result.memberHash,/^[a-f0-9]{64}$/);
 global.fetch=archiveFetch(zip,{corrupt:true});await assert.rejects(archiveCsv(version,'fixture.csv',()=>true,['nome']),/Integridade/);
 global.fetch=archiveFetch(zip,{ignoreRange:true});await assert.rejects(archiveCsv(version,'fixture.csv',()=>true,['nome']),/parcial/);
 global.fetch=archiveFetch(zip);await assert.rejects(archiveCsv(version,'fixture.csv',()=>true,['unknown']),/Colunas/);
 await assert.rejects(archiveVersion('https://example.invalid/file.zip'),/origem/);
 global.fetch=async()=>{throw Error('Unexpected network');};
});
test('mesma versão publicada reutiliza o snapshot autorizado sem baixar novamente o CSV',async()=>{
 let calls=0;global.fetch=async(url,init)=>{calls++;assert.equal(init.method,'HEAD');return new Response(null,{headers:{etag:'"same"'}});};
 const previous={connectorVersion:require('../lib/amendments-public-portal').PUBLIC_PORTAL_VERSION,sourceVersions:{documents:'"same"',summary:'"same"'},rows:normalizePublicSummary([summary()],c,null)};
 const result=await collectPublicPortal(c,previous);assert.equal(result.unchanged,true);assert.equal(calls,2);assert.deepEqual(result.rows,previous.rows);
 global.fetch=async()=>{throw Error('Unexpected network');};
});
test('falha pública respeita Retry-After, aumenta espera e não confunde espera com agenda horária',()=>{
 const now=Date.parse('2026-11-21T10:00:00Z');assert.equal(sourceRetryAfter('900',now),now+900000);assert.equal(sourceRetryAfter('invalid',now),now+300000);
 assert.equal(sourceFailureRetry(1,0,now),now+300000);assert.equal(sourceFailureRetry(2,0,now),now+600000);assert.equal(sourceFailureRetry(20,0,now),now+3600000);
 assert.equal(sourceFailureRetry(1,now+7200000,now),now+7200000);
 const {cacheFreshness}=require('../lib/amendment-cache');const freshness=cacheFreshness({schemaVersion:1,generatedAt:now,lastAttemptAt:now,sourceStatuses:{transparencia:'error'}},now);assert.equal(freshness.nextScheduledRefreshAt,now+3600000);
});
