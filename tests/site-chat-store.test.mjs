import {test} from 'node:test';import assert from 'node:assert/strict';
import {createSiteChatStore} from '../scripts/local-preview/site-chat-store.mjs';
test('store REST é somente leitura, fixa HML e preserva tipos e tenant na consulta',async()=>{
 const requests=[];const fetcher=async(url,init)=>{requests.push({url:String(url),...init});return Response.json(String(url).endsWith(':runQuery')?[{document:{name:'projects/campanha-ulissis-lima-hml/databases/(default)/documents/events/e1',fields:{tenantId:{stringValue:'a'},startsAt:{timestampValue:'2026-12-09T10:00:00Z'}}}}]:{fields:{active:{booleanValue:true},revision:{integerValue:'2'}}});};
 const store=createSiteChatStore({projectId:'campanha-ulissis-lima-hml',authorization:'Bearer synthetic-id-token',fetcher});
 assert.equal((await store.doc('users/u').get()).data().revision,2);
 const rows=await store.collection('events').where('tenantId','==','a').orderBy('__name__').limit(20).get();assert.equal(rows.docs[0].data().startsAt,'2026-12-09T10:00:00Z');
 assert.match(requests[1].body,/tenantId/);assert.match(requests[1].body,/"a"/);assert.ok(requests.every(r=>r.method==='GET'||r.url.endsWith(':runQuery')));
 assert.equal(store.doc('users/u').set,undefined);assert.throws(()=>store.doc('../private'));assert.throws(()=>createSiteChatStore({projectId:'campanha-ulissis-lima',authorization:'Bearer synthetic',fetcher}));
});
test('uma política negada não vira documento ausente nem permite escrita',async()=>{
 const store=createSiteChatStore({projectId:'campanha-ulissis-lima-hml',authorization:'Bearer synthetic',fetcher:async()=>new Response('PRIVATE',{status:403})});
 await assert.rejects(store.doc('mandatoGovernance/a').get(),e=>e.code==='permission-denied'&&!e.message.includes('PRIVATE'));
});
test('continuação usa cursor de documento e transação é somente leitura',async()=>{
 const calls=[];const store=createSiteChatStore({projectId:'campanha-ulissis-lima-hml',authorization:'Bearer synthetic',fetcher:async(url,init)=>{const u=String(url),b=JSON.parse(init.body);calls.push({u,b});return Response.json(u.endsWith(':beginTransaction')?{transaction:'synthetic-tx'}:u.endsWith(':batchGet')?[{missing:b.documents[0]}]:u.endsWith(':rollback')?{}:[]);}});
 await store.collection('events').orderBy('__name__').startAfter({ref:{path:'events/e1'}}).limit(20).get();
 assert.equal(calls[0].b.structuredQuery.startAt.before,false);
 await store.runTransaction(async tx=>{assert.equal((await tx.get(store.doc('users/u'))).exists,false);assert.equal(tx.set,undefined);});
 assert.deepEqual(calls[1].b.options,{readOnly:{}});assert.ok(calls.at(-1).u.endsWith(':rollback'));assert.ok(calls.every(c=>!c.u.endsWith(':commit')));
});
test('IDs legítimos com acentos e espaços são codificados sem virar outro caminho',async()=>{
 let url;const store=createSiteChatStore({projectId:'campanha-ulissis-lima-hml',authorization:'Bearer synthetic',fetcher:async value=>{url=String(value);return Response.json({fields:{title:{stringValue:'Fixture'}}});}});
 const result=await store.doc('events/ação 1').get();assert.equal(result.id,'ação 1');assert.match(url,/events\/a%C3%A7%C3%A3o%201$/);
});
