const { test }=require('node:test'),assert=require('node:assert/strict');
const { buildDouActIdentity }=require('../lib/legislative-monitor-dou-identity');
const publication={title:'PORTARIA GM/MS Nº 12.515, DE 19 DE NOVEMBRO DE 2026',date:'2026-11-23',edition:'219',section:'do1',hierarchy:['Ministério da Saúde','Gabinete do Ministro']};
test('identidade derivada usa dados oficiais, separada de IDs nativos e hash do corpo',()=>{
 const a=buildDouActIdentity(publication),b=buildDouActIdentity({...publication,title:'Portaria GM/MS nº 12515, de 19 de novembro de 2026',nativeId:'outro',body:'revisão'});
 assert.equal(a.id,b.id);assert.equal(a.method,'derived-official-fields-v1');assert.equal(a.number,'12515');assert.equal(a.actDate,'2026-11-19');
 assert.equal(buildDouActIdentity({...publication,edition:219}).id,a.id);
 assert.equal(buildDouActIdentity({...publication,edition:'0219'}).id,a.id);
 assert.equal(buildDouActIdentity({...publication,edition:'0'}),undefined);
});

test('notações oficiais usuais de número e ponto final não duplicam a identidade',()=>{
 const expected=buildDouActIdentity(publication).id;
 for(const title of [publication.title+'.',publication.title.replace('Nº','N.º'),publication.title.replace('Nº','N.°'),publication.title.replace('Nº','N.o')]) assert.equal(buildDouActIdentity({...publication,title})?.id,expected,title);
});
test('edição extra, órgão e número distinguem publicações e datas civis não inventam horas',()=>{
 const a=buildDouActIdentity(publication);
 assert.notEqual(a.id,buildDouActIdentity({...publication,section:'do1e',edition:'219-B'}).id);
 assert.notEqual(a.id,buildDouActIdentity({...publication,title:publication.title.replace('12.515','12.516')}).id);
 assert.equal(a.occurredAt,undefined);
 assert.equal(buildDouActIdentity({...publication,section:'do1e',edition:'219'}),undefined);
 assert.equal(buildDouActIdentity({...publication,section:'DO1_EXTRA_A',edition:'219-B'}),undefined);
});
test('portaria sem série exige unidade emissora explícita e metadados inválidos não recebem identidade',()=>{
 assert.equal(buildDouActIdentity({...publication,title:publication.title.replace(' GM/MS',''),hierarchy:['Ministério da Saúde']}),undefined);
 assert.equal(buildDouActIdentity({...publication,hierarchy:['Ministério do Planejamento e Orçamento','Gabinete do Ministro']}),undefined,'série MS não pode ser atribuída a outro ministério');
 assert.ok(buildDouActIdentity({...publication,title:publication.title.replace(' GM/MS','')}));
 for(const change of [{date:'2026-02-30'},{title:'Portaria de orçamento sem número'},{hierarchy:['Empresa particular']},{edition:'219-B'},{title:publication.title.replace('19 DE NOVEMBRO','30 DE FEVEREIRO')}]) assert.equal(buildDouActIdentity({...publication,...change}),undefined);
});

test('representações do mesmo ato conservam texto e prova de ambos os formatos sem cruzar frases',()=>{
 const {consolidateDouRepresentations}=require('../lib/legislative-monitor-dou-identity'),{matchExpressions}=require('../lib/legislative-monitor-core');
 const base={sourceEventId:'derived:test',subjectId:'derived:test',kind:'publication',title:'Portaria',occurredOn:'2026-11-23'};
 const html={...base,url:'https://www.in.gov.br/web/dou/-/ato-123',content:'O SUS aplica a saúde',rawPayload:{nativePortalId:'123'},evidence:{sourceUrl:'https://www.in.gov.br/web/dou/-/ato-123',rawContentBase64:Buffer.from('<html>fictício</html>').toString('base64')}};
 const pdf={...base,url:'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer',body:'mental. Recursos de orçamento.',rawPayload:{documentId:'f'.repeat(64)},evidence:{contentSha256:'a'.repeat(64)}};
 const [act]=consolidateDouRepresentations([pdf,html]);assert.equal(consolidateDouRepresentations([pdf,html]).length,1);
 assert.match(act.body,/SUS/);assert.match(act.body,/orçamento/);assert.equal(act.rawPayload.nativePortalId,'123');assert.equal(act.rawPayload.representations.length,2);
 assert.ok(act.rawPayload.representations.some(r=>r.payload.documentId==='f'.repeat(64)));assert.ok(act.evidence.rawContentBase64);
 assert.deepEqual(matchExpressions(['saúde mental'],[act.body]),[]);
});
