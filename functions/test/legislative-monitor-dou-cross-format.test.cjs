const {test}=require('node:test'),assert=require('node:assert/strict');
const {collectDouSource}=require('../lib/legislative-monitor-sources');
const {evaluateSourceResponse}=require('../lib/legislative-monitor-core');
const {extractDouPageActs}=require('../lib/legislative-monitor-dou-pdf');
const title='PORTARIA GM/MS Nº 12.515, DE 19 DE NOVEMBRO DE 2026';
const html=text=>new Response(text,{headers:{'content-type':'text/html'}});
test('mesmo ato no HTML e no PDF gera uma ocorrência, inclusive se o ID HTML e a página forem distintos',async()=>{
 const now='2026-11-24T15:00:00Z';
 const result=await collectDouSource({now,state:{baselineAt:'2026-11-23T10:00:00Z'}},async url=>{
  const u=new URL(url);if(u.pathname==='/leiturajornal'){
   const date=u.searchParams.get('data'),extra=u.searchParams.get('secao')==='do1e';
   const row={urlTitle:'portaria-normativa-123456789',title,pubName:'DO1',pubDate:date.replaceAll('-','/'),editionNumber:'219',numberPage:'150',artType:'Portaria',hierarchyList:['Ministério da Saúde','Gabinete do Ministro']};
   return html(`<script id="params">${JSON.stringify({dateUrl:date,section:extra?'DO1E':'DO1',typeNormDay:{DO1E:false},jsonArray:extra?[]:[row]})}</script>`);
  }
  return html(`<div class="texto-dou"><p class="identifica">${title}</p><p class="ementa">Altera critérios do SUS.</p><p>O MINISTRO DE ESTADO DA SAÚDE resolve:</p><p>Art. 1º Recursos do SUS.</p></div>`);
 });
 const original=result.events.find(x=>x.occurredOn==='2026-11-23');
 const item=(text,y)=>({text,y,x:50,width:500,height:10});
 const pdf=extractDouPageActs({width:600,height:800,items:[item('Ministério da Saúde',60),item('GABINETE DO MINISTRO',80),item(title,100),item('Altera critérios do SUS.',120),item('O MINISTRO DE ESTADO DA SAÚDE resolve:',140),item('Art. 1º Recursos do SUS.',160)]},{date:'2026-11-23',edition:'219',section:'do1',page:149,journalCode:'515'}).acts[0];
 assert.equal(original.sourceEventId,pdf.identity.id);assert.equal(original.rawPayload.nativePortalId,'123456789');
 const event={...original,occurredOn:'2026-11-24'},same={...event,url:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer',body:pdf.body};
 const evaluate=(events,knownEventIds=new Set())=>evaluateSourceResponse({sourceId:'dou',priorState:{baselineAt:'2026-11-23T10:00:00Z',interestRevision:'r'},interestRevision:'r',expressions:['SUS'],result:{status:'partial',events,warning:'Teste de cobertura parcial.'},now,knownEventIds});
 const first=evaluate([event,same]);assert.equal(first.occurrences.length,1);
 assert.equal(evaluate([same],new Set([first.occurrences[0].eventId])).occurrences.length,0);
});

test('título numerado divergente entre índice e corpo HTML não recebe identidade de outro ato',async()=>{
 const now='2026-11-23T15:00:00Z';
 const result=await collectDouSource({now},async url=>{
  const u=new URL(url);if(u.pathname==='/leiturajornal'){
   const date=u.searchParams.get('data'),extra=u.searchParams.get('secao')==='do1e';
   return html(`<script id="params">${JSON.stringify({dateUrl:date,section:extra?'DO1E':'DO1',typeNormDay:{DO1E:false},jsonArray:extra?[]:[{urlTitle:'portaria-12345',title,pubName:'DO1',pubDate:date.replaceAll('-','/'),editionNumber:'219',numberPage:'149',artType:'Portaria',hierarchyList:['Ministério da Saúde','Gabinete do Ministro']}]})}</script>`);
  }
  if(u.pathname.includes('/web/dou/-/'))return html(`<div class="texto-dou"><p class="identifica">${title.replace('12.515','12.516')}</p><p class="ementa">Altera critérios do SUS.</p><p>O SUS aplica esta norma.</p></div>`);
  return new Response('',{status:503});
 });
 assert.equal(result.events.length,0);assert.match(result.warning,/título|identidade/i);
});
