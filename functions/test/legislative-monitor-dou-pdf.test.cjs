const {test}=require('node:test'),assert=require('node:assert/strict');
const {extractDouPageActs}=require('../lib/legislative-monitor-dou-pdf');
const {buildDouActIdentity}=require('../lib/legislative-monitor-dou-identity');
const meta={date:'2026-11-23',edition:'219',section:'do1',page:149,journalCode:'515'};
const item=(text,y,x=50,width=500)=>({text,x,y,width,height:10});
const header=[item('Ministério da Saúde',60),item('GABINETE DO MINISTRO',80)];
const title='PORTARIA GM/MS Nº 12.515, DE 19 DE NOVEMBRO DE 2026';
const first=[item(title,100),item('Altera os critérios do Sistema Único de Saúde.',120),item('O MINISTRO DE ESTADO DA SAÚDE resolve:',140),item('Art. 1º O SUS aplica estes critérios.',160)];
const footer=item('Documento assinado digitalmente. código 05152026112300149',770);
test('PDF separa ato confirmado do seguinte e usa a mesma identidade dos campos HTML',()=>{
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first,item('PORTARIA GM/MS Nº 12.516, DE 19 DE NOVEMBRO DE 2026',200),item('Nomeia servidor fictício para saúde mental.',220),footer]},meta);
 assert.equal(result.acts.length,1);const act=result.acts[0];
 assert.equal(act.identity.id,buildDouActIdentity({...meta,title,hierarchy:['Ministério da Saúde','Gabinete do Ministro']}).id);
 assert.match(act.body,/SUS/);assert.doesNotMatch(act.body,/saúde mental|12\.516/);
 assert.equal(act.page,149);assert.equal(act.identity.method,'derived-official-fields-v1');
});
test('atos em duas colunas são segmentados sem cruzar ementas e corpos',()=>{
 const right=[
  item('PORTARIA GM/MS Nº 12.516, DE 19 DE NOVEMBRO DE 2026',100,330,210),
  item('Altera critérios de outra ação do SUS.',120,330,210),
  item('O MINISTRO DE ESTADO DA SAÚDE resolve:',140,330,210),
  item('Art. 1º Aplicam-se critérios distintos.',160,330,210),
 ];
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first.map(x=>({...x,width:210})),...right,footer]},meta);
 assert.equal(result.acts.length,2);
 const leftAct=result.acts.find(a=>a.identity.number==='12515'),rightAct=result.acts.find(a=>a.identity.number==='12516');
 assert.ok(leftAct);assert.ok(rightAct);
 assert.match(leftAct.body,/SUS aplica estes critérios/);assert.doesNotMatch(leftAct.body,/critérios distintos|outra ação/);
 assert.match(rightAct.body,/critérios distintos/);assert.doesNotMatch(rightAct.body,/SUS aplica estes critérios/);
 assert.notEqual(leftAct.identity.id,rightAct.identity.id);
 assert.equal(leftAct.complete,false);assert.equal(rightAct.complete,false,'a outra coluna não fecha uma continuação');
});
test('uma continuação sem título na coluna vizinha não é anexada ao ato identificado',()=>{
 const right=[item('Trecho independente de outra matéria.',170,330,210),item('Outro parágrafo separado.',190,330,210),item('Conteúdo alheio continua.',210,330,210),item('Fecho de outra matéria.',230,330,210)];
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first.map(x=>({...x,width:210})),...right,footer]},meta);
 assert.equal(result.acts.length,1);
 assert.doesNotMatch(result.acts[0].body,/outra matéria|outra coluna/);
 assert.equal(result.acts[0].complete,false);
});
test('sem órgão oficial, ementa normativa ou número válido não inventa ato elegível',()=>{
 for(const items of [first,[...header,item('PORTARIA GM/MS Nº 12515',100),...first.slice(1)],[item('Empresa particular',60),...first]]) assert.equal(extractDouPageActs({width:600,height:800,items:[...items,footer]},meta).acts.length,0);
});
test('último segmento elegível pode confirmar novidade, mas continuidade não lida fica explícita',()=>{
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first,footer]},meta);
 assert.equal(result.acts.length,1);assert.equal(result.acts[0].complete,false);
 assert.match(result.acts[0].warnings.join(' '),/continuidade|parcial/i);
 assert.equal(result.acts[0].occurredAt,undefined);assert.equal(result.acts[0].publishedAfter,undefined);
});
test('troca de ministério interrompe a herança do emissor e retificação não é fundida ao ato',()=>{
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first,item('Ministério da Educação',200),item('PORTARIA GM/MS Nº 12.516, DE 19 DE NOVEMBRO DE 2026',220),item('Altera critérios do SUS sobre saúde mental.',240),footer]},meta);
 assert.equal(result.acts.length,1);assert.doesNotMatch(result.acts[0].body,/saúde mental|Educação/);
});
test('referência a outra portaria no começo da linha continua no corpo do ato',()=>{
 const result=extractDouPageActs({width:600,height:800,items:[...header,...first,item('Portaria GM/MS nº 9.760, de 26 de dezembro de 2025 e suas alterações.',180),item('Art. 2º Recursos para saúde mental.',200),footer]},meta);
 assert.equal(result.acts.length,1);assert.match(result.acts[0].body,/Art\. 2º Recursos para saúde mental/);
});
