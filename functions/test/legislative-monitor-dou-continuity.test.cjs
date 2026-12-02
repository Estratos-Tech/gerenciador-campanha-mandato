const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildDouActIdentity}=require('../lib/legislative-monitor-dou-identity');
const {beginDouActContinuation,advanceDouActContinuation}=require('../lib/legislative-monitor-dou-continuity');
const identity=buildDouActIdentity({title:'PORTARIA GM/MS Nº 12.515, DE 19 DE NOVEMBRO DE 2026',date:'2026-11-23',edition:'219',section:'do1',hierarchy:['Ministério da Saúde','Gabinete do Ministro']});
const act={sourceEventId:identity.id,subjectId:identity.id,kind:'publication',title:'Portaria 12.515',url:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer',summary:'Altera critérios.',body:'Art. 1º Texto inicial.',occurredOn:'2026-11-23',rawPayload:{identity,hierarchyList:['Ministério da Saúde','Gabinete do Ministro'],page:149,columnIndex:0,columnCount:1,complete:false,bounds:{top:100,bottom:790},documentId:'a'.repeat(64)},evidence:{sourceUrl:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer',capturedAt:'2026-11-24T15:00:00Z',contentSha256:'b'.repeat(64),contentType:'application/pdf'}};
const previous={event:act,date:'2026-11-23',edition:'219',section:'do1',journalCode:'515',page:149,columnIndex:0,columnCount:1,pageHeight:800,printedPageVerified:true,pages:[{page:149,documentId:'a'.repeat(64),contentSha256:'b'.repeat(64),sourceUrl:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer'}]};
const previousColumn=(columnIndex,columnCount)=>({...previous,columnIndex,columnCount,event:{...act,rawPayload:{...act.rawPayload,columnIndex,columnCount}}});
const next=(overrides={})=>({date:'2026-11-23',edition:'219',section:'do1',journalCode:'515',page:150,columnIndex:0,columnCount:1,pageHeight:800,printedPageVerified:true,documentId:'c'.repeat(64),contentSha256:'d'.repeat(64),sourceUrl:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?page=150',leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'Art. 2º Continuação oficial.',endsAt:'page-end'},...overrides});
test('só inicia retomada para ato identificado e evidência de página certificada',()=>{
 const pending=beginDouActContinuation(act,{date:'2026-11-23',edition:'219',section:'do1',journalCode:'515',page:149,columnIndex:0,columnCount:1,pageHeight:800,printedPageVerified:true,documentId:'a'.repeat(64),contentSha256:'b'.repeat(64),sourceUrl:act.url});
 assert.ok(pending);assert.equal(pending.event.sourceEventId,identity.id);assert.equal(pending.pages[0].page,149);
 assert.equal(beginDouActContinuation({...act,sourceEventId:'wrong'},{date:'2026-11-23',edition:'219',section:'do1',journalCode:'515',page:149,columnIndex:0,columnCount:1,pageHeight:800,printedPageVerified:true,documentId:'a'.repeat(64),contentSha256:'b'.repeat(64),sourceUrl:act.url}),undefined);
});
test('continua ato somente na página física seguinte com contexto e coluna compatíveis',()=>{
 const result=advanceDouActContinuation(previous,next());assert.equal(result.status,'linked');
 assert.equal(result.pending.event.sourceEventId,identity.id);assert.equal(result.pending.event.body,'Art. 1º Texto inicial.\nArt. 2º Continuação oficial.');
 assert.equal(result.pending.event.rawPayload.complete,false);assert.equal(result.pending.pages.length,2);
 assert.equal(result.pending.event.rawPayload.hierarchyList[0],'Ministério da Saúde');
});
test('fronteira explícita de novo ato sem sequência mantém a continuidade parcial',()=>{
 const result=advanceDouActContinuation(previous,next({leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'',endsAt:'new-act'}}));
 assert.equal(result.status,'unlinked');assert.equal(result.event,undefined);
});
test('título ou troca de emissor sem segmento sequencial não fecha o ato anterior',()=>{
 const newAct=advanceDouActContinuation(previous,next({leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'',endsAt:'new-act'}}));
 const newIssuer=advanceDouActContinuation(previous,next({leading:{startY:90,root:'Ministério da Educação',office:'Gabinete do Ministro',text:'',endsAt:'new-issuer'}}));
 assert.equal(newAct.status,'unlinked');assert.equal(newIssuer.status,'unlinked');
});
test('ordem entre colunas não herda continuação do meio da página anterior',()=>{
 const middle=advanceDouActContinuation(previousColumn(0,2),next({columnIndex:0,columnCount:2}));
 const lastToFirst=advanceDouActContinuation(previousColumn(1,2),next({columnIndex:0,columnCount:2}));
 assert.equal(middle.status,'unlinked');assert.equal(lastToFirst.status,'linked');
});
test('página distante, outra coluna, edição, emissor, código ou artigo não permite herança',()=>{
 for(const change of [{page:152},{columnIndex:1},{edition:'220'},{date:'2026-11-24'},{journalCode:'600'},{printedPageVerified:false},{sourceUrl:'https://example.com/INPDFViewer'},{leading:{startY:90,root:'Ministério da Educação',office:'Gabinete do Ministro',text:'Texto alheio.',endsAt:'page-end'}},{leading:{startY:200,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'Texto tardio.',endsAt:'page-end'}},{leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'Art. 4º Não consecutivo.',endsAt:'page-end'}},{leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'Parágrafo iniciado sem número confirmado.',endsAt:'page-end'}}]){
  const result=advanceDouActContinuation(previous,next(change));assert.equal(result.status,'unlinked');assert.equal(result.event,undefined);
 }
});
test('limite de texto mantém a página parcial sem truncar a continuação',()=>{
 const long='x'.repeat(200_001),result=advanceDouActContinuation(previous,next({leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:long,endsAt:'page-end'}}));
 assert.equal(result.status,'unlinked');assert.equal(result.event,undefined);
});
test('fechamento com sequência comprovada preserva outros avisos de cobertura',()=>{
 const warnings=['Continuação oficial ainda pendente.','Cobertura parcial de anexos da edição.'];
 const result=advanceDouActContinuation({...previous,event:{...act,coverageWarnings:warnings}},next({leading:{startY:90,root:'Ministério da Saúde',office:'Gabinete do Ministro',text:'Art. 2º Continuação oficial.',endsAt:'new-act'}}));
 assert.equal(result.status,'closed');assert.equal(result.event.rawPayload.complete,true);
 assert.deepEqual(result.event.coverageWarnings,['Cobertura parcial de anexos da edição.']);
});
