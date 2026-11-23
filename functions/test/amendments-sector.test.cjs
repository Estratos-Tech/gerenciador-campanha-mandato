const {test}=require('node:test');
const assert=require('node:assert/strict');
const {classifySectorMonitorFailure,collectSectorMonitor,sectorMonitorDelta,sectorMonitorTargets,validateSectorAccess,sectorForAmendment}=require('../lib/amendments-sector');

const monitored=(amendment,budgetUnit)=>({id:`siop-${amendment}-${budgetUnit}`,source:'siop',amendment,budgetUnit,beneficiary:'12.345.678/0001-90',status:'Orçamento / indicação',date:'',amount:null,payment:false});

test('aceita somente endpoint HTTPS do órgão com marcador da emenda',()=>{
  assert.throws(()=>validateSectorAccess('estruturasuas',{token:'x',endpoint:'https://evil.example/api?emenda={amendment}',authMode:'bearer'}),/domínio oficial/);
  assert.throws(()=>validateSectorAccess('simec-fnde',{token:'x',endpoint:'http://simec.mec.gov.br/api/{amendment}',authMode:'bearer'}),/HTTPS/);
  assert.throws(()=>validateSectorAccess('simec-fnde',{token:'x',endpoint:'https://simec.mec.gov.br/api/emendas',authMode:'bearer'}),/\{amendment\}/);
  const saved=validateSectorAccess('simec-fnde',{token:'',endpoint:'',authMode:'bearer'},{token:'old',endpoint:'https://simec.mec.gov.br/api?emenda={amendment}',authMode:'bearer'});
  assert.equal(saved.token,'old');
  assert.equal(saved.endpoint,'https://simec.mec.gov.br/api?emenda={amendment}');
  assert.equal(validateSectorAccess('simec-fnde',{clear:true},{token:'old',endpoint:saved.endpoint}).token,'');
});

test('FNS público descarta credencial antiga e não exige token',async()=>{
  const access=validateSectorAccess('investsus-fns',{token:'token-antigo',endpoint:'https://ignorado.example'},{token:'outro-token'});
  assert.equal(access.token,'');assert.equal(access.endpoint,'');
  await assert.rejects(()=>sectorForAmendment('investsus-fns','202643600007',{year:2026},[]),/CNPJ de beneficiário/);
});

test('API institucional rejeita resposta sem código e não atribui outra emenda',async()=>{
  const original=global.fetch;
  const access=validateSectorAccess('estruturasuas',{token:'key',endpoint:'https://estruturasuas.mds.gov.br/api?emenda={amendment}',authMode:'api-key',headerName:'x-api-key'});
  global.fetch=async()=>({ok:true,json:async()=>({data:[{numeroEmenda:'2026.4360.0008',numeroProposta:'9',objeto:'Outra emenda'}]})});
  try{
    const rows=await sectorForAmendment('estruturasuas','202643600007',{year:2026,sectorAccess:{estruturasuas:access}},[]);
    assert.equal(rows.length,0);
    global.fetch=async()=>({ok:true,json:async()=>({data:[{objeto:'Sem chave'}]})});
    await assert.rejects(()=>sectorForAmendment('estruturasuas','202643600007',{year:2026,sectorAccess:{estruturasuas:access}},[]),/código da emenda/);
  }finally{global.fetch=original;}
});

test('API institucional aceita código completo aninhado e preserva etapa da proposta',async()=>{
  const original=global.fetch;
  const access=validateSectorAccess('simec-fnde',{token:'key',endpoint:'https://simec.mec.gov.br/api?emenda={amendment}',authMode:'bearer'});
  global.fetch=async()=>({ok:true,json:async()=>({records:[{emenda:{numero:'2026.4360.0007'},numeroProposta:'123',objeto:'Escola',situacao:'Aprovada'}]})});
  try{
    const rows=await sectorForAmendment('simec-fnde','202643600007',{year:2026,sectorAccess:{'simec-fnde':access}},[]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].objectStage,'proposal');
  }finally{global.fetch=original;}
});

