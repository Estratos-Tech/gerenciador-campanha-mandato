const {test}=require('node:test');
const assert=require('node:assert/strict');
const {collectSupportedProgramRows,containsTransferProgram,failedProgramSnapshot,filterTransferPrograms,matchTransferPrograms,mergeExplicitProgramMatches,normalizeTransferPrograms,openProgramBaseline,openProgramBaselineChanges,previousProgramBaseline,programChanges,programsInPeriod,programWindowStatus,repairSourceText,repairTransferProgramText}=require('../lib/transfer-programs');
const realFixture=require('./fixtures/transfer-program-5500020260005.json');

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

test('baseline automática contém programas abertos e preserva encerrados com vínculo explícito',()=>{
 const open=normalizeTransferPrograms([raw({id_programa:10,dt_prog_ini_emenda_par:'2026-11-01',dt_prog_fim_emenda_par:'2026-12-31'})],'2026-11-03')[0];
 const closing=normalizeTransferPrograms([raw({id_programa:11,dt_prog_ini_emenda_par:'2026-10-01',dt_prog_fim_emenda_par:'2026-11-07'})],'2026-11-03')[0];
 const upcoming=normalizeTransferPrograms([raw({id_programa:12,dt_prog_ini_emenda_par:'2026-12-01',dt_prog_fim_emenda_par:'2026-12-20'})],'2026-11-03')[0];
 const expired=normalizeTransferPrograms([raw({id_programa:13,dt_prog_ini_emenda_par:'2026-09-01',dt_prog_fim_emenda_par:'2026-10-01'})],'2026-11-03')[0];
 const linkedExpired={...expired,matches:[{kind:'explicit',amendment:'202643600006',requester:'Dr. Fernando Máximo'}]};
 assert.deepEqual(openProgramBaseline([open,closing,upcoming,expired,linkedExpired]).map(row=>row.status),['open','closing','expired']);
 const first=openProgramBaselineChanges(null,[open,closing,upcoming,expired]);assert.equal(first.baseline.length,2);assert.deepEqual(first.changes,[]);
 const newlyOpen={...upcoming,status:'open'};const next=openProgramBaselineChanges(first.baseline,[open,closing,newlyOpen,expired]);assert.equal(next.baseline.length,3);assert.deepEqual(next.changes.map(row=>row.id),[newlyOpen.id]);
 const nowExpired={...open,status:'expired'};const closed=openProgramBaselineChanges(next.baseline,[nowExpired,closing,newlyOpen,expired]);assert.equal(closed.baseline.length,2);assert.deepEqual(closed.changes.map(row=>row.id),[nowExpired.id]);
 assert.deepEqual(openProgramBaselineChanges(closed.baseline,[nowExpired,closing,newlyOpen,expired]).changes,[]);
});

test('vínculo explícito usa o parlamentar publicado quando solicitante está vazio',()=>{
 const program=normalizeTransferPrograms([raw({id_programa:56218,cod_programa:'5500020260005'})],'2026-11-03');
 const supported=[{id_programa:56218,numero_emenda_apoiadores_emendas:'43600006',nome_parlamentar_apoiadores_emendas:'Dr. Fernando Máximo',parlamentar_solicitante_apoiadores_emendas:null,nome_proponente_apoiadores_emendas:'Entidade publicada',cnpj_proponente_apoiadores_emendas:'11455394000199',valor_repasse_proposta_apoiadores_emendas:200000}];
 const matched=mergeExplicitProgramMatches(program,supported,2026,'Fernando Máximo')[0];
 assert.deepEqual(matched.matchedAmendments,['202643600006']);
 assert.deepEqual(matched.matches,[{kind:'explicit',amendment:'202643600006',requester:'Dr. Fernando Máximo',proponentName:'Entidade publicada',proponentCnpj:'11455394000199',amount:200000}]);
 assert.match(matched.rpEvidence,/Vínculo explícito/);
 assert.equal(mergeExplicitProgramMatches(program,supported,2026,'Outro Parlamentar')[0].matches.length,0);
});

test('valor de repasse nulo ou ausente nunca é convertido em zero',()=>{
 const program=normalizeTransferPrograms([raw({id_programa:56218})],'2026-11-03');
 const base={id_programa:56218,numero_emenda_apoiadores_emendas:'43600006',nome_parlamentar_apoiadores_emendas:'Dr. Fernando Máximo'};
 const nullMatch=mergeExplicitProgramMatches(program,[{...base,valor_repasse_proposta_apoiadores_emendas:null}],2026,'Fernando Máximo')[0].matches[0];
 const missingMatch=mergeExplicitProgramMatches(program,[base],2026,'Fernando Máximo')[0].matches[0];
 assert.equal(nullMatch.amount,null);assert.equal('amount' in missingMatch,false);
});

