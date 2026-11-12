import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const server=await createServer({configFile:'vite.firebase.config.ts',server:{middlewareMode:true}});
after(()=>server.close());
const {AmendmentResultCard}=await server.ssrLoadModule('/../app/amendments-view.tsx');
const {AmendmentDossierView}=await server.ssrLoadModule('/../app/amendment-dossier-view.tsx');

const row={id:'202643600007',amendment:'202643600007',rows:[],paymentStatus:'Pagamento registrado',paid:100,committed:150,settled:120,lastPaymentDate:'2026-11-10',essential:{rp:'RP6',year:2026,amendment:'202643600007',budgetUnits:[],beneficiaries:['Cidade A','Cidade B'],commitments:[],liquidations:[],payments:[],totalPaid:100,clientAttributedPaid:100,clientAttributionStatus:'Autoria confirmada'},conflicts:[]};

test('card responsivo tem uma ação, um valor e quantidade de beneficiários',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,disabled:false,onOpen:()=>{}}));
  assert.equal((html.match(/Ver detalhes/g)||[]).length,2); // rótulo acessível do card e botão visível
  assert.equal((html.match(/<button\b/g)||[]).length,1);
  assert.equal((html.match(/R\$\s*100,00/g)||[]).length,1);
  assert.match(html,/2 beneficiários/);
  assert.doesNotMatch(html,/UO:|Abrir detalhes|min-w-\[1100px\]/);
  assert.match(html,/10\/11\/2026/);
});

test('card abre por Enter e Espaço sem depender de hover',()=>{
  let opened=0,prevented=0;
  const element=AmendmentResultCard({row,disabled:false,onOpen:()=>{opened++;}});
  for(const key of ['Enter',' '])element.props.onKeyDown({key,preventDefault:()=>{prevented++;}});
  assert.equal(opened,2);assert.equal(prevented,2);assert.equal(element.props.tabIndex,0);
});

test('dossiê mostra linha do tempo antes da linhagem técnica e elimina duplicações',()=>{
  const dossier={route:{sector:'education',agency:'26901',actions:[],applicationModes:[],expenseGroups:[],object:null,basis:'UO',coverage:[{source:'fnde',status:'not_connected',message:'Sem API',reason:'UO'}]},calculations:[{field:'paid',value:100,rule:'Portal',included:[],excluded:[]}],timeline:[{id:'1',date:'2026-11-10',stage:'Empenho',title:'Empenho',source:'transparencia',sourceRecordId:'2026NE000001',documentCode:'2026NE000001'}],objects:[],physicalExecution:{status:'not_connected',message:'Indisponível',projects:[]},accountability:{status:'not_connected',message:'Indisponível'}};
  const html=renderToStaticMarkup(React.createElement(AmendmentDossierView,{dossier,tenantId:'demo',year:2026,amendment:row.amendment}));
  assert.ok(html.indexOf('Linha do tempo')<html.indexOf('Cobertura das fontes'));
  assert.ok(html.indexOf('Cobertura das fontes')<html.indexOf('Memória de cálculo'));
  assert.ok(html.indexOf('Memória de cálculo')<html.indexOf('Evidência e payloads'));
  assert.doesNotMatch(html,/Empenho · Empenho|registro 2026NE000001 · documento 2026NE000001/);
  assert.match(html,/<details[^>]*><summary[^>]*>Cobertura das fontes<\/summary>/);
  assert.doesNotMatch(html,/<details[^>]* open/);
});
