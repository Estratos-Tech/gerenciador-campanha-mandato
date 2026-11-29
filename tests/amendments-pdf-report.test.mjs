import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:[{find:'@',replacement:process.cwd()}]},cacheDir:'.local/amendments-pdf-test-cache',plugins:[react()],server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
after(()=>server.close());
const {buildAmendmentsPdfHtml}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
const metric=(amount,coverage='confirmed')=>({amount,coverage,formula:'Evidência de teste.',included:[],excluded:[]});
const makeRow=(index)=>{
  const amendment=`20269999${String(index).padStart(4,'0')}`;
  return {id:amendment,amendment,rows:index===1?[{id:'proposta-interna-1',proposalId:'id-interno-1',source:'parcerias',amendment,year:2026,beneficiary:'Fundo <municipal>',beneficiaryDocument:'00000000000001',objectStage:'proposal',status:'Em análise',date:'2026-11-20',amount:500,detail:'Teste',payment:false}]:[],paymentStatus:'Não informado',paid:null,committed:null,settled:null,essential:{rp:'RP6',year:2026,amendment,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[],totalPaid:null,clientAttributedPaid:null,clientAttributionStatus:'Não informado'},conflicts:[],financial:{amendment,paidIncludesRemains:true,reconciliationAlert:null,sourceCoverage:[{source:'parcerias',status:'partial',message:'Cobertura parcial'}],metrics:{budget:metric(index===1?0:1000),indications:metric(500),proposals:metric(index===1?null:0,index===1?'unavailable':'confirmed'),committed:metric(100),paidInYear:metric(0),remainsPaid:metric(0),paid:metric(0),withoutCommitment:metric(900),withoutIndication:metric(500),excessIndication:metric(0),indicatedNotCommitted:metric(400)}}};
};
const base={name:'Parlamentar <exemplo>',year:2026,type:'RP6',query:'',onlyPaid:false,rows:Array.from({length:25},(_,i)=>makeRow(i+1)),sources:[{source:'parcerias',status:'partial',message:'Cobertura parcial'}],generatedAt:Date.UTC(2026,10,24,9,43),partial:true,stale:false};
const options={theme:'light',indicators:true,charts:true,amendments:true,proposals:true,limits:true};

test('relatório usa todas as emendas do recorte, sem paginação nem IDs internos',()=>{
  const html=buildAmendmentsPdfHtml({...base,options});
  assert.match(html,/25 emendas no recorte/);
  assert.match(html,/Emenda 202699990001/);
  assert.match(html,/Emenda 202699990025/);
  assert.doesNotMatch(html,/proposta-interna-1/);
  assert.match(html,/Número oficial não publicado/);
  assert.match(html,/Fundo &lt;municipal&gt;/);
  assert.match(html,/Parlamentar &lt;exemplo&gt;/);
  assert.match(html,/Indisponível/);
  assert.match(html,/R\$\s*0,00/);
  assert.match(html,/Cobertura parcial/);
});

test('opções controlam seções e tema sem alterar o recorte',()=>{
  const html=buildAmendmentsPdfHtml({...base,options:{...options,theme:'dark',charts:false,proposals:false,limits:false}});
  assert.match(html,/color-scheme:dark/);
  assert.match(html,/25 emendas no recorte/);
  assert.doesNotMatch(html,/class="chart-row"/);
  assert.doesNotMatch(html,/class="proposal-block"/);
  assert.doesNotMatch(html,/<ul class="limits">/);
  assert.match(html,/Fontes do retrato/);
});

test('vínculo coletivo não vira atribuição pessoal nem limite de retrato antigo',()=>{
  const row=makeRow(26);
  row.essential.rp='RP7';
  delete row.financial;
  const html=buildAmendmentsPdfHtml({...base,type:'RP7',rows:[row],options});
  assert.match(html,/Vínculo institucional/);
  assert.match(html,/sem atribuição pessoal/);
  assert.doesNotMatch(html,/Retrato anterior sem projeção financeira completa/);
});

test('relatório de múltiplos exercícios registra a posição e a cobertura de cada ano',()=>{
  const html=buildAmendmentsPdfHtml({...base,years:[2026,2025],positions:[{year:2026,generatedAt:base.generatedAt},{year:2025,generatedAt:null}],missingYears:[2025],sources:[{source:'siop',year:2026,status:'ok',message:'Publicado'}],options});
  assert.match(html,/Relatório de emendas · 2026, 2025/);
  assert.match(html,/Exercício 2025 · coleta RP6: Não informada/);
  assert.match(html,/Exercícios sem retrato:/);
  assert.match(html,/Exercício 2026 · SIOP/);
});

const rgb=hex=>{
  const value=hex.slice(1);
  const full=value.length===3?[...value].map(char=>char+char).join(''):value;
  return [0,2,4].map(index=>parseInt(full.slice(index,index+2),16)/255);
};
const luminance=color=>color.reduce((sum,value,index)=>sum+(value<=.04045?value/12.92:((value+.055)/1.055)**2.4)*[.2126,.7152,.0722][index],0);
const contrast=(foreground,background)=>{
  const [low,high]=[luminance(foreground),luminance(background)].sort((a,b)=>a-b);
  return (high+.05)/(low+.05);
};

for(const theme of ['light','dark']) test(`texto e selos do relatório mantêm contraste de 4,5:1 no tema ${theme}`,()=>{
  const html=buildAmendmentsPdfHtml({...base,options:{...options,theme}});
  const css=html.match(/<style>(.*?)<\/style>/s)[1];
  const palette=Object.fromEntries([...css.matchAll(/--([\w-]+):(#[\da-f]{3,6})/gi)].map(match=>[match[1],rgb(match[2])]));
  for(const surface of ['bg','card']) {
    for(const key of ['text','muted','blue','violet','green','orange','red']) assert.ok(contrast(palette[key],palette[surface])>=4.5,`${key} sobre ${surface}`);
    for(const [key,opacity] of [['blue',.13],['green',.15],['orange',.16],['red',.14]]) {
      const background=palette[key].map((value,index)=>value*opacity+palette[surface][index]*(1-opacity));
      assert.ok(contrast(palette[key],background)>=4.5,`selo ${key} sobre ${surface}`);
    }
  }
  // Resolve the rendered legend's color rather than assuming it follows the palette.
  const declared=css.match(/\.chart-legend \.legend-committed\{color:([^}]+)\}/)[1];
  const legend=declared.startsWith('var(')?palette[declared.match(/--([\w-]+)/)[1]]:rgb(declared);
  assert.ok(contrast(legend,palette.bg)>=4.5,'legenda de empenho');
});
