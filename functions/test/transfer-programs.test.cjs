const {test}=require('node:test');
const assert=require('node:assert/strict');
const {containsTransferProgram,filterTransferPrograms,matchTransferPrograms,normalizeTransferPrograms,openProgramBaseline,openProgramBaselineChanges,programChanges,programsInPeriod,programWindowStatus,repairSourceText,repairTransferProgramText}=require('../lib/transfer-programs');

const raw=(overrides={})=>({
 id_programa:10,cod_programa:'5100020260013',ano_programa:'2026',data_publicacao:'2026-10-01',nome_programa:'Esporte - Emenda Individual RP6',desc_orgao_sup_programa:'Ministério do Esporte',orgao_executor:'Ministério do Esporte',acao_orcamentaria:'512621BM',sit_programa:'DISPONIBILIZADO',dt_prog_ini_receb_prop:null,dt_prog_fim_receb_prop:null,dt_prog_ini_emenda_par:'2026-11-01',dt_prog_fim_emenda_par:'2026-11-20',dt_prog_ini_benef_esp:null,dt_prog_fim_benef_esp:null,chamamento_projeto:'SIM',emenda:'1',modalidade_programa:'CONVÊNIO',modalidade_programa_agrupada:'CONVÊNIO',natureza_juridica_programa:'Administração Pública Municipal',uf_programa:'RO',qualificacao_proposta:'Proposta de Proponente de Emenda Parlamentar',...overrides,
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

test('ação orçamentária gera possível correspondência, sem confirmar RP ou vínculo',()=>{
 const row=normalizeTransferPrograms([raw({nome_programa:'Programa de emenda'})],'2026-11-03')[0];
 const matched=matchTransferPrograms([row],[{amendment:'202643600001',actionCode:'21BM',rp:'RP6'}])[0];
 assert.deepEqual(matched.matchedAmendments,['202643600001']);assert.deepEqual(matched.rps,['RP6','RP8']);assert.match(matched.rpEvidence,/mesma ação/);
 assert.deepEqual(matched.matches,[{kind:'candidate',amendment:'202643600001',rp:'RP6'}]);
});

test('alertas estabelecem baseline e notificam movimentações em qualquer programa da UF',()=>{
 const current=normalizeTransferPrograms([raw()],'2026-11-03');assert.deepEqual(programChanges(null,current),[]);
 assert.equal(programChanges([],current).length,1);
  const linked=current.map(row=>({...row,matches:[{kind:'explicit',amendment:'202650070002',requester:'Exemplo',proponentCnpj:'05903125000145'}]}));
  assert.equal(programChanges(current,linked).length,1);
 const expired=normalizeTransferPrograms([raw({dt_prog_fim_emenda_par:'2026-10-20'})],'2026-11-03');assert.equal(programChanges([],expired).length,1);
});

test('baseline automática contém todos os programas abertos e ignora futuros e encerrados',()=>{
 const open=normalizeTransferPrograms([raw({id_programa:10,dt_prog_ini_emenda_par:'2026-11-01',dt_prog_fim_emenda_par:'2026-12-31'})],'2026-11-03')[0];
 const closing=normalizeTransferPrograms([raw({id_programa:11,dt_prog_ini_emenda_par:'2026-10-01',dt_prog_fim_emenda_par:'2026-11-07'})],'2026-11-03')[0];
 const upcoming=normalizeTransferPrograms([raw({id_programa:12,dt_prog_ini_emenda_par:'2026-12-01',dt_prog_fim_emenda_par:'2026-12-20'})],'2026-11-03')[0];
 const expired=normalizeTransferPrograms([raw({id_programa:13,dt_prog_ini_emenda_par:'2026-09-01',dt_prog_fim_emenda_par:'2026-10-01'})],'2026-11-03')[0];
 assert.deepEqual(openProgramBaseline([open,closing,upcoming,expired]).map(row=>row.status),['open','closing']);
 const first=openProgramBaselineChanges(null,[open,closing,upcoming,expired]);assert.equal(first.baseline.length,2);assert.deepEqual(first.changes,[]);
 const newlyOpen={...upcoming,status:'open'};const next=openProgramBaselineChanges(first.baseline,[open,closing,newlyOpen,expired]);assert.equal(next.baseline.length,3);assert.deepEqual(next.changes.map(row=>row.id),[newlyOpen.id]);
 const nowExpired={...open,status:'expired'};const closed=openProgramBaselineChanges(next.baseline,[nowExpired,closing,newlyOpen,expired]);assert.equal(closed.baseline.length,2);assert.deepEqual(closed.changes.map(row=>row.id),[nowExpired.id]);
 assert.deepEqual(openProgramBaselineChanges(closed.baseline,[nowExpired,closing,newlyOpen,expired]).changes,[]);
});

test('valida referência exata de programa na baseline ou no alerta',()=>{
 const program=normalizeTransferPrograms([raw()],'2026-11-03')[0];
 assert.equal(containsTransferProgram([program],program.sourceId,program.code),true);
 assert.equal(containsTransferProgram([program],'999',program.code),false);
 assert.equal(containsTransferProgram([program],program.sourceId,'9999999999999'),false);
 assert.equal(containsTransferProgram(null,program.sourceId,program.code),false);
});

test('filtros combinam prazo, RP, instrumento e público elegível',()=>{
 const rows=normalizeTransferPrograms([raw()],'2026-11-03');
 assert.equal(filterTransferPrograms(rows,{status:'attention',rp:'RP6',instrument:'convenio',eligibility:'municipal',search:'21BM'}).length,1);
 assert.equal(filterTransferPrograms(rows,{rp:'RP8'}).length,0);
 assert.deepEqual(programWindowStatus('2026-12-01','2026-12-20','2026-11-03'),{status:'upcoming',daysToDeadline:47});
});

test('filtros múltiplos aceitam qualquer valor selecionado e limitam UFs e órgãos',()=>{
 const rows=normalizeTransferPrograms([raw(),raw({id_programa:11,cod_programa:'5100020260014',nome_programa:'Cultura',desc_orgao_sup_programa:'Ministério da Cultura',uf_programa:'SP',modalidade_programa:'TERMO DE FOMENTO',modalidade_programa_agrupada:'TERMO DE FOMENTO'})],'2026-11-03');
 assert.equal(filterTransferPrograms(rows,{statuses:['open','closing'],rps:['RP7','RP6'],states:['RO'],ministries:['Ministério do Esporte']}).length,1);
 assert.equal(filterTransferPrograms(rows,{states:[],ministries:[]}).length,2);
});

test('período inclui toda janela que se sobrepõe ao intervalo',()=>{
 const rows=normalizeTransferPrograms([
  raw({id_programa:11,cod_programa:'5100020260014',dt_prog_ini_emenda_par:'2026-11-01',dt_prog_fim_emenda_par:'2026-11-15'}),
  raw({id_programa:12,cod_programa:'5100020260015',dt_prog_ini_emenda_par:'2026-12-20',dt_prog_fim_emenda_par:'2027-01-10'}),
  raw({id_programa:13,cod_programa:'5100020260016',dt_prog_ini_emenda_par:'2027-02-01',dt_prog_fim_emenda_par:'2027-02-10'}),
 ],'2026-11-03');
 assert.deepEqual(programsInPeriod(rows,'2026-11-10','2027-01-02').map(row=>row.code),['5100020260014','5100020260015']);
 assert.equal(programsInPeriod(rows,'','').length,3);
});

test('ordena programas pela publicação mais recente por padrão',()=>{
 const rows=normalizeTransferPrograms([
  raw({id_programa:11,cod_programa:'5100020260014',nome_programa:'Mais antigo',data_publicacao:'2026-09-10'}),
  raw({id_programa:12,cod_programa:'5100020260015',nome_programa:'Mais recente',data_publicacao:'2026-11-05'}),
 ],'2026-11-03');
 assert.deepEqual(programsInPeriod(rows,'','').map(row=>row.code),['5100020260015','5100020260014']);
 assert.equal(rows[0].publicationDate,'2026-09-10');
});

test('corrige falhas conhecidas de acentuação da fonte e cria link do programa específico',()=>{
 const row=normalizeTransferPrograms([raw({nome_programa:'A??o 00SX - Desenvolvimento Sustent?vel',descricao:'aquisi??o de m?quinas de apoio ? produ??o'})],'2026-11-03')[0];
 assert.equal(row.name,'Ação 00SX - Desenvolvimento Sustentável');
 assert.equal(repairSourceText('aquisi??o de m?quinas de apoio ? produ??o'),'aquisição de máquinas de apoio à produção');
 assert.match(repairTransferProgramText(row).sourceUrl,/todos-programas\?id_programa=10&cod_programa=5100020260013/);
});
