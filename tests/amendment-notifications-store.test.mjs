import test from 'node:test';
import assert from 'node:assert/strict';
import {createAmendmentNotificationsStore,notificationCounts} from '../lib/amendment-notifications-store.ts';

test('contador global prevalece sobre página e backend antigo tem cobertura explícita',()=>{
 const data={notifications:[{read:false}],programNotifications:[]};
 assert.deepEqual(notificationCounts(data),{amendments:1,programs:0,total:1,global:false});
 assert.deepEqual(notificationCounts({...data,unreadCounts:{amendments:120,programs:50,total:170}}),{amendments:120,programs:50,total:170,global:true});
});

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
test('menu e página compartilham uma consulta; resposta anterior não desfaz leitura',async()=>{
  const old=deferred(),mutation=deferred();let loads=0;
  const store=createAmendmentNotificationsStore(action=>{if(action==='state'){loads++;return old.promise;}return mutation.promise;});
  const first=store.refresh(),second=store.refresh();
  assert.equal(first,second);assert.equal(loads,1);
  const reading=store.read('read','notice');
  mutation.resolve({notifications:[{id:'notice',read:true}]});await reading;
  old.resolve({notifications:[{id:'notice',read:false}]});await first;
  assert.equal(store.getSnapshot().data.notifications[0].read,true);
  assert.equal(store.getSnapshot().reading,false);
});
test('falha de leitura mantém retrato anterior e permite nova tentativa',async()=>{
  const store=createAmendmentNotificationsStore(async()=>{throw new Error('Indisponível');});
  store.accept({notifications:[{read:false}]});
  await assert.rejects(store.read('read','notice'),/Indisponível/);
  assert.equal(store.getSnapshot().data.notifications[0].read,false);
  assert.equal(store.getSnapshot().reading,false);
  await store.refresh();assert.equal(store.getSnapshot().error,'Indisponível');
});
test('desmontar invalida respostas e stores de tenants não compartilham dados',async()=>{
  const response=deferred();
  const first=createAmendmentNotificationsStore(()=>response.promise);
  const second=createAmendmentNotificationsStore(async()=>({tenant:'b'}));
  const pending=first.refresh();first.reset();
  response.resolve({tenant:'a'});await pending;await second.refresh();
  assert.equal(first.getSnapshot().data,null);
  assert.equal(second.getSnapshot().data.tenant,'b');
});
test('consulta antiga que falha após leitura não publica erro obsoleto',async()=>{
  const old=deferred();
  const store=createAmendmentNotificationsStore(action=>action==='state'?old.promise:Promise.resolve({read:true}));
  const refresh=store.refresh();await store.read('readProgram','program');
  old.reject(new Error('Falha antiga'));await refresh;
  assert.equal(store.getSnapshot().error,'');assert.equal(store.getSnapshot().data.read,true);
});
