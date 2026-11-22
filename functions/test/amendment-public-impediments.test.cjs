const {test}=require('node:test');
const assert=require('node:assert/strict');
const {zipSync}=require('fflate');
const {parseImpedimentWorkbook,impedimentPosition}=require('../lib/amendments-public-impediments');
const {Serializer}=require('@google-cloud/firestore/build/src/serializer');
const c={year:2026,authorCode:'9999'};
function workbook(otherYear=false){
 const headers=['Ano Exercício','Autor (nome)','Número Emenda','Beneficiário','Beneficiário (nome)','Valor Indicado (por Beneficiário)','Valor Impedido (por Beneficiário)','Tipo Impedimento','Justificativa Impedimento (desc.)'];
 const strings=[...headers,'FICTITIOUS AUTHOR','ENTIDADE FICTÍCIA','Pendência documental','Justificativa fictícia'];
 const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
 const shared='<sst>'+strings.map(s=>'<si><t>'+esc(s)+'</t></si>').join('')+'</sst>';
 const header='<row r="5">'+headers.map((_,i)=>`<c r="${String.fromCharCode(65+i)}5" t="s"><v>${i}</v></c>`).join('')+'</row>';
 const row=(n,code)=>`<row r="${n}"><c r="A${n}"><v>${otherYear?2025:2026}</v></c><c r="B${n}" t="s"><v>9</v></c><c r="C${n}"><v>${code}</v></c><c r="D${n}" t="s"><v>99999999000199</v></c><c r="E${n}" t="s"><v>10</v></c><c r="F${n}"><v>100</v></c><c r="G${n}"><v>40</v></c><c r="H${n}" t="s"><v>11</v></c><c r="I${n}" t="s"><v>12</v></c></row>`;
 // The beneficiary string index is deliberately absent: it must not fabricate a CNPJ.
 return zipSync({'xl/sharedStrings.xml':Buffer.from(shared),'xl/worksheets/sheet1.xml':Buffer.from('<worksheet><sheetData>'+header+row(6,'99990001')+row(7,'88880001')+'</sheetData></worksheet>')},{level:6});
}
test('relatório datado preserva o recorte, valor histórico e separação de pagamento',()=>{
 const rows=parseImpedimentWorkbook(workbook(),c,'2026-05-20');assert.equal(rows.length,1);assert.equal(rows[0].amendment,'202699990001');assert.equal(rows[0].amount,40);assert.equal(rows[0].payment,false);assert.match(rows[0].detail,/Retrato histórico, não estado atual/);assert.equal(rows[0].beneficiaryDocument,undefined);
 assert.doesNotThrow(()=>new Serializer({_settings:{ignoreUndefinedProperties:false}}).encodeFields({rows}));
 assert.deepEqual(parseImpedimentWorkbook(workbook(true),c,'2026-05-20'),[]);
});
test('posição é validada pelo nome do arquivo e não pelo horário de consulta',()=>{
 assert.equal(impedimentPosition('https://www.gov.br/planejamento/relatorio-posicao-de-20-de-maio-de-2026.xlsx'),'2026-05-20');
 assert.equal(impedimentPosition('relatorio-posicao-de-31-de-fevereiro-de-2026.xlsx'),null);assert.equal(impedimentPosition('arquivo-sem-data.xlsx'),null);
 assert.throws(()=>parseImpedimentWorkbook(zipSync({'other.xml':Buffer.from('x')}),c,'2026-05-20'),/Estrutura/);
});
