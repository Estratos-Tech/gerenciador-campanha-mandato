import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{'@':process.cwd()}},cacheDir:'.local/program-card-test-cache',plugins:[react()],server:{middlewareMode:true}});
after(()=>server.close());
const {AmendmentCardProgram}=await server.ssrLoadModule('/app/amendment-card-program.tsx');
const amendment='202643600007';
const record={source:'siop',id:'43600007-10.36901.10.302.5018.2E90.0001-0000.0.1000.3390.6-00000000000000',amendment,year:2026};
const row={amendment,essential:{year:2026},rows:[record]};
const program={code:'123456',name:'Programa fictício de atenção à saúde',year:2026,matches:[{kind:'explicit',amendment}]};
const render=(values={})=>renderToStaticMarkup(React.createElement(AmendmentCardProgram,{row,...values}));

test('programa vinculado pelo código completo e exercício aparece com nome e código, sem repetir janelas',()=>{
  const html=render({programs:[program,{...program}]});
  assert.match(html,/Programa de transferência/);
  assert.equal((html.match(/Programa fictício de atenção à saúde/g)||[]).length,1);
  assert.match(html,/123456/);
});

test('candidatura, outro exercício ou outra emenda não atribuem nome ao programa',()=>{
  const html=render({programs:[{...program,matches:[{kind:'candidate',amendment}]},{...program,year:2025},{...program,matches:[{kind:'explicit',amendment:'202643600009'}]}]});
  assert.doesNotMatch(html,/Programa fictício/);
  assert.match(html,/Programa orçamentário/);
  assert.match(html,/5018 · nome não informado/);
});

test('classificação SIOP deduplica beneficiários e aceita registro total sem inventar nome',()=>{
  const html=render({row:{...row,rows:[record,{...record,id:record.id.replace(/00000000000000$/,'total')}]}});
  assert.equal((html.match(/5018/g)||[]).length,1);
  assert.match(html,/nome não informado/);
});

test('classificação incompleta, fonte diferente ou vínculo divergente não atribuem programa',()=>{
  const rows=[{...record,id:'registro-incompleto'},{...record,source:'investsus-fns',object:'INCREMENTO MAC'},{...record,year:2025},{...record,amendment:'202643600009'},{...record,id:record.id.replace('43600007','43600009')}];
  const html=render({row:{...row,rows}});
  assert.match(html,/Não informado nesta consulta/);
  assert.doesNotMatch(html,/5018|INCREMENTO MAC/);
});

test('carregamento é explícito sem esconder classificação SIOP já disponível',()=>{
  assert.match(render({row:{...row,rows:[]},loading:true}),/Consultando programas…/);
  assert.match(render({loading:true}),/5018/);
});
