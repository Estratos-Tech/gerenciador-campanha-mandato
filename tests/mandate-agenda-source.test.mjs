import {test} from 'node:test';
import assert from 'node:assert/strict';
import agendaModule from '../functions/lib/mandate-public.js';
const {stfSessions}=agendaModule;

test('normaliza a pauta oficial do STF sem misturar com compromissos do político',()=>{
  const rows=stfSessions({data:'28/10/2026',colegiados:[{descricao:'Plenário',sessoes:[{id:7,dataInicio:'28/10/2026 14:00',incidentes:[{idInformacaoPautaProcesso:3,classe:'ADI',numero:'6336',relator:'Edson Fachin',situacaoProcessoSessao:'Na pauta'}]}]}]});
  assert.equal(rows.length,1);
  assert.equal(rows[0].start,'2026-10-28T14:00');
  assert.match(rows[0].title,/ADI/);
  assert.equal(rows[0].source,'STF — Pauta de julgamentos');
});
