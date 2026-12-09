import {test} from 'node:test';import assert from 'node:assert/strict';import {buildSync} from 'esbuild';import {createRequire} from 'node:module';import {runInNewContext} from 'node:vm';import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
function components(){const b=buildSync({entryPoints:['app/read-chat-view.tsx'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',jsx:'automatic'});const module={exports:{}};runInNewContext(b.outputFiles[0].text,{module,exports:module.exports,require:createRequire(import.meta.url),URL,AbortController});return module.exports;}
test('chat identifica simulação, tem campos acessíveis e não promete histórico',()=>{
 const {ReadChatView}=components();const html=renderToStaticMarkup(createElement(ReadChatView,{request:async()=>{},simulation:true}));
 assert.match(html,/dados fictícios e IA simulada/);assert.match(html,/for="read-chat-message"/);assert.match(html,/Limpar conversa/);assert.match(html,/Cada pergunta é independente/);
});
test('todas as fontes e limites aparecem; HTML e URL executável não são interpretados',()=>{
 const {ChatReadEvidence}=components();const response={toolResults:[{tool:'get_budget_summary',result:{status:'partial',data:{name:'<script>BAD</script>'},asOf:null,warnings:['Cobertura parcial'],evidence:[{source:'Uma fonte',url:'javascript:alert(1)'},{source:'Outra fonte',url:'https://www.camara.leg.br/x'}]}},{tool:'get_my_workspace',result:{status:'unavailable',data:null,asOf:null,warnings:['Dados indisponíveis'],evidence:[]}}]};
 const html=renderToStaticMarkup(createElement(ChatReadEvidence,{response}));assert.match(html,/Cobertura parcial/);assert.match(html,/Dados indisponíveis/);assert.match(html,/Outra fonte/);assert.doesNotMatch(html,/href="javascript|<script>/);assert.match(html,/&lt;script&gt;/);
});
