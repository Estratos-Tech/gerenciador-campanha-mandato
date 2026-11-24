import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{'@':process.cwd()}},cacheDir:'.local/program-card-test-cache',plugins:[react()],server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
after(()=>server.close());
const {AmendmentCardProgram}=await server.ssrLoadModule('/app/amendment-card-program.tsx');
const {identifyAmendmentPrograms}=await server.ssrLoadModule('/lib/amendment-program.ts');
const amendment='202643600007';
const realFixture=JSON.parse(readFileSync(new URL('../functions/test/fixtures/transfer-program-5500020260005.json',import.meta.url),'utf8'));
const record={source:'siop',id:'43600007-10.36901.10.302.5018.2E90.0001-0000.0.1000.3390.6-00000000000000',amendment,year:2026};
const row={amendment,essential:{year:2026},rows:[record]};
const program={code:'123456',name:'Programa fictício de atenção à saúde',year:2026,matches:[{kind:'explicit',amendment}]};
const render=(values={})=>renderToStaticMarkup(React.createElement(AmendmentCardProgram,{row,...values}));

test('programa vinculado pelo código completo e exercício aparece com nome e código, sem repetir janelas',()=>{
  const html=render({programs:[program,{...program}]});
  assert.equal((html.match(/Programa fictício de atenção à saúde/g)||[]).length,1);
  assert.match(html,/123456/);
  assert.match(html,/Emenda.*202643600007/);
});

test('vínculo enriquecido apresenta órgão, ação, prazo e unidade na hierarquia do relatório',()=>{
 const linkedAmendment='202643600006',raw=realFixture.program;
 const enriched={...program,code:raw.cod_programa,name:raw.nome_programa,ministryCode:raw.cod_orgao_sup_programa,ministry:raw.desc_orgao_sup_programa,executor:raw.orgao_executor,actionCode:'21FR',status:'expired',endDate:raw.dt_prog_fim_emenda_par,matches:[{kind:'explicit',amendment:linkedAmendment}]};
 const html=render({row:{amendment:linkedAmendment,essential:{year:2026},rows:[realFixture.classification]},programs:[enriched]});
 assert.match(html,/55000 Ministério do Desenvolvimento e Assistência Social/);
 assert.match(html.replace(/<[^>]+>/g,''),/Ação 21FR · Apoio e Acolhimento Objetivando/);
 assert.match(html,/Expirou 09\/10/);
 assert.match(html,/Código do programa:.*5500020260005/);
 assert.match(html,/Unidade: 55101 · MIN\.DESENV/);
});

test('ação ausente no programa não captura classificações não vinculadas',()=>{
 const rows=[{source:'transparencia',id:'classificacao',amendment,year:2026,officialClassification:true,actionCode:'21FR',actionName:'Ação de outro vínculo',budgetUnit:'55101',budgetUnitName:'Unidade indevida'}];
 const html=render({row:{...row,rows},programs:[{...program,actionCode:undefined}]});
 assert.doesNotMatch(html,/Ação de outro vínculo|Unidade indevida|55101/);
});

test('unidade oficial exibe somente o código quando a fonte não publica nome',()=>{
 const rows=[{source:'transparencia',id:'classificacao',amendment,year:2026,officialClassification:true,actionCode:'21FR',actionName:'Ação oficial',budgetUnit:'55101'}];
 const html=render({row:{...row,rows},programs:[{...program,actionCode:'21FR'}]});
 assert.match(html,/Unidade: 55101/);
 assert.doesNotMatch(html,/Unidade: 55101 ·/);
});

test('catálogo explícito recém-atualizado substitui classificação orçamentária persistida no card',()=>{
 const persisted={key:'siop:2026:5134',source:'transparencia',code:'5134',name:'Cuidado e acolhimento'};
 const html=render({row:{...row,programIdentities:[persisted]},programs:[{...program,code:'5500020260005'}]});
 assert.match(html,/5500020260005/);
 assert.doesNotMatch(html,/5134/);
});

test('candidatura, outro exercício ou outra emenda não atribuem nome ao programa',()=>{
  const html=render({programs:[{...program,matches:[{kind:'candidate',amendment}]},{...program,year:2025},{...program,matches:[{kind:'explicit',amendment:'202643600009'}]}]});
  assert.doesNotMatch(html,/Programa fictício/);
  assert.match(html,/Programa orçamentário/);
  assert.match(html,/5018 · nome não informado/);
});

test('classificação SIOP deduplica beneficiários e aceita registro total sem inventar nome',()=>{
  const html=render({row:{...row,rows:[record,{...record,id:record.id.replace(/00000000000000$/,'total')}]}});
  const identities=identifyAmendmentPrograms({...row,rows:[record,{...record,id:record.id.replace(/00000000000000$/,'total')}]},[]);
  assert.equal(identities.filter(identity=>identity.code==='5018').length,1);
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