test('monitor setorial deriva a fonte somente de código e unidade orçamentária SIOP inequívocos',()=>{
  const health='202643600001',social='202643600002',education='202643600003',ambiguous='202643600004';
  const targets=sectorMonitorTargets([
    monitored(health,'36901'),
    {...monitored(health,'36901'),id:'portal-health',source:'transparencia'},
    monitored(social,'55901'),
    monitored(education,'26901'),
    monitored(ambiguous,'36901'),monitored(ambiguous,'55901'),
    monitored('202543600099','36901'),
    monitored('codigo-incompleto','36901'),
  ],2026);
  assert.deepEqual(targets['investsus-fns'].map(item=>item.code),[health]);
  assert.deepEqual(targets.fnas.map(item=>item.code),[social]);
  assert.deepEqual(targets.fnde.map(item=>item.code),[education]);
  assert.deepEqual(targets.estruturasuas,[]);
  assert.deepEqual(targets['simec-fnde'],[]);
  assert.equal(targets['investsus-fns'][0].siopRows.length,1);
});

test('FNAS e FNDE sem contrato confirmado não consultam URL institucional antiga',async()=>{
  const original=global.fetch;
  global.fetch=async()=>{throw new Error('fetch indevido');};
  try{
    for(const source of ['fnas','fnde']){
      await assert.rejects(()=>sectorForAmendment(source,'202643600007',{year:2026,sectorAccess:{[source]:{token:'segredo',endpoint:'https://example.org',authMode:'bearer'}}},[]),/sem contrato oficial/);
      assert.throws(()=>validateSectorAccess(source,{token:'segredo'}),/sem contrato oficial/);
    }
  }finally{global.fetch=original;}
});

test('coleta setorial preserva sucessos e classifica falhas por emenda',async()=>{
  const targets=['202643600001','202643600002','202643600003'].map(code=>({code,siopRows:[monitored(code,'26901')]}));
  const result=await collectSectorMonitor('simec-fnde',targets,{year:2026},async(source,code)=>{
    if(code.endsWith('2'))throw new Error('O SIOP não publicou CNPJ de beneficiário para vínculo seguro.');
    if(code.endsWith('3'))throw new Error('HTTP 503');
    return [{id:'registro-1',source,amendment:code,beneficiary:'Município',status:'Aprovada',date:'',amount:null,payment:false}];
  });
  assert.deepEqual(result.succeededCodes,['202643600001']);
  assert.equal(result.rows.length,1);
  assert.deepEqual(result.failures.map(({code,reason,failureCode})=>({code,reason,failureCode})),[
    {code:'202643600002',reason:'not_linked',failureCode:'OFFICIAL_LINK_NOT_PUBLISHED'},
    {code:'202643600003',reason:'unavailable',failureCode:'HTTP_503'},
  ]);
  assert.ok(result.failures.every(failure=>/^[a-f0-9]{20}$/.test(failure.failureId)&&failure.message));
});

test('diagnóstico setorial é específico e nunca persiste texto livre sensível',()=>{
  const limited=classifySectorMonitorFailure('investsus-fns','202643600007',new Error('Portal público FNS respondeu HTTP 429; token=segredo para CPF 123.456.789-01'));
  assert.equal(limited.failureCode,'HTTP_429_RATE_LIMITED');
  assert.match(limited.message,/HTTP 429/);
  assert.doesNotMatch(JSON.stringify(limited),/segredo|123\.456\.789-01/);
  const unknown=classifySectorMonitorFailure('investsus-fns','202643600007',new Error('token=segredo inesperado'));
  assert.equal(unknown.failureCode,'UNCLASSIFIED_FAILURE');
  assert.doesNotMatch(JSON.stringify(unknown),/segredo/);
  const deferred=classifySectorMonitorFailure('investsus-fns','202643600008',new Error('Coleta FNS adiada ao atingir o orçamento interno de requisições; continuará em uma próxima execução.'));
  assert.equal(deferred.reason,'deferred');assert.equal(deferred.failureCode,'COLLECTION_BUDGET_DEFERRED');assert.match(deferred.message,/continuará/);
});

test('baseline setorial é independente por emenda mesmo quando outra consulta falha',()=>{
  const first=monitored('202643600001','26901'),second=monitored('202643600002','26901');
  const initial=sectorMonitorDelta([],[],[first],[first.amendment]);
  assert.deepEqual(initial.changed,[]);
  assert.deepEqual(initial.baselineCodes,[first.amendment]);
  const next=sectorMonitorDelta([first],initial.baselineCodes,[{...first,status:'Aprovada'},second],[first.amendment,second.amendment]);
  assert.deepEqual(next.changed.map(row=>row.amendment),[first.amendment]);
  assert.deepEqual(next.baselineCodes,[first.amendment,second.amendment]);
});
