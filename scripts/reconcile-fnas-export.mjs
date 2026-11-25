/** Read-only, exact-key FNAS reconciliation. The PDF is a dated link, not a current status feed. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import ExcelJS from 'exceljs';

const [workbookPath,outputPath='.local/fnas-review/reconciliation.json']=process.argv.slice(2);
if(!workbookPath)throw Error('Uso: node scripts/reconcile-fnas-export.mjs <exportacao-fnas.xlsx> [saida.json]');
const pdfUrl='https://fnas.mds.gov.br/wp-content/uploads/2026/03/ENTES-PENDENTES_09.03.26-1.pdf';
const pdfResponse=await fetch(pdfUrl,{signal:AbortSignal.timeout(30000)});
if(!pdfResponse.ok)throw Error(`Publicação FNAS indisponível: HTTP ${pdfResponse.status}`);
const pdf=Buffer.from(await pdfResponse.arrayBuffer());
const pdfText=execFileSync('pdftotext',['-layout','-','-'],{input:pdf,maxBuffer:20_000_000}).toString('utf8');
const historical=pdfText.split('\n').filter(line=>line.includes('DR. FERNANDO MÁXIMO')&&line.includes('43600012')).map(line=>{
  const match=/43600012\s+(\d)\s+(\d{15}|-)\s+/.exec(line);
  return match?{gnd:match[1],programming:match[2]}:null;
}).filter(Boolean);
if(historical.length<1||historical.some(item=>item.programming!=='-'&&!/^\d{15}$/.test(item.programming)))throw Error('Vínculos da publicação não reconhecidos.');
const links=new Map(historical.filter(item=>item.programming!=='-').map(item=>[item.programming,item]));
const xlsx=await readFile(workbookPath);
const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(xlsx);
const sheet=workbook.worksheets[0];
const expected=['IBGE','UF','Município','Bloco','Tipo de Execução','Tipo do Programa','Grupo 1','Grupo 2','Região','Entidade','OB SIAFI','Sigla Partido Político','Nome Partido','Nome Parlamentar','Ordem Bancária','Programação','GND','Tipo Emenda','Valor de Repasse'];
const header=sheet.getRow(1).values.slice(1).map(String);
if(JSON.stringify(header)!==JSON.stringify(expected))throw Error('Esquema da exportação FNAS mudou; nenhuma atribuição efetuada.');
const matched=[],seen=new Set();
sheet.eachRow((row,index)=>{
  if(index===1)return;
  const cells=row.values.slice(1),programming=String(cells[15]??'').trim(),link=links.get(programming);
  if(!link)return;
  const author=String(cells[13]??'').toUpperCase();
  if(author!=='FERNANDO RODRIGUES MÁXIMO'||String(cells[16]??'')!==link.gnd)throw Error(`Vínculo divergente na linha ${index}; nenhuma atribuição efetuada.`);
  const ob=String(cells[14]??''),value=Number(cells[18]);
  if(!/^\d+$/.test(ob)||!Number.isFinite(value)||value<=0)throw Error(`Valor ou OB inválido na linha ${index}.`);
  const key=`${programming}:${ob}`;
  if(seen.has(key))throw Error(`Repasse duplicado: ${key}`);
  seen.add(key);
  matched.push({amendment:'202643600012',source:'fnas',operationKind:'fund_transfer',programming,gnd:link.gnd,municipality:String(cells[2]??''),uf:String(cells[1]??''),receivingFund:String(cells[9]??''),orderBank:ob,value,workbookRow:index});
});
const result={checkedAt:new Date().toISOString(),workbook:{sha256:createHash('sha256').update(xlsx).digest('hex'),rows:sheet.rowCount-1,sourceUrl:'https://paineis.mds.gov.br/public/extensions/RFF/microdados-emendas.html'},historicalLink:{sourceUrl:pdfUrl,sha256:createHash('sha256').update(pdf).digest('hex'),publicationDate:'2026-03-09',rows:historical.length,programmingNumbers:links.size},matchedCount:matched.length,unmatchedProgramming:[...links.keys()].filter(id=>!matched.some(row=>row.programming===id)),matched,coverage:'partial; PDF histórico de pendências + exportação pública atual. Não confirma ausência dos demais repasses nem situação atual das programações.',financialRule:'Valor de repasse FNAS não substitui Pago por esta emenda calculado pelo Portal da Transparência.'};
const operationalRows=matched.map(item=>({id:`fnas-repasse-${item.programming}-${item.orderBank}`,source:'fnas',amendment:item.amendment,year:2026,beneficiary:item.receivingFund,beneficiaryRole:'fund_recipient',municipality:item.municipality,uf:item.uf,status:'Repasse fundo a fundo publicado',date:'',amount:item.value,payment:false,paid:null,committed:null,operationKind:'fund_transfer',proposalId:item.programming,proposalNumber:item.programming,instrumentId:item.orderBank,expenseGroup:item.gnd,detail:`Ordem bancária ${item.orderBank}; programação ${item.programming}. Vínculo com a emenda publicado pelo FNAS em 09/03/2026. Repasse não substitui o total pago da emenda no Portal da Transparência.`,coverageStatus:'partial',coverageMessage:'Vínculo da programação derivado de publicação histórica do FNAS; exportação de repasses sem código de emenda e sem cobertura integral.'}));
await mkdir(outputPath.split('/').slice(0,-1).join('/')||'.',{recursive:true});
await writeFile(outputPath,JSON.stringify(result,null,2));
await writeFile(outputPath.replace(/\.json$/,'.rows.json'),JSON.stringify(operationalRows,null,2));
console.log(JSON.stringify({historical:historical.length,linked:links.size,matched:matched.length,unmatched:result.unmatchedProgramming.length,outputPath}));
