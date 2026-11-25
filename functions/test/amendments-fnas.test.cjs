const test=require('node:test');
const assert=require('node:assert/strict');
const ExcelJS=require('exceljs');
const {parseFnasPublication,parseFnasWorkbook,parseFnasProgramWorkbook,reconcileFnasRecords,reconcileFnasPublicPrograms,mergeFnasRows,selectFnasSnapshot}=require('../lib/amendments-fnas');
const {validAmendmentRawId}=require('../lib/amendments-core');

const HEADERS=['IBGE','UF','Município','Bloco','Tipo de Execução','Tipo do Programa','Grupo 1','Grupo 2','Região','Entidade','OB SIAFI','Sigla Partido Político','Nome Partido','Nome Parlamentar','Ordem Bancária','Programação','GND','Tipo Emenda','Valor de Repasse'];
const PROGRAM_HEADERS=['TEMPO DE CADASTRO','ANO','AUTOR','EMENDA','TIPO EMENDA','IBGE','UF','ENTE','PORTE','CNPJ','ESFERA','PROGRAMA','PROGRAMAÇÃO','PROCESSO SEI','GND','VALOR PROGRAMADO','PTRES','PLANO INTERNO','FONTE','NE SIAFI','DATA NE SIAFI','VALOR EMPENHADO','AGÊNCIA','CONTA CORRENTE','OB PGTO','DATA OB PGTO','VALOR PAGO','OBJETO','SISTEMA','SITUAÇÃO PROGRAMAÇÃO','Nº PARCERIA','DATA CADASTRO','DIAS CADASTRO'];
const line="2026 RO ALTA FLORESTA D'OESTE MUNICIPAL DR. FERNANDO MÁXIMO 43600012 3 110001520260001 CADASTRADA 50.000,00 R$";
const workbookRow=(bankOrder='6900',gnd='3',city="Alta Floresta D'Oeste")=>['110001','RO',city,'','','','','','','FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL','','','','FERNANDO RODRIGUES MÁXIMO',bankOrder,'110001520260001',gnd,'',50000];
async function workbook(rows){const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('FNAS');sheet.addRow(HEADERS);rows.forEach(row=>sheet.addRow(row));return Buffer.from(await book.xlsx.writeBuffer());}
const programRow=(overrides={})=>{const row=['Maior 60 dias',2026,'DR. FERNANDO MÁXIMO','202643600012','EMENDAS INDIVIDUAIS','110001','RO',"ALTA FLORESTA D'OESTE",'PEQUENO II','20973142000142','MUNICIPAL','ESTRUTURAÇÃO','110001520260001','71000000000000000',3,50000,'267038','0219','1000000000','404519','29/04/2026',50000,'21733','274445','6900','09/06/2026',50000,'INCREMENTO TEMPORÁRIO','ESTRUTURASUAS','PROGRAMAÇÃO COM OB EFETIVADA','202600023794',new Date('2026-06-09T12:00:00Z'),168];for(const [key,value] of Object.entries(overrides))row[Number(key)-1]=value;return row;};
async function programWorkbook(rows){const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Programações');sheet.addRow(PROGRAM_HEADERS);rows.forEach(row=>sheet.addRow(row));return Buffer.from(await book.xlsx.writeBuffer());}

test('painel público vincula emenda à programação e distingue OB de programação sem OB',async()=>{
  const withoutOb=programRow({13:'110001520260002',16:100000,22:50000,25:'-',26:'-',27:'-',30:'PROGRAMAÇÃO EMPENHADA',31:'Não se aplica'});
  const programs=await parseFnasProgramWorkbook(await programWorkbook([programRow(),withoutOb]),2026,['202643600012']);
  const repasses=await parseFnasWorkbook(await workbook([workbookRow()]));
  const result=reconcileFnasPublicPrograms(programs.rows,repasses.rows,2026);
  assert.equal(result.programmingCount,2);assert.equal(result.transferCount,1);assert.equal(result.rows.length,2);
  const repasse=result.rows.find(row=>row.operationKind==='fund_transfer'),pending=result.rows.find(row=>row.operationKind==='fund_programming');
  assert.equal(repasse.amendment,'202643600012');assert.equal(repasse.amount,50000);assert.equal(repasse.paid,null);assert.equal(repasse.dateKind,'bank_order');
  assert.equal(repasse.beneficiaryDocument,'20973142000142');assert.match(repasse.detail,/CNPJ 20973142000142 publicado no cadastro/);
  assert.equal(pending.amount,100000);assert.equal(pending.committed,50000);assert.equal(pending.paid,null);assert.equal(pending.beneficiaryRole,'programmed_entity');
  assert.equal(pending.beneficiaryDocument,'20973142000142');
});

test('painel público falha fechado em OB divergente, duplicidade e esquema alterado',async()=>{
  const programs=(await parseFnasProgramWorkbook(await programWorkbook([programRow()]),2026,['202643600012'])).rows;
  const badRepasse=(await parseFnasWorkbook(await workbook([workbookRow('6901')]))).rows;
  assert.throws(()=>reconcileFnasPublicPrograms(programs,badRepasse,2026),/Vínculo FNAS divergente/);
  assert.throws(()=>reconcileFnasPublicPrograms(programs,[],2026),/OB publicada sem repasse conciliado/);
  await assert.rejects(parseFnasProgramWorkbook(await programWorkbook([programRow(),programRow()]),2026,['202643600012']),/Programação FNAS duplicada/);
  const changed=await programWorkbook([programRow()]);const book=new ExcelJS.Workbook();await book.xlsx.load(changed);book.worksheets[0].getCell('D1').value='EMENDA ALTERADA';
  await assert.rejects(parseFnasProgramWorkbook(Buffer.from(await book.xlsx.writeBuffer()),2026,['202643600012']),/Esquema da exportação de programações FNAS mudou/);
});

test('duas OBs publicadas para uma programação são dois repasses sem duplicar a programação',async()=>{
  const programs=(await parseFnasProgramWorkbook(await programWorkbook([programRow({16:100000,22:100000}),programRow({16:100000,22:100000,25:'6901',27:50000})]),2026,['202643600012'])).rows;
  const repasses=(await parseFnasWorkbook(await workbook([workbookRow(),workbookRow('6901')]))).rows;
  const result=reconcileFnasPublicPrograms(programs,repasses,2026);
  assert.equal(result.programmingCount,1);assert.equal(result.transferCount,2);assert.equal(result.pendingCount,0);
  assert.deepEqual(result.rows.map(row=>row.instrumentId),['6900','6901']);
});

test('FNAS concilia programação, GND, UF, município e autor; duas OBs são dois repasses, sem pagamento da emenda',async()=>{
  const links=parseFnasPublication(line,2026,['202643600012']);
  const parsed=await parseFnasWorkbook(await workbook([workbookRow(),workbookRow('6901')]));
  const result=reconcileFnasRecords(links,parsed.rows,2026);
  assert.equal(result.rows.length,2);
  assert.deepEqual(result.rows.map(row=>row.instrumentId),['6900','6901']);
  assert.ok(result.rows.every(row=>row.source==='fnas'&&row.operationKind==='fund_transfer'&&row.payment===false&&row.paid===null&&row.coverageStatus==='partial'));
  assert.deepEqual(result.unmatchedProgramming,[]);
});

test('FNAS recusa divergência de GND ou município e não atribui linha sem programação oficial',async()=>{
  const links=parseFnasPublication(line,2026,['202643600012']);
  const wrongGnd=(await parseFnasWorkbook(await workbook([workbookRow('6900','4')]))).rows;
  assert.throws(()=>reconcileFnasRecords(links,wrongGnd,2026),/Vínculo FNAS divergente/);
  const wrongCity=(await parseFnasWorkbook(await workbook([workbookRow('6900','3','Porto Velho')]))).rows;
  assert.throws(()=>reconcileFnasRecords(links,wrongCity,2026),/Vínculo FNAS divergente/);
  assert.deepEqual(reconcileFnasRecords([],wrongCity,2026).rows,[]);
});

test('FNAS falha fechado se o esquema da planilha mudar ou se uma OB se repetir',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('FNAS');sheet.addRow([...HEADERS.slice(0,-1),'Pagamento da emenda']);sheet.addRow(workbookRow());
  await assert.rejects(parseFnasWorkbook(Buffer.from(await book.xlsx.writeBuffer())),/Esquema da exportação FNAS mudou/);
  const links=parseFnasPublication(line,2026,['202643600012']);
  const rows=(await parseFnasWorkbook(await workbook([workbookRow(),workbookRow()]))).rows;
  assert.throws(()=>reconcileFnasRecords(links,rows,2026),/Repasse FNAS duplicado/);
});