test('paginação de vínculos rejeita truncamento, mudança e duplicidade entre páginas',async()=>{
 const item=id=>({id_apoiadores_emendas_programas:id});
 const valid=await collectSupportedProgramRows(async page=>page===1?{data:[item(1)],total_pages:2,total_items:2,page_number:1}:{data:[item(2)],total_pages:2,total_items:2,page_number:2});
 assert.deepEqual(valid.map(row=>row.id_apoiadores_emendas_programas),[1,2]);
 await assert.rejects(collectSupportedProgramRows(async page=>({data:[item(page)],total_pages:2,total_items:3,page_number:page})),/truncado/);
 await assert.rejects(collectSupportedProgramRows(async page=>page===1?{data:[item(1)],total_pages:2,total_items:2,page_number:1}:{data:[item(2)],total_pages:3,total_items:2,page_number:2}),/mudou/);
 await assert.rejects(collectSupportedProgramRows(async page=>({data:[item(1)],total_pages:2,total_items:2,page_number:page})),/repetido/);
 await assert.rejects(collectSupportedProgramRows(async()=>({data:[],total_pages:101,total_items:0,page_number:1})),/inesperada/);
});

test('falha parcial preserva snapshot canônico e registra separadamente ano, UF e escopo tentados',()=>{
 const previousRows=normalizeTransferPrograms([raw()],'2026-11-03');
 const previous={scope:'program-scope-v1',year:2026,uf:'RO',rows:previousRows,successAt:'last-success',status:'ok',message:'snapshot válido',checkedAt:'last-check',baselineCount:1};
 const attempt={scope:'program-scope-v2-2027-sp',source:'programas-transferegov',year:2027,uf:'SP',message:'paginação inconsistente',checkedAt:'now'};
 const preserved=failedProgramSnapshot(previous,attempt);
 assert.equal(preserved.scope,'program-scope-v1');assert.equal(preserved.year,2026);assert.equal(preserved.uf,'RO');assert.deepEqual(preserved.rows,previous.rows);assert.equal(preserved.successAt,'last-success');assert.equal(preserved.status,'ok');assert.equal(preserved.message,'snapshot válido');assert.equal(preserved.checkedAt,'last-check');
 assert.equal(preserved.attemptedScope,attempt.scope);assert.equal(preserved.attemptedYear,2027);assert.equal(preserved.attemptedUf,'SP');assert.equal(preserved.attemptedStatus,'error');assert.equal(preserved.attemptedMessage,attempt.message);assert.equal(preserved.attemptedAt,'now');
 assert.equal(previousProgramBaseline(preserved,{scope:attempt.scope,year:2027,uf:'SP'}),null);
 assert.deepEqual(previousProgramBaseline(preserved,{scope:previous.scope,year:2026,uf:'RO'}),previous.rows);
 assert.deepEqual(openProgramBaselineChanges(previousProgramBaseline(preserved,{scope:previous.scope,year:2026,uf:'RO'}),previous.rows).changes,[]);
 const firstFailure=failedProgramSnapshot(undefined,attempt);
 assert.equal('scope' in firstFailure,false);assert.equal('year' in firstFailure,false);assert.equal('uf' in firstFailure,false);assert.equal('rows' in firstFailure,false);assert.equal(firstFailure.status,'error');assert.equal(firstFailure.attemptedScope,attempt.scope);
});

test('fixture real liga 5500020260005 à emenda 202643600006 sem consulta remota',()=>{
 const program=normalizeTransferPrograms([realFixture.program],realFixture.today);
 const linked=mergeExplicitProgramMatches(program,realFixture.supported,2026,realFixture.requester)[0];
 assert.equal(linked.ministryCode,'55000');assert.equal(linked.actionCode,'21FR');assert.equal(linked.status,'expired');assert.equal(linked.endDate,'2026-10-09');
 assert.equal(linked.matches[0].amendment,'202643600006');assert.equal(linked.matches[0].amount,200000);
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
 assert.equal(repairSourceText('5134 - Cuidado e acolhimento de usu�rios e dependentes de �lcool e outras drogas.'),'5134 - Cuidado e acolhimento de usuários e dependentes de álcool e outras drogas.');
 assert.match(repairTransferProgramText(row).sourceUrl,/todos-programas\?id_programa=10&cod_programa=5100020260013/);
});

test('detalhes oficiais mantêm descrição integral sem alterar o payload capturado',async()=>{
 const {transferProgramDetails}=require('../lib/transfer-programs');
 const before=global.fetch;
 const description='Texto oficial longo. '.repeat(350);
 const original=raw({descricao:description,nome_programa:'Emendas Parlamentares ? 210V ? CV ? Estrutura��o Produtiva, Promo��o e Fortalecimento da Agricultura Familiar e da Agroecologia.'});
 global.fetch=async()=>Response.json({data:[original],total_pages:1,total_items:1});
 try{const details=await transferProgramDetails(String(original.id_programa),original.cod_programa);assert.equal(details.description,description.trim());assert.match(details.name,/Estruturação Produtiva, Promoção/);assert.ok(original.nome_programa.includes('�'));}
 finally{global.fetch=before;}
});
