const {test}=require('node:test'),assert=require('node:assert/strict');
const {amendmentQuestion}=require('../lib/whatsapp-amendments');
const {parseQuery}=require('../lib/whatsapp-query');
const {amendmentExecutionData:select,renderAmendmentExecution:render,enrichExecutionDocument}=require('../lib/whatsapp-amendment-execution');
const q={module:'emendas',execution:'paid'};
const code='202643600012', ne='123456000012026NE000001',ob='123456000012026OB000002';
const make=rows=>({records:[{source:'transparencia',year:2026,status:'ok',records:rows.map(r=>({amendment:code,...r}))}]});
test('natural payment/commitment intents and identifiers; no mandatory year',()=>{
 for(const text of ['quais emendas estão com pagamento registrado','quais emendas foram pagas','quanto caiu de pagamento da emenda'])assert.equal(amendmentQuestion(text,null).execution,'paid');
 assert.equal(amendmentQuestion('Quais emendas foram empenhadas?',null).execution,'committed');
 assert.equal(amendmentQuestion('Depois do empenho saiu pagamento?',null).execution,'afterCommitment');
 assert.equal(amendmentQuestion('Quais emendas empenhadas ainda não tiveram pagamento?',null).execution,'awaitingPayment');
 assert.equal(amendmentQuestion('Consulta '+ne,null).documentCode,ne);
 assert.equal(amendmentQuestion('2026NE000001',null).documentCode,'2026NE000001');
 assert.equal(amendmentQuestion(code,null).id,code);
 assert.deepEqual(amendmentQuestion('quais emendas têm pagamento registrado',{module:'emendas',id:code,year:2024}),q);
 assert.equal(parseQuery(JSON.stringify({...q,documentCode:ne}),['emendas']).documentCode,ne);
 assert.equal(parseQuery(JSON.stringify({...q,documentCode:ne}),['pagamentos']),null);
});
test('paid consolidated and payment documents counted once; budgets and cancelled documents excluded',()=>{
 const data=make([{id:'emenda-'+code,amount:100,detail:'Empenhado: 200,00; restos pagos: 0,00.'},{documentCode:ob,payment:true,date:'04/11/2026',amount:null},{amendment:'202643600013',budgetAmount:1000,amount:1000},{amendment:'202643600014',documentCode:ob,status:'Pagamento cancelado',payment:true}]);
 const result=select(data,q);assert.equal(result.matched,1);assert.equal(result.records[0].totals[0].paid,100);assert.match(render(result),/100,00/);assert.doesNotMatch(render(result),/1.000,00/);
});
test('source totals are not summed and errored snapshots never become current evidence',()=>{
 const data=make([{id:'emenda-'+code,amount:100}]);data.records.push({source:'coletivas',year:2026,status:'ok',records:[{amendment:code,paid:90}]},{source:'siop',year:2025,status:'error',records:[{amendment:'202543600001',paid:1000}]});
 const out=select(data,q);assert.equal(out.matched,1);assert.match(render(out),/Cobertura parcial/);assert.match(render(out),/90,00/);assert.doesNotMatch(render(out),/190,00|1.000,00/);
});
test('exact document suffix preserves ambiguity; no global lookup on absent or ambiguous document',async()=>{
 const data=make([{documentCode:ne,status:'Empenho',date:'01/11/2026'},{documentCode:'999999000012026NE000001',status:'Empenho'}]);
 const out=select(data,{module:'emendas',documentCode:'2026NE000001'});assert.equal(out.records[0].documents.length,2);
 await enrichExecutionDocument(data,{module:'emendas',documentCode:'2026NE000001'},{portalKey:'not-used'});assert.equal(data.documentDetailUnavailable,undefined);
 await enrichExecutionDocument(data,{module:'emendas',documentCode:'2026OB999999'},{portalKey:'not-used'});assert.equal(data.documentDetailUnavailable,undefined);
});
test('payment after commitment uses official dates and does not claim NE-to-OB settlement',()=>{
 const data=make([{documentCode:ne,status:'Empenho',date:'01/11/2026'},{documentCode:ob,status:'Pagamento',payment:true,date:'04/11/2026'}]);
 const out=select(data,{module:'emendas',execution:'afterCommitment'});assert.equal(out.matched,1);assert.match(render(out),/não comprovam que uma OB liquida/);
 data.records[0].records[1].date='31/10/2026';assert.equal(select(data,{module:'emendas',execution:'afterCommitment'}).matched,0);
});
test('missing paid data is unknown, not zero; document value never equals amendment total',()=>{
 const data=make([{committed:100},{documentCode:ne,status:'Empenho'}]);assert.equal(select(data,{module:'emendas',execution:'awaitingPayment'}).matched,0);
 data.records[0].records.push({amendment:code,id:'emenda-'+code,amount:0,detail:'Empenhado: 100,00; restos pagos: 0,00.'});assert.equal(select(data,{module:'emendas',execution:'awaitingPayment'}).matched,1);
 assert.match(render(select(data,{module:'emendas',documentCode:ne})),/valor do documento: não informado/);
});
test('negative, partial and complete filters preserve meaning and conversation year',()=>{
 const cases={uncommitted:['as não empenhadas','quais emendas não foram empenhadas','emendas sem empenho'],unpaid:['as não pagas','emendas sem pagamento'],partialPayment:['pagas parcialmente','emendas com pagamento parcial'],fullPayment:['pagas completas','emendas pagas integralmente','emendas totalmente pagas'],incompletePayment:['emendas não pagas integralmente','as não pagas completas','emendas não foram integralmente pagas','emendas não totalmente pagas']};
 for(const [stage,phrases] of Object.entries(cases))for(const text of phrases){const result=amendmentQuestion(text,{module:'emendas',year:2023});assert.equal(result.execution,stage,text);assert.ok(parseQuery(JSON.stringify(result),['emendas']));}
 assert.equal(amendmentQuestion('as não empenhadas',{module:'emendas',year:2023}).year,2023);
});
test('classifies only comparable totals, never document amounts, missing fields or contradictions',()=>{
 const consolidated=(n,committed,paid,extra={})=>({amendment:'2026436000'+n,id:'emenda-2026436000'+n,committed,paid,remainsPaid:0,...extra});
 const data=make([consolidated('01',0,0),consolidated('02',100,0),consolidated('03',100,30),consolidated('04',100,100),consolidated('05',100,undefined),consolidated('06',100,120),{amendment:'202643600007',documentCode:ob,payment:true,amount:100,committed:100,paid:100},consolidated('08',100,50),consolidated('08',100,100)]);
 for(const [execution,expected] of Object.entries({uncommitted:1,unpaid:2,partialPayment:1,fullPayment:1,incompletePayment:3})){const out=select(data,{module:'emendas',execution});assert.equal(out.matched,expected,execution);assert.equal(out.unclassified,execution==='uncommitted'?0:4);if(execution!=='uncommitted')assert.match(render(out),/não foi tratado como zero/);}
});
test('positive execution contradicts an alleged zero; error snapshots cannot prove negative',()=>{
 const data=make([{id:'emenda-'+code,committed:0,paid:0},{documentCode:ne,status:'Empenho'}]);
 assert.equal(select(data,{module:'emendas',execution:'uncommitted'}).matched,0);
 data.records[0].status='error';assert.equal(select(data,{module:'emendas',execution:'uncommitted'}).matched,0);
});
test('restos paid settle the same consolidated commitment; missing RAP stays unknown',()=>{
 const data=make([{id:'emenda-'+code,committed:3200000,paid:2000000,remainsPaid:1200000}]);
 assert.equal(select(data,{module:'emendas',execution:'fullPayment'}).matched,1);
 assert.equal(select(data,{module:'emendas',execution:'partialPayment'}).matched,0);
 data.records[0].records[0].remainsPaid=1000000;
 assert.equal(select(data,{module:'emendas',execution:'partialPayment'}).matched,1);
 delete data.records[0].records[0].remainsPaid;
 assert.equal(select(data,{module:'emendas',execution:'partialPayment'}).matched,0);
 assert.equal(select(data,{module:'emendas',execution:'fullPayment'}).unclassified,1);
});
test('explicit SIOP zero needs complete snapshot and no contrary positive evidence',()=>{
 const data={records:[{source:'siop',year:2026,status:'ok',records:[{amendment:code,committed:0},{amendment:code,committed:0}]}]};
 assert.equal(select(data,{module:'emendas',execution:'uncommitted'}).matched,1);
 data.records[0].status='partial';assert.equal(select(data,{module:'emendas',execution:'uncommitted'}).matched,0);
 data.records[0].status='ok';data.records[0].records[1].committed=10;assert.equal(select(data,{module:'emendas',execution:'uncommitted'}).matched,0);
});
test('missing author catalog is distinguished from upstream outage for 2023',()=>{
 const {amendmentOverview}=require('../lib/whatsapp-amendments');
 const text=amendmentOverview({records:[{year:2023,source:'siop',status:'error',message:'Código do autor não confirmado na LOA',records:[]}]},{module:'emendas',year:2023});
 assert.match(text,/não chegaram a ser consultadas/);assert.doesNotMatch(text,/Nenhuma emenda identificada/);
});
test('total payment and total absence of payment are opposite intents',()=>{
 for(const text of ['emendas pagas total','pagamento total das emendas'])assert.equal(amendmentQuestion(text,null).execution,'fullPayment');
 for(const text of ['emendas totalmente nao pagas','emendas completamente sem pagamento','emendas com zero pagamento','emendas nao pagas nem parcialmente'])assert.equal(amendmentQuestion(text,null).execution,'unpaid');
 assert.equal(amendmentQuestion('emendas nao pagas total',null).execution,'incompletePayment');
 assert.equal(amendmentQuestion('qual o valor total pago das emendas',null).execution,'paid');
});

