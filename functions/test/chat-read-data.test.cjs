const {test}=require('node:test');const assert=require('node:assert/strict');
const {createChatDataReader}=require('../lib/chat-read-data');
const actor={uid:'u',tenantId:'a',scope:'1',modules:['agenda','pesquisa','emendas']};
test('leitura reutiliza filtros e não envia campos privados ao modelo',async()=>{
 const read=createChatDataReader({records:async()=>({records:[{title:'Evento sintético',startsAt:'2026-12-09T12:00:00Z',cpfCnpj:'PRIVATE'}],notice:'Origem testada'}),workspace:async()=>({name:'Gabinete sintético'}),research:()=>{throw Error('não esperado')},tracking:async()=>{throw Error('não esperado')}});
 const result=await read(actor,{id:'1',name:'consult_records',arguments:{module:'agenda',date:'2026-12-09'}},new AbortController().signal);
 assert.equal(result.data.records[0].title,'Evento sintético');assert.equal(result.data.records[0].cpfCnpj,undefined);assert.equal(result.data.records.length,1);
});
test('pesquisa nova é encerrada/descartada mesmo quando ainda há páginas e retorna parcial',async()=>{
 let closed=0,disposed=0,calls=0;
 const service={query:async()=>{calls++;return{rows:[{id:'1',title:'Oficial',text:'SUS',url:'https://www.camara.leg.br/x',date:'2026-12-09',coverageWarnings:[]}],canContinue:true,cursor:'opaque',warning:'Há páginas',status:'partial'}},close:async()=>{closed++},dispose:()=>{disposed++}};
 const read=createChatDataReader({records:async()=>{throw Error('legado não deve ser lido')},workspace:async()=>({}),research:()=>service,tracking:async()=>({})},{maxBatches:1});
 const r=await read(actor,{id:'1',name:'search_official_sources',arguments:{sourceId:'camara',terms:['SUS'],start:'2026-12-09',end:'2026-12-09'}},new AbortController().signal);
 assert.equal(r.status,'partial');assert.equal(calls,1);assert.equal(closed,1);assert.equal(disposed,1);assert.match(r.warnings.join(' '),/período|recorte/);assert.equal(JSON.stringify(r).includes('opaque'),false);
});
test('cancelar interrompe a primeira coleta antes de existir cursor retornado',async()=>{
 const controller=new AbortController();let queryId,closedId;
 const service={query:async(_owner,input)=>{queryId=input.queryId;controller.abort();await new Promise(r=>setImmediate(r));if(closedId===queryId)throw Error('cancelled');return {rows:[],canContinue:false,status:'ok'};},close:async(_owner,id)=>{closedId=id},dispose:()=>{}};
 const read=createChatDataReader({records:async()=>({}),workspace:async()=>({}),tracking:async()=>({}),research:()=>service});
 await assert.rejects(read(actor,{id:'1',name:'search_official_sources',arguments:{sourceId:'camara',terms:['SUS'],start:'2026-12-09',end:'2026-12-09'}},controller.signal));
 assert.equal(typeof queryId,'string');assert.equal(closedId,queryId);
});
test('conteúdo grande é limitado com aviso e falha de fonte não vira vazio confirmado',async()=>{
 const deps={records:async()=>({records:Array.from({length:30},(_,i)=>({id:String(i),description:'x'.repeat(10000),title:'y'.repeat(10000),detail:'z'.repeat(10000)}))}),workspace:async()=>({}),tracking:async()=>({}),research:()=>{}};
 const read=createChatDataReader(deps);const call={id:'1',name:'consult_records',arguments:{module:'agenda'}};
 const r=await read(actor,call,new AbortController().signal);assert.equal(r.status,'partial');assert.ok(JSON.stringify(r.data).length<26000);assert.match(r.warnings.join(' '),/limitad/);
 deps.records=async()=>({records:[{source:'fonte sintética',status:'error',records:[]}]});
 const failed=await read(actor,call,new AbortController().signal);assert.notEqual(failed.status,'empty');
});

test('cadastro ou configuração ausente não confirma ausência de registros',async()=>{
 const read=createChatDataReader({records:async()=>({records:[],unavailable:true,notice:'Monitoramento ainda não configurado.'}),workspace:async()=>({}),tracking:async()=>({}),research:()=>{}});
 const r=await read(actor,{id:'1',name:'consult_records',arguments:{module:'emendas'}},new AbortController().signal);
 assert.equal(r.status,'unavailable');assert.equal(r.asOf,null);assert.match(r.warnings.join(' '),/configurado/);
});
