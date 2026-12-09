import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {fixtureWebConfig, mockAuthMetadata} from './fixtures/firebase-web-config.mjs';

const originalEnvironment={VITE_DEPLOY_ENVIRONMENT:process.env.VITE_DEPLOY_ENVIRONMENT,VITE_FIREBASE_CONFIG:process.env.VITE_FIREBASE_CONFIG};
const originalFetch=globalThis.fetch;
globalThis.fetch=mockAuthMetadata(fixtureWebConfig());
process.env.VITE_DEPLOY_ENVIRONMENT='homologacao';
process.env.VITE_FIREBASE_CONFIG=JSON.stringify(fixtureWebConfig());
const server=await createServer({configFile:'vite.firebase.config.ts',server:{middlewareMode:true,hmr:false}});
after(async()=>{
  await server.close();globalThis.fetch=originalFetch;
  for(const [key,value] of Object.entries(originalEnvironment)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
const {AmendmentAssistanceRequest}=await server.ssrLoadModule('/../app/amendment-assistance-state.ts');
const {AssistanceContent,AmendmentAssistance}=await server.ssrLoadModule('/../app/amendment-assistance.tsx');
const {AmendmentResultCard}=await server.ssrLoadModule('/../app/amendments-view.tsx');
const scope={tenantId:'tenant-a',year:2026,amendment:'202643600007',kind:'whatToDo'};
const assistance={text:'Conferir a evidência e1 <script>alert(1)</script>',generatedAt:'2026-11-20T12:00:00Z',sourceUpdatedAt:'2026-11-20T11:00:00Z',disclaimer:'IA sujeita à revisão humana. Não comprova crédito em conta.',evidenceIds:['e1'],evidence:[{evidenceId:'e1',source:'siop',id:'registro-1'}]};
const result=(status,extra={})=>({amendment:scope.amendment,kind:scope.kind,status,assistance:status==='ready'?assistance:null,...extra});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function buttons(element){if(!element||typeof element!=='object')return [];return [...(element.type==='button'?[element]:[]),...React.Children.toArray(element.props?.children).flatMap(buttons)];}
const content=(state,callbacks={})=>AssistanceContent({kind:'whatToDo',state,now:1000,onRead:()=>{},onGenerate:()=>{},...callbacks});

test('leitura inicial e reabertura recuperam persistido sem gerar; payload contém somente o contrato',async()=>{
  const calls=[];
  const invoke=async request=>{calls.push(request);return result('ready');};
  const first=new AmendmentAssistanceRequest({...scope,rows:[{secret:'não enviar'}]},invoke,()=>{});
  await first.run();assert.deepEqual(first.state.assistance,assistance);first.dispose();
  const reopened=new AmendmentAssistanceRequest(scope,invoke,()=>{});await reopened.run();
  assert.deepEqual(reopened.state.assistance,assistance);
  assert.equal(calls.length,2);
  for(const call of calls){
    assert.deepEqual(Object.keys(call).sort(),['tenantId','action','amendmentsAction','year','amendment','kind','clientRequestId'].sort());
    assert.equal(call.amendmentsAction,'assistanceGet');assert.equal(call.tenantId,scope.tenantId);
    assert.match(call.clientRequestId,/^[a-z0-9-]+$/i);
  }
  assert.notEqual(calls[0].clientRequestId,calls[1].clientRequestId);
});

test('botão explícito gera cada kind; clique repetido não duplica a requisição pendente',async()=>{
  for(const kind of ['whatToDo','queryLimits']){
    const calls=[],pending=deferred();
    const request=new AmendmentAssistanceRequest({...scope,kind},async payload=>{calls.push(payload);return calls.length===1?result('missing',{kind}):pending.promise;},()=>{});
    await request.run();assert.equal(calls.length,1);
    let generation;
    const view=AssistanceContent({kind,state:request.state,now:0,onRead:()=>request.run(),onGenerate:()=>{generation=request.run(true);}});
    const button=buttons(view).find(item=>item.props.children.join?.('').startsWith('Gerar'));
    assert.ok(button);button.props.onClick();button.props.onClick();
    assert.equal(calls.length,2);assert.equal(calls[1].amendmentsAction,'assistanceGenerate');assert.equal(calls[1].kind,kind);
    pending.resolve(result('ready',{kind}));await generation;await new Promise(resolve=>setImmediate(resolve));
    assert.equal(request.state.status,'ready');
  }
});

test('generating respeita retryAfterMs e retentativa consulta sem gerar automaticamente',async()=>{
  let now=1000;const calls=[];
  const request=new AmendmentAssistanceRequest(scope,async payload=>{calls.push(payload);return calls.length===1?result('generating',{retryAfterMs:5000}):result('ready');},()=>{},()=>now);
  await request.run();assert.equal(request.state.retryAt,6000);
  assert.ok(buttons(content(request.state)).every(button=>button.props.disabled));
  await request.run();await request.run(true);assert.equal(calls.length,1);
  now=6000;await request.run();assert.equal(calls.length,2);assert.equal(request.state.status,'ready');
  assert.ok(calls.every(call=>call.amendmentsAction==='assistanceGet'));
});

test('erro e obsolete não mantêm texto anterior nem geram por retentativa de leitura',async()=>{
  let count=0;const calls=[];
  const request=new AmendmentAssistanceRequest(scope,async payload=>{calls.push(payload);if(++count===1)throw new Error('Serviço indisponível');return result('obsolete',{assistance});},()=>{});
  await request.run();assert.equal(request.state.status,'error');
  assert.match(renderToStaticMarkup(content(request.state)),/role="alert"/);
  await request.run();assert.equal(request.state.status,'obsolete');assert.equal(request.state.assistance,null);
  assert.equal(buttons(content(request.state)).length,1);
  assert.ok(calls.every(call=>call.amendmentsAction==='assistanceGet'));
});

test('resposta com emenda ou kind incompatível não aparece na interface',async()=>{
  for(const extra of [{amendment:'202643600008'},{kind:'queryLimits'},{assistance:null}]){
    const request=new AmendmentAssistanceRequest(scope,async()=>result('ready',extra),()=>{});
    await request.run();assert.equal(request.state.status,'error');assert.equal(request.state.assistance,null);
  }
});

test('troca de tenant/ano/emenda/configuração/refresh remonta itens e descarta sucesso ou erro tardio',async()=>{
  const base={tenantId:scope.tenantId,year:scope.year,amendment:scope.amendment,scopeVersion:'config-1:refresh-1'};
  const keys=props=>AmendmentAssistance(props).props.children[1].map(item=>item.key);
  for(const patch of [{tenantId:'tenant-b'},{year:2025},{amendment:'202643600008'},{scopeVersion:'config-2:refresh-1'},{scopeVersion:'config-1:refresh-2'}]){
    assert.notDeepEqual(keys(base),keys({...base,...patch}));
    for(const failure of [false,true]){
      const pending=deferred(),published=[];
      const old=new AmendmentAssistanceRequest(scope,()=>pending.promise,state=>published.push(state));
      const task=old.run(true);old.dispose();const before=published.length;
      if(failure)pending.reject(new Error('Erro tardio'));else pending.resolve(result('ready'));
      await task;assert.equal(published.length,before);
      await old.run(true);assert.equal(published.length,before);
    }
  }
});

test('texto pronto, datas, evidências e disclaimer são exibidos como texto seguro',()=>{
  const html=renderToStaticMarkup(content({status:'ready',assistance,retryAt:0}));
  assert.match(html,/O que fazer:/);assert.match(html,/Conferir a evidência/);
  assert.match(html,/siop · registro-1/);assert.match(html,/2026-11-20T11:00:00Z/);assert.match(html,/revisão humana/);
  assert.doesNotMatch(html,/<script>|<button/);assert.match(html,/&lt;script&gt;/);
});

test('ações de IA não abrem card e não ficam dentro de botão',()=>{
  let stopped=0,generated=0,opened=0;
  const view=content({status:'missing',assistance:null,retryAt:0},{onGenerate:()=>generated++});
  const card=AmendmentResultCard({row:{amendment:scope.amendment,rows:[],paid:null,committed:null,paymentStatus:'',conflicts:[]},disabled:false,onOpen:()=>opened++});
  const generate=buttons(view)[1];generate.props.onClick();
  view.props.onClick({stopPropagation:()=>stopped++});view.props.onKeyDown({stopPropagation:()=>stopped++});
  assert.equal(generated,1);assert.equal(stopped,2);assert.equal(opened,0);
  const html=renderToStaticMarkup(React.createElement('div',null,card,view));
  assert.ok(html.indexOf('</article>')<html.indexOf('Gerar'));
  assert.doesNotMatch(html,/<button[^>]*>[^<]*<button/);
});
