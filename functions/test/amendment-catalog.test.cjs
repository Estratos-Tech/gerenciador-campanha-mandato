const {test}=require('node:test');
const assert=require('node:assert/strict');
const {officialHtml,parseBudgetYears,parseAuthors}=require('../lib/budget-catalog');
const {mandateYears,assertClientAmendment}=require('../lib/amendment-scope');
const {parseAutograph}=require('../lib/amendment-legislative');
test('discovers budget identifiers from the official form, including old exercises',()=>{
 const years=parseBudgetYears(`<select id="parameter__ano"><option value=2015||32>2015</option><option value="2025||149" selected>2025</option></select>`);
 assert.equal(years.get(2015),'32');assert.equal(years.get(2025),'149');
 assert.throws(()=>parseBudgetYears('<html>Serviço indisponível</html>'));
 assert.throws(()=>parseBudgetYears('<select id="parameter__ano"><option value=2025||149><option value=2025||150></select>'));
});
test('retries a transient Câmara HTTP 500 and reads the official page',async()=>{
 const original=global.fetch,html='<select id="parameter__ano"><option value="2026||160">2026</option></select>';
 let calls=0;
 global.fetch=async()=>new Response(++calls===1?'indisponível':html,{status:calls===1?500:200});
 try{assert.equal(await officialHtml('https://www.camara.leg.br/orcamento-da-uniao/loa/emendas'),html);assert.equal(calls,2);}
 finally{global.fetch=original;}
});
test('keeps the Câmara unavailable after a second HTTP 500',async()=>{
 const original=global.fetch;
 let calls=0;
 global.fetch=async()=>{calls++;return new Response('indisponível',{status:500});};
 try{await assert.rejects(officialHtml('https://www.camara.leg.br/orcamento-da-uniao/loa/emendas'),/Consulta da Câmara indisponível \(HTTP 500\)/);assert.equal(calls,2);}
 finally{global.fetch=original;}
});
test('author identity is keyed by official code, preserves same-name authors and rejects conflicts',()=>{
 const rows=parseAuthors([{codAutor:'1234',nomAbrevAutor:'Nome'},{codAutor:'5678',nomAbrevAutor:'Nome'},{codAutor:'1234',nomAbrevAutor:'Nome'}],2025);
 assert.equal(rows.length,2);assert.equal(rows[0].year,2025);
 assert.throws(()=>parseAuthors([{codAutor:'1234',nomAbrevAutor:'A'},{codAutor:'1234',nomAbrevAutor:'B'}],2025));
 assert.throws(()=>parseAuthors([{codAutor:'',nomAbrevAutor:'Nome'}],2025));
});
test('mandate years include all historical terms, exclude gaps and unpublished/future budgets',()=>{
 const terms=[{id:55,start:'2015-02-01',end:'2019-01-31'},{id:57,start:'2023-02-01',end:'2027-01-31'}];
 assert.deepEqual(mandateYears(terms,[2014,2015,2019,2020,2023,2024,2025,2026,2027],2026),[2026,2025,2024,2023,2019,2015]);
 assert.deepEqual(mandateYears([], [2025],2026),[]);
});
test('client scope rejects other authors, other years and abbreviated identifiers',()=>{
 assert.doesNotThrow(()=>assertClientAmendment('202543600004',2025,'4360'));
 for(const code of ['202543610004','202443600004','43600004','2025436000049'])assert.throws(()=>assertClientAmendment(code,2025,'4360'));
});
const row=(code,title)=>`<tr class='g-table__row'><td data-th='Emenda'><span>${code}</span></td><td data-th='Título/Subtítulo'>${title}</td><td data-th='Valor'>100,00</td></tr>`;
const page=`<h2 class="titulo-secao print">2025 - Redação Final - Autógrafo</h2>Exibindo resultados de 1 a 2 de 2 encontrados${row('4360 0004','<span class="título_subtitulo">Transferências especiais</span>')}${row('4360 0005','Outra ação')}`;
test('legislative evidence requires matching year, final-stage document and complete page',()=>{
 const result=parseAutograph(page,2025);
 assert.equal(result.total,2);assert.equal(result.items[0].code,'202543600004');assert.equal(result.items[1].title,'Outra ação');
 assert.throws(()=>parseAutograph(page,2024));
 assert.throws(()=>parseAutograph(page.replace('Autógrafo','Projeto'),2025));
 assert.throws(()=>parseAutograph(page.replace('1 a 2 de 2','1 a 3 de 3'),2025));
});
