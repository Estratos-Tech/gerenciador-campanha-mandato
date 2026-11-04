const {test}=require('node:test');
const assert=require('node:assert/strict');
const {filterTransferPrograms,matchTransferPrograms,normalizeTransferPrograms,programChanges,programWindowStatus}=require('../lib/transfer-programs');

const raw=(overrides={})=>({
 id_programa:10,cod_programa:'5100020260013',ano_programa:'2026',nome_programa:'Esporte - Emenda Individual RP6',desc_orgao_sup_programa:'Ministério do Esporte',orgao_executor:'Ministério do Esporte',acao_orcamentaria:'512621BM',sit_programa:'DISPONIBILIZADO',dt_prog_ini_receb_prop:null,dt_prog_fim_receb_prop:null,dt_prog_ini_emenda_par:'2026-11-01',dt_prog_fim_emenda_par:'2026-11-20',dt_prog_ini_benef_esp:null,dt_prog_fim_benef_esp:null,chamamento_projeto:'SIM',emenda:'1',modalidade_programa:'CONVÊNIO',modalidade_programa_agrupada:'CONVÊNIO',natureza_juridica_programa:'Administração Pública Municipal',uf_programa:'RO',qualificacao_proposta:'Proposta de Proponente de Emenda Parlamentar',...overrides,
});

test('normaliza programas, agrega elegibilidade e preserva prazo, ação e RP publicados',()=>{
 const rows=normalizeTransferPrograms([raw(),raw({natureza_juridica_programa:'Consórcio Público'})],'2026-11-03');
 assert.equal(rows.length,1);assert.equal(rows[0].status,'closing');assert.equal(rows[0].daysToDeadline,17);
 assert.equal(rows[0].actionCode,'21BM');assert.deepEqual(rows[0].rps,['RP6']);
 assert.deepEqual(rows[0].eligibilities,['Administração Pública Municipal','Consórcio Público']);assert.equal(rows[0].callForProjects,true);
});

test('classificação não inventa RP de emenda ambígua e sinaliza inferência de RP2',()=>{
 const amendment=normalizeTransferPrograms([raw({nome_programa:'Programa de emendas'})],'2026-11-03')[0];
 assert.deepEqual(amendment.rps,['RP6','RP8']);assert.match(amendment.rpEvidence,/não distingue/);
 const voluntary=normalizeTransferPrograms([raw({nome_programa:'Programa voluntário',emenda:'0',dt_prog_ini_emenda_par:null,dt_prog_fim_emenda_par:null,dt_prog_ini_receb_prop:'2026-10-01',dt_prog_fim_receb_prop:'2026-12-01',qualificacao_proposta:'Proposta Voluntária'})],'2026-11-03')[0];
 assert.deepEqual(voluntary.rps,['RP2']);assert.match(voluntary.rpEvidence,/Inferido/);
});

test('cruza ação com emenda indicada no SIOP e usa RP confirmado',()=>{
 const row=normalizeTransferPrograms([raw({nome_programa:'Programa de emenda'})],'2026-11-03')[0];
 const matched=matchTransferPrograms([row],[{amendment:'202643600001',actionCode:'21BM',rp:'RP6'}])[0];
 assert.deepEqual(matched.matchedAmendments,['202643600001']);assert.deepEqual(matched.rps,['RP6']);assert.match(matched.rpEvidence,/SIOP/);
});

test('alertas estabelecem baseline e notificam somente programa aberto ou vencendo alterado',()=>{
 const current=normalizeTransferPrograms([raw()],'2026-11-03');assert.deepEqual(programChanges(null,current),[]);
 assert.equal(programChanges([],current).length,1);
 const expired=normalizeTransferPrograms([raw({dt_prog_fim_emenda_par:'2026-10-20'})],'2026-11-03');assert.equal(programChanges([],expired).length,0);
});

test('filtros combinam prazo, RP, instrumento e público elegível',()=>{
 const rows=normalizeTransferPrograms([raw()],'2026-11-03');
 assert.equal(filterTransferPrograms(rows,{status:'attention',rp:'RP6',instrument:'convenio',eligibility:'municipal',search:'21BM'}).length,1);
 assert.equal(filterTransferPrograms(rows,{rp:'RP8'}).length,0);
 assert.deepEqual(programWindowStatus('2026-12-01','2026-12-20','2026-11-03'),{status:'upcoming',daysToDeadline:47});
});
