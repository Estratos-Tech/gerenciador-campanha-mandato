import {test} from 'node:test';import assert from 'node:assert/strict';
import {createReadChatRunner} from '../lib/read-chat-runner.mjs';
test('limpar descarta uma resposta tardia e sinaliza cancelamento',async()=>{
 let resolve,signal;const responses=[],errors=[];
 const runner=createReadChatRunner({request:(_message,s)=>{signal=s;return new Promise(r=>resolve=r)},onResult:r=>responses.push(r),onError:e=>errors.push(e),onBusy:()=>{}});
 const work=runner.send('Agenda');runner.clear();resolve({answer:'não deve reaparecer'});await work;
 assert.equal(signal.aborted,true);assert.deepEqual(responses,[]);assert.deepEqual(errors,[]);
});
test('erro de uma chamada anterior não apaga o estado da nova consulta',async()=>{
 const pending=[],busy=[],result=[];
 const runner=createReadChatRunner({request:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),onResult:r=>result.push(r),onError:()=>assert.fail('erro obsoleto'),onBusy:b=>busy.push(b)});
 const first=runner.send('Primeira'),second=runner.send('Segunda');pending[0].reject(Error('atrasado'));await first;assert.equal(busy.at(-1),true);
 pending[1].resolve({answer:'nova'});await second;assert.equal(result.length,1);assert.equal(busy.at(-1),false);
});