test('conversation retains year/type and switches positive/negative commitment explicitly',()=>{
 let previous={module:'emendas',year:2024};
 previous=amendmentQuestion('Individual',previous);assert.equal(previous.rp,'RP6');assert.equal(previous.year,2024);
 previous=amendmentQuestion('quais foram empenhadas?',previous);assert.equal(previous.execution,'committed');assert.equal(previous.year,2024);
 previous=amendmentQuestion('e quais nao foram empenhadas?',previous);assert.equal(previous.execution,'uncommitted');assert.equal(previous.year,2024);assert.equal(previous.rp,'RP6');
 previous=amendmentQuestion('2024 as que foram empenhadas',previous);assert.equal(previous.execution,'committed');assert.equal(previous.year,2024);
 previous=amendmentQuestion('quero todas emendas individuais de 2024',previous);assert.equal(previous.execution,undefined);assert.equal(previous.year,2024);
 assert.equal(amendmentQuestion('emendas de todos os anos',previous).year,undefined);
});
test('official SIOP aggregate explains remanejadas, without inventing zeros for absent data',async()=>{
 const {enrichBudgetExecution}=require('../lib/whatsapp-amendment-execution');
 const zero='202443600003',positive='202443600001',unknown='202443600004';
 const data={records:[{source:'siop',status:'ok',year:2024,records:[zero,positive,unknown].map(amendment=>({amendment,year:2024,rp:'RP6',committed:null}))},{source:'transparencia',status:'ok',year:2024,records:[{amendment:positive,year:2024,rp:'RP6',committed:100}]}]};
 const query={module:'emendas',year:2024,rp:'RP6',execution:'uncommitted'};
 await enrichBudgetExecution(data,query,{},async()=>({situations:new Map([[zero,{committed:0,budgetAmount:0}]]),reallocations:new Map([[zero,[{requestId:'1',date:'2024-01-01',destinations:[positive]}]]])}));
 const out=select(data,query);assert.equal(out.matched,1);assert.equal(out.records[0].reallocated,true);
 assert.deepEqual(out.accounting,{total:3,committed:1,uncommitted:1,reallocated:1,unknown:1});assert.match(render(out),/recursos remanejados/);
 data.records[1].records.push({amendment:zero,year:2024,rp:'RP6',committed:10});assert.equal(select(data,query).matched,0);
 const failed={records:[{source:'siop',status:'ok',year:2024,records:[{amendment:zero,year:2024,rp:'RP6'}]}]};
 await enrichBudgetExecution(failed,query,{},async()=>{throw Error('timeout')});assert.equal(select(failed,query).matched,0);assert.equal(select(failed,query).accounting.unknown,1);assert.match(render(select(failed,query)),/indisponível em 2024/);
});
