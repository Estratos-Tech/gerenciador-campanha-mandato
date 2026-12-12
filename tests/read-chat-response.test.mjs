import {test} from 'node:test';import assert from 'node:assert/strict';import {validateReadChatResponse} from '../lib/read-chat-response.mjs';
test('resposta inválida ou excessiva não chega à interface',()=>{
 for(const value of [null,{version:1,answer:'x',toolResults:[{result:{warnings:'string'}}]},{version:1,answer:'x'.repeat(9000),toolResults:[]}])assert.throws(()=>validateReadChatResponse(value));
 const result={status:'empty',data:null,asOf:null,evidence:[],warnings:[]},valid={version:1,answer:'Nenhum registro neste recorte',tool:'none',result,toolResults:[]};assert.equal(validateReadChatResponse(valid),valid);
 assert.throws(()=>validateReadChatResponse({...valid,simulation:true,provider:'gemini'}));
 assert.throws(()=>validateReadChatResponse({...valid,simulation:'false'}));
 assert.throws(()=>validateReadChatResponse({...valid,metrics:{requests:3,durationMs:20}}));
 assert.throws(()=>validateReadChatResponse({...valid,metrics:{requests:1,apiKey:'PRIVATE'}}));
});
