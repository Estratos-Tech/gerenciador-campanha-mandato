import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {createChatSimulation} from '../scripts/local-preview/chat-simulation.mjs';
const require=createRequire(import.meta.url);const backend={...require('../functions/lib/chat-engine'),...require('../functions/lib/chat-read-data'),...require('../functions/lib/chat-gemini')};
test('dois canais simulados usam o mesmo motor e mostram dados fictícios explicitamente',async()=>{
 const demo=createChatSimulation(backend);
 const a=await demo.ask({message:'Minha agenda'},'site'),b=await demo.ask({message:'Minha agenda'},'whatsapp');
 assert.equal(a.simulation,true);assert.equal(b.simulation,true);assert.deepEqual(a.result.data,b.result.data);assert.match(a.result.evidence[0].source,/fictícia/);
 await assert.rejects(demo.ask({message:'Pague e crie um evento'},'site'));
});
