const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectDouCertifiedEvidence } = require('../lib/legislative-monitor-dou-certified');
const { evaluateSourceResponse } = require('../lib/legislative-monitor-core');
const date = '2026-11-24', now = '2026-11-26T15:00:00Z';
const form = '<form action="/imprensa/core/jornalList.action"><label><input type="checkbox" name="edicao.jornal" value="515,600,601">DOU1</label><input name="__checkbox_edicao.jornal" value="515,600,601"></form>';
const entry = (code, pages = 1, extra = '') => `<tr><td><a onclick="redirecionaSelect('../jsp/visualiza/index.jsp?jornal=${code}&amp;pagina=1&amp;data=24/11/2026&amp;totalArquivos=${pages}')">DOU - Seção 1${extra ? ' - Edição Extra '+extra : ''}</a></td><td>220</td><td>24/11/2026</td><td>${pages}</td></tr>`;
const html = text => new Response(text, { headers: { 'content-type': 'text/html' } });
function pdf(code,lines) {
 const text = `Documento ficticio SUS. codigo ${code}`, stream = lines ? lines.map(([y,value])=>`BT /F1 10 Tf 40 ${792-y} Td (${value.replace(/[\\()]/g,'\\$&')}) Tj ET\n`).join('') : `BT /F1 12 Tf 60 720 Td (${text}) Tj ET\n`;
 const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`];
 let body='%PDF-1.4\n';const offsets=[];objects.forEach((o,n)=>{offsets.push(Buffer.byteLength(body));body+=`${n+1} 0 obj ${o} endobj\n`;}); const offset=Buffer.byteLength(body);
 body+=`xref\n0 6\n0000000000 65535 f \n${offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${offset}\n%%EOF\n`;return Buffer.from(body);
}
function fixture({ failPage, extraB = false, wrongCode = false } = {}) {
 const calls=[];
 const fetcher=async (input,init={})=>{
  const u=new URL(input);calls.push(u.pathname+u.search);
  assert.equal(init.redirect,'error');
  if(u.pathname.endsWith('start.action')) return html(form);
  if(u.pathname.endsWith('jornalList.action')) { const body=new URLSearchParams(init.body); assert.equal(body.get('edicao.dtInicio'),'24/11');assert.equal(body.get('edicao.ano'),'2026');assert.equal(body.get('edicao.jornal'),'515,600,601');return html('<table>'+entry(515,3)+entry(600,1,'A')+(extraB?entry(601,1,'B'):'')+'</table>'); }
  assert.equal(u.pathname,'/imprensa/servlet/INPDFViewer');
  const page=Number(u.searchParams.get('pagina')),code=u.searchParams.get('jornal');
  if(page===failPage&&code==='515') return new Response('',{status:503});
  const printed=wrongCode?'05152026112500001':code.padStart(4,'0')+'20261124'+String(page).padStart(5,'0');
  return new Response(pdf(printed),{headers:{'content-type':'application/pdf'}});
 };
 return {fetcher,calls};
}
test('catálogo certificado independe do www.in.gov.br, inclui extras e conserva páginas além do lote',async()=>{
 let checkpoint;const pages=new Set(),f=fixture();
 for(let n=0;n<5;n++){
  const r=await collectDouCertifiedEvidence({now,days:[date],checkpoint},f.fetcher,{maxPages:1});checkpoint=r.checkpoint;
  for(const doc of r.documents.filter(d=>d.kind==='edition-page'))pages.add(doc.metadata.journalCode+':'+doc.metadata.page);
  assert.equal(r.events.length,0,'página de edição não é ato com identidade oficial reconciliada');
 }
 assert.deepEqual([...pages].sort(),['515:1','515:2','515:3','600:1']);
 assert.ok(f.calls.every(u=>!u.includes('www.in.gov.br')));
});
test('falha de uma página não bloqueia a seguinte e retoma mesmo se a edição sai do catálogo',async()=>{
 let checkpoint;const first=fixture({failPage:1});
 const a=await collectDouCertifiedEvidence({now,days:[date]},first.fetcher,{maxPages:4});checkpoint=a.checkpoint;
 assert.ok(a.documents.some(d=>d.metadata.page===2));
 const fixed=fixture();const b=await collectDouCertifiedEvidence({now,days:[],checkpoint},fixed.fetcher,{maxPages:4});
 assert.ok(b.documents.some(d=>d.metadata.journalCode==='515'&&d.metadata.page===1));
});
test('PDF de outro dia é retido, e extra B nova não recebe hora artificial nem gera ocorrência',async()=>{
 const wrong=await collectDouCertifiedEvidence({now,days:[date]},fixture({wrongCode:true}).fetcher,{maxPages:1});
 assert.equal(wrong.documents.filter(d=>d.kind==='edition-page').length,0);
 assert.match(wrong.warning,/identidade|código/i);
 const a=await collectDouCertifiedEvidence({now,days:[date]},fixture().fetcher,{maxPages:5});
 const b=await collectDouCertifiedEvidence({now,days:[date],checkpoint:a.checkpoint},fixture({extraB:true}).fetcher,{maxPages:5});
 assert.ok(b.documents.some(d=>d.metadata.edition==='220-B'));
 const evaluated=evaluateSourceResponse({sourceId:'dou',priorState:{baselineAt:'2026-11-24T10:00:00Z',interestRevision:'r'},interestRevision:'r',expressions:['SUS'],result:{status:'partial',events:b.events,documents:b.documents,warning:b.warning},now,knownEventIds:new Set()});
 assert.equal(evaluated.occurrences.length,0);
 assert.equal(evaluated.documents.length,b.documents.length);
});
test('catálogo com paginação não interpretada ou checkpoint corrupto não vira resultado vazio confirmado',async()=>{
 const f=fixture();const r=await collectDouCertifiedEvidence({now,days:[date]},async(u,i)=>String(u).includes('jornalList.action')?html('<table>'+entry(515)+'</table><a href="jornalList.action?d-12-p=2">Próxima</a>'):f.fetcher(u,i));
 assert.match(r.warning,/pagina|continua/i);
 await assert.rejects(collectDouCertifiedEvidence({now,days:[],checkpoint:'corrompido'},f.fetcher),/checkpoint/i);
});

test('muitas páginas falhas e catálogos antigos não bloqueiam páginas novas nem a consulta atual',async()=>{
 const checkpoint=JSON.stringify({version:1,actExtractionVersion:1,pendingCatalogDays:[],editions:[{date,code:'515',edition:'220',section:'do1',pages:100,nextPage:40,retries:Array.from({length:35},(_,n)=>n+1)}]});
 const f=fixture();const r=await collectDouCertifiedEvidence({now,days:[],checkpoint},async(u,i)=>new URL(u).pathname.includes('INPDFViewer')&&Number(new URL(u).searchParams.get('pagina'))<40?new Response('',{status:503}):f.fetcher(u,i),{maxPages:4});
 assert.ok(r.documents.some(d=>d.metadata.page===40));
 const old=JSON.stringify({version:1,pendingCatalogDays:['2026-11-20','2026-11-21'],editions:[]});
 const queried=[];
 await collectDouCertifiedEvidence({now,days:[date],checkpoint:old},async(u,i)=>{if(String(u).includes('jornalList.action'))queried.push(new URLSearchParams(i.body).get('edicao.dtInicio'));return f.fetcher(u,i);},{maxPages:1});
 assert.equal(queried[0],'24/11');
});

test('HTML de manutenção não é preservado como catálogo oficial validado',async()=>{
 const f=fixture();const r=await collectDouCertifiedEvidence({now,days:[date]},async(u,i)=>String(u).includes('jornalList.action')?html('<h1>Manutenção temporária</h1>'):f.fetcher(u,i));
 assert.equal(r.documents.length,0);
 assert.ok(JSON.parse(r.checkpoint).pendingCatalogDays.includes(date));
});

test('ato individual em PDF oficial usa identidade derivada, com evidência de página e hora não inventada',async()=>{
 const f=fixture(),lines=[[60,'Ministerio da Saude'],[80,'GABINETE DO MINISTRO'],[100,'PORTARIA GM/MS N. 12515, DE 19 DE NOVEMBRO DE 2026'],[120,'Altera criterios de financiamento do Sistema Unico de Saude e seus estabelecimentos.'],[140,'O MINISTRO DE ESTADO DA SAUDE resolve:'],[160,'Art. 1 O SUS aplica criterios de financiamento e orcamento em todos os estabelecimentos de acordo com esta norma federal.'],[770,'Documento assinado digitalmente. codigo 05152026112400001']];
 const result=await collectDouCertifiedEvidence({now,days:[date]},async(u,i)=>new URL(u).pathname.includes('INPDFViewer')?new Response(pdf('',lines),{headers:{'content-type':'application/pdf'}}):f.fetcher(u,i),{maxPages:1});
 assert.equal(result.events.length,1,result.warning);const event=result.events[0];assert.match(event.sourceEventId,/^derived:[a-f0-9]{64}$/);
 assert.equal(event.occurredOn,date);assert.equal(event.occurredAt,undefined);assert.equal(event.publishedAfter,undefined);
 assert.equal(event.rawPayload.page,1);assert.equal(event.evidence.contentSha256,result.documents.find(d=>d.kind==='edition-page').contentSha256);
 assert.equal(event.rawPayload.documentId,result.documents.find(d=>d.kind==='edition-page').id);
 assert.equal(event.rawPayload.identity.method,'derived-official-fields-v1');
 assert.ok(JSON.parse(result.checkpoint).editions[0].actPendingPages.includes(1));
});

test('continuação adjacente conserva identidade e páginas de prova sem absorver o ato seguinte',async()=>{
 const calls=[];
 const pageLines={
  1:[[60,'Ministerio da Saude'],[80,'GABINETE DO MINISTRO'],[100,'PORTARIA GM/MS N. 12515, DE 19 DE NOVEMBRO DE 2026'],[120,'Altera criterios do Sistema Unico de Saude e o financiamento federal.'],[140,'O MINISTRO DE ESTADO DA SAUDE resolve:'],[160,'Art. 1 O SUS aplica os criterios desta portaria.'],[770,'Documento assinado digitalmente. codigo 05152026112400001']],
  2:[[60,'Ministerio da Saude'],[80,'GABINETE DO MINISTRO'],[100,'Art. 2 A execucao observara o financiamento federal do SUS.'],[120,'Art. 3 O acompanhamento cabe a unidade competente.'],[150,'PORTARIA GM/MS N. 12516, DE 19 DE NOVEMBRO DE 2026'],[170,'Altera criterios de habilitacao de unidades do SUS.'],[190,'O MINISTRO DE ESTADO DA SAUDE resolve:'],[210,'Art. 1 O SUS aplica regra distinta de habilitacao.'],[770,'Documento assinado digitalmente. codigo 05152026112400002']],
 };
 const fetcher=async(input,init={})=>{const u=new URL(input);calls.push(u.pathname+u.search);if(u.pathname.endsWith('start.action'))return html(form);if(u.pathname.endsWith('jornalList.action'))return html('<table>'+entry(515,2)+'</table>');const page=Number(u.searchParams.get('pagina')),code='051520261124'+String(page).padStart(5,'0');return new Response(pdf(code,pageLines[page]),{headers:{'content-type':'application/pdf'}})};
 const firstBatch=await collectDouCertifiedEvidence({now,days:[date]},fetcher,{maxPages:1});
 assert.equal(firstBatch.events.length,1);assert.equal(firstBatch.events[0].rawPayload.complete,false);
 assert.equal(JSON.parse(firstBatch.checkpoint).continuations.length,1);
 const corrupt=JSON.parse(firstBatch.checkpoint);corrupt.continuations[0].page++;
 const callCount=calls.length;await assert.rejects(collectDouCertifiedEvidence({now,days:[date],checkpoint:JSON.stringify(corrupt)},fetcher),/checkpoint/i);assert.equal(calls.length,callCount);
 const result=await collectDouCertifiedEvidence({now,days:[date],checkpoint:firstBatch.checkpoint},fetcher,{maxPages:1});
 const first=result.events.find(x=>x.rawPayload.identity.number==='12515'),second=result.events.find(x=>x.rawPayload.identity.number==='12516');
 assert.ok(first,result.warning);assert.ok(second,result.warning);assert.notEqual(first.sourceEventId,second.sourceEventId);
 assert.match(first.body,/Art\. 2/);assert.match(first.body,/Art\. 3/);assert.doesNotMatch(first.body,/12516|habilitacao/);
 assert.equal(first.rawPayload.complete,true);assert.deepEqual(first.rawPayload.continuationPages.map(x=>x.page),[1,2]);
 assert.equal(first.rawPayload.identity.number,'12515');assert.equal(first.rawPayload.hierarchyList[0],'Ministerio da Saude');
 assert.ok(firstBatch.documents.some(d=>d.metadata.page===1));assert.ok(result.documents.some(d=>d.metadata.page===2));
 assert.ok(calls.some(x=>x.includes('pagina=1'))&&calls.some(x=>x.includes('pagina=2')));
});

test('checkpoint de páginas arquivadas antes da identidade aprovada é relido uma vez para extrair atos',async()=>{
 const checkpoint=JSON.stringify({version:1,pendingCatalogDays:[],editions:[{date,code:'515',edition:'220',section:'do1',pages:3,nextPage:4,retries:[]}]});
 const r=await collectDouCertifiedEvidence({now,days:[],checkpoint},fixture().fetcher,{maxPages:1});
 assert.ok(r.documents.some(d=>d.metadata.page===1));assert.equal(JSON.parse(r.checkpoint).actExtractionVersion,1);
 const again=await collectDouCertifiedEvidence({now,days:[],checkpoint:r.checkpoint},fixture().fetcher,{maxPages:1});
 assert.ok(again.documents.some(d=>d.metadata.page===2));
});

test('checkpoint certificado com número de extra incompatível é recusado antes de ler o PDF',async()=>{
 let calls=0;
 const checkpoint=JSON.stringify({version:1,pendingCatalogDays:[],editions:[{date,code:'600',edition:'220',section:'do1e',pages:1,nextPage:1,retries:[]}]});
 await assert.rejects(collectDouCertifiedEvidence({now,days:[],checkpoint},async()=>{calls++;return html('');}),/checkpoint/i);assert.equal(calls,0);
});