test('snapshot FNAS seleciona somente tenant, ano e emenda correspondentes; conserva repasse anterior como parcial',()=>{
  const current={id:'fnas-repasse-1-6900',source:'fnas',amendment:'202643600012',year:2026,coverageStatus:'partial'};
  const previous={id:'fnas-repasse-2-6901',source:'fnas',amendment:'202643600012',year:2026};
  const rows=mergeFnasRows([current],[current,previous]);
  assert.equal(rows.length,2);
  assert.match(rows[1].coverageMessage,/coleta anterior preservado/);
  const pending={id:'fnas-programacao-110001520260002',proposalId:'110001520260002',source:'fnas',amendment:'202643600012',year:2026,operationKind:'fund_programming'};
  const paid={id:'fnas-repasse-110001520260002-6902',proposalId:'110001520260002',source:'fnas',amendment:'202643600012',year:2026};
  assert.deepEqual(mergeFnasRows([paid],[pending]).map(row=>row.id),[paid.id]);
  const earlierOb={...paid,id:'fnas-repasse-110001520260002-6901',operationKind:'fund_transfer'};
  assert.deepEqual(mergeFnasRows([paid],[earlierOb]).map(row=>row.id),[paid.id,earlierOb.id]);
  const data={source:'fnas',scope:'escopo-a',year:2026,status:'partial',message:'Cobertura parcial',rows,connectorRunId:'execucao'};
  assert.equal(selectFnasSnapshot(data,'escopo-b',2026,'202643600012'),null);
  assert.equal(selectFnasSnapshot(data,'escopo-a',2025,'202643600012'),null);
  assert.equal(selectFnasSnapshot(data,'escopo-a',2026,'202643600006').rows.length,0);
  assert.equal(selectFnasSnapshot(data,'escopo-a',2026,'202643600012').rows.length,2);
});

test('referências brutas aceitam execuções do monitor sem aceitar caminhos arbitrários',()=>{
  const uuid='01234567-89ab-cdef-0123-456789abcdef';
  assert.equal(validAmendmentRawId(`${uuid}-2026-fnas-0`),true);
  assert.equal(validAmendmentRawId(`${uuid}-0`),true);
  assert.equal(validAmendmentRawId(`${uuid}-2026-fnas-../../0`),false);
});
