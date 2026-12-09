import type {Program,ProgramDetails,ProgramSnapshot,ProgramSource} from '../../lib/stitch-programs';
export type ProgramScenario='normal'|'partial'|'empty'|'unavailable'|'denied'|'malformed'|'detail-error';
export const programsClock='2026-12-07T12:00:00-03:00';
const templates=[
 ['014','Estruturação de Unidades Especializadas (Equipamentos & UTI)','Saúde','Fundo a Fundo','2026-12-10','RP6'],
 ['088','Mobilidade Urbana e Pavimentação Estruturante','Cidades','Convênio','2026-12-13','RP7'],
 ['031','Caminho da Escola — Ônibus Escolares Acessíveis','Educação','Convênio','2026-12-25','RP6'],
 ['019','Patrulha Mecanizada e Estradas Vicinais','Agricultura','Convênio','2026-12-31','RP8'],
 ['007','Areninhas Esportivas e Iluminação de Campos','Esporte','Convênio','2027-01-15','RP2'],
 ['002','Incremento Temporário ao Custeio da Atenção Primária','Saúde','Fundo a Fundo','2026-11-30','RP6'],
];
export function programExamples():Program[]{return templates.map(([id,name,ministry,instrument,endDate,rp],i)=>{
 const days=Math.round((Date.parse(endDate)-Date.parse('2026-12-07'))/86400000);
 return {id:`synthetic-${id}-amendment`,sourceId:`synthetic-${id}`,code:`DEMO-2026-${id}`,name,year:2026,publicationDate:i===5?'':'2026-12-01',ministry,instrument,eligibilities:['Administração Pública Municipal'],states:['SP'],rps:i===5?['RP6','RP8']:[rp],rpEvidence:i===4?'RP2 inferido da janela voluntária neste exemplo.':i===5?'Fonte sintética informa emenda, sem distinguir RP6 de RP8.':'Classificação publicada no exemplo sintético.',windowKind:i===4?'voluntary':'amendment',windowLabel:i===4?'Proposta voluntária':'Emenda parlamentar',startDate:days<0?'2026-11-01':'2026-12-01',endDate,status:days<0?'expired':days<=30?'closing':'open',daysToDeadline:days,sourceUrl:'',matchedAmendments:[],matches:[],budgetAction:'Ação demonstrativa',actionCode:'DEMO',executor:'Órgão demonstrativo',qualification:'Exemplo sintético; não comprova elegibilidade ou aptidão municipal.'};
 });}
export function createProgramFixture(tenantId:string,uid:string){const reads=new Set<string>();
 const source:ProgramSource & {scenario:ProgramScenario}={scenario:'normal',async list(year){
 await new Promise(r=>setTimeout(r,160));
 if(!tenantId||!uid||source.scenario==='denied')throw new Error('permission-denied');
 if(source.scenario==='unavailable')throw new Error('unavailable');
 if(source.scenario==='malformed')return {year:1900};
 if(!Number.isInteger(year)||year<2009||year>2027)throw new Error('invalid-argument');
 const examples=source.scenario==='empty'?[]:programExamples();
 const value:ProgramSnapshot={year,monitorYear:2026,uf:'SP',checkedAt:programsClock,partial:source.scenario==='partial',programs:year===2026?examples:[],programNotifications:year===2026?examples.slice(0,4).map((program,i)=>({id:String(i+1).padStart(64,'0'),title:i===0?'Nova janela publicada':'Atualização de programa monitorado',note:'Mudança demonstrativa posterior à baseline; nenhum envio realizado.',read:reads.has(String(i+1).padStart(64,'0')),createdAt:`2026-12-0${7-i}T12:00:00-03:00`,program})):[]};return value;
 },async details(program,notificationId){
 await new Promise(r=>setTimeout(r,120));if(!tenantId||!uid||source.scenario==='denied')throw new Error('permission-denied');if(source.scenario==='detail-error')throw new Error('unavailable');
 const p=programExamples().find(v=>v.sourceId===program.sourceId&&v.code===program.code&&v.year===program.year);
 if(!p||notificationId&&!['1','2','3','4'].map(v=>v.padStart(64,'0')).includes(notificationId))throw new Error('permission-denied');
 const d:ProgramDetails={sourceId:p.sourceId,code:p.code,year:p.year,name:p.name,description:`Exemplo sintético de ${p.name.toLocaleLowerCase('pt-BR')}. Descrição demonstrativa para revisão visual.`,observation:'Nenhum vínculo, teto financeiro ou aptidão municipal foi verificado.',selectionCriteria:'Conferir critérios completos na fonte oficial antes de qualquer proposta.',ministry:p.ministry,instruments:[p.instrument],eligibilities:p.eligibilities,states:p.states,budgetAction:p.budgetAction,actionCode:p.actionCode,sourceUrl:'',windows:[{kind:p.windowKind,label:p.windowLabel,startDate:p.startDate,endDate:p.endDate,status:p.status,daysToDeadline:p.daysToDeadline}]};return d;
 },async markRead(id){if(!tenantId||!uid||source.scenario==='denied')throw new Error('permission-denied');if(source.scenario==='unavailable')throw new Error('unavailable');if(!['1','2','3','4'].map(v=>v.padStart(64,'0')).includes(id))throw new Error('permission-denied');reads.add(id);}};return source;}
