import {test} from 'node:test';
import assert from 'node:assert/strict';
import agendaModule from '../functions/lib/mandate-public.js';
const {stfSessions,electedRows}=agendaModule;

test('normaliza a pauta oficial do STF sem misturar com compromissos do político',()=>{
  const rows=stfSessions({data:'28/10/2026',colegiados:[{descricao:'Plenário',sessoes:[{id:7,dataInicio:'28/10/2026 14:00',incidentes:[{idInformacaoPautaProcesso:3,classe:'ADI',numero:'6336',relator:'Edson Fachin',situacaoProcessoSessao:'Na pauta'}]}]}]});
  assert.equal(rows.length,1);
  assert.equal(rows[0].start,'2026-10-28T14:00');
  assert.match(rows[0].title,/ADI/);
  assert.equal(rows[0].source,'STF — Pauta de julgamentos');
});

test('preserva votos oficiais e distingue os votos da chapa do vice',()=>{
  const rows=electedRows({t:'2',carg:[{agr:[{par:[{sg:'PX',cand:[{sqcand:'1',nmu:'Titular',e:'s',vap:'12345',pvapn:'51,2',vs:[{sqcand:'2',nmu:'Vice',sgp:'PX'}]}]}]}]}]},'Governador',2026,'https://resultados.tse.jus.br/oficial/ele2026/6259/dados/ro/ro-c0003-e006259-u.json');
  assert.equal(rows[0].votes,12345);
  assert.equal(rows[0].voteTurn,2);
  assert.equal(rows[0].voteType,'nominal');
  assert.equal(rows[1].votes,12345);
  assert.equal(rows[1].voteType,'ticket');
});
