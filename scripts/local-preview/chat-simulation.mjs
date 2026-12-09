/** Explicit fixtures only: no database client, key lookup or outgoing network. */
export function createChatSimulation(backend){
 const actor={uid:'synthetic-chat-user',tenantId:'synthetic-chat-workspace',scope:'fixture:1',modules:['agenda','emendas','pesquisa']};
 const result=(data)=>({status:'partial',data,asOf:'2026-12-09T12:00:00Z',evidence:[{source:'Simulação local — fonte fictícia'}],warnings:['Dados sintéticos de teste; nenhum valor ou registro representa um gabinete real.']});
 const reader=backend.createChatDataReader({
  workspace:async()=>({name:'Gabinete fictício de demonstração'}),
  records:async()=>({records:[{id:'event-fixture',title:'Visita de demonstração',startsAt:'2026-12-09T14:00:00-03:00',address:'Local fictício',source:'Fixture local'}],notice:'Dados fictícios de teste.'}),
  budget:async(_actor,year)=>result({year,total:2,metrics:null,records:[{amendment:'SINTÉTICA-01',status:'Demonstração'}]}),
  tracking:async()=>({status:'partial',proposition:{id:'123',title:'Proposição fictícia',url:'',summary:'Somente demonstração'},movements:[{officialId:'fixture',description:'Etapa fictícia'}],warnings:['Tramitação sintética; não é uma proposição oficial.']}),
  research:()=>({query:async()=>({rows:[{id:'fixture',title:'Documento fictício',text:'SUS e saúde mental em fixture local',date:'2026-12-09',coverageWarnings:['Fixture sintética']}],canContinue:false,status:'partial',warning:'Fonte simulada.'}),close:async()=>{},dispose:()=>{}}),
 });
 const model=backend.createGeminiChatModel({getConfig:async()=>({apiKey:'synthetic-not-a-credential',model:'synthetic-not-a-model'}),fetcher:async(_url,init)=>{
  const body=JSON.parse(init.body);
  if(body.generation_config?.tool_choice==='none')return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Consulta de demonstração concluída. Confira os dados fictícios e os limites abaixo.'}]}]});
  const question=String(body.input[0].content[0].text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const calls=[];const add=(name,args)=>calls.push({type:'function_call',id:'fixture-'+calls.length,name,arguments:args});
  if(/\b(pague|pagar|agende|crie|apague|cadastre)\b/.test(question))add('agenda.create',{});
  else {
   if(question.includes('agenda'))add('consult_records',{module:'agenda'});
   if(question.includes('emenda'))add('get_budget_summary',{year:Number(question.match(/20\d{2}/)?.[0]||2026)});
   if(question.includes('tramita'))add('get_proposition',{house:'camara',id:'123'});
   if(!calls.length)add('get_my_workspace',{});
  }
  return Response.json({status:'requires_action',steps:calls});
 }});
 const engine=backend.createReadChat({authorize:async()=>actor,read:reader,model});
 return {async ask(input,channel='site',signal){
  const response=await engine.ask({uid:actor.uid,channel},input,signal);
  for(const r of response.toolResults)r.result.evidence=[{source:'Simulação local — fonte fictícia'}];
  return {...response,simulation:true};
 }};
}
export function createChatSimulationApi(backend,{origin,authorize}={}){
 const simulation=createChatSimulation(backend),base=new URL(origin);
 if(base.protocol!=='http:'||base.hostname!=='127.0.0.1')throw Error('Simulação somente em loopback.');
 return async(req,res,next)=>{
  if(req.url?.split('?')[0]!=='/__preview/chat')return next();
  const send=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
  if(req.method!=='POST'||req.headers.host!==base.host||req.headers.origin!==base.origin||!String(req.headers['content-type']).startsWith('application/json'))return send(403,{error:'Requisição de simulação não autorizada.'});
  const controller=new AbortController();res.once('close',()=>{if(!res.writableEnded)controller.abort();});
  try{
   let body='';for await(const chunk of req){body+=chunk.toString('utf8');if(Buffer.byteLength(body)>9000)throw Error('Pergunta acima do limite.');}
   const input=JSON.parse(body);if(authorize)await authorize(req,input);
   if(Object.keys(input).some(k=>!['message','tenantId','channel'].includes(k)))throw Error('Argumentos de simulação inválidos.');
   if(input.channel&&!['site','whatsapp'].includes(input.channel))throw Error('Canal inválido.');
   const result=await simulation.ask({message:input.message},input.channel||'site',controller.signal);send(200,result);
  }catch(error){send([401,403].includes(error.httpStatus)?error.httpStatus:error.code==='permission-denied'?403:400,{error:error.message||'Não foi possível executar a simulação.'});}
 };
}
