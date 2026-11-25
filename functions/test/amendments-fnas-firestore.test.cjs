const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Este teste exige somente o emulador Firestore local.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const amendmentScope=require('../lib/amendment-scope');
amendmentScope.clientAuthor=async(_owner,year)=>({name:'TEST AUTHOR',authorCode:'4360',year});
const {materializeAmendments,readMaterializedAmendments,handleAmendments}=require('../lib/amendments');

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const code='202643600012',config={name:'TEST AUTHOR',year:2026,authorCode:'4360',enabled:true,monitorAllYears:true};
const base={amendment:code,year:2026,beneficiary:'',status:'',date:'',amount:null,payment:false,detail:''};

test('Firestore materializa FNAS isolado, mantém Pago do Portal e conserva registros na falha',async()=>{
  const db=getFirestore(),tenant='fnas-test-'+randomUUID(),other='fnas-other-'+randomUUID();
  const root=db.collection('amendmentMonitors').doc(tenant),scope=digest([config.name,config.year,config.authorCode]);
  const rows={
    discricionarias:[{...base,amendment:'202643600009',id:'discr-proposta-97',source:'discricionarias',objectStage:'proposal',operationKind:'proposal',status:'Aprovada',proposalNumber:'75/2026',amount:480,amendmentAttributedAmount:150}],
    siop:[{...base,id:'siop-1',source:'siop',budgetUnit:'55901',budgetProgrammingCode:'P1',budgetClassificationCode:'D1',budgetAmount:100000,beneficiaryAmount:100000}],
    transparencia:[{...base,id:'portal-1',source:'transparencia',committed:80000,paid:0,remainsPaid:0}],
    fnas:[{...base,id:'fnas-repasse-110001520260001-6900',source:'fnas',beneficiary:'FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL',beneficiaryRole:'fund_recipient',municipality:'Alta Floresta D’Oeste',uf:'RO',status:'Repasse fundo a fundo publicado',amount:50000,paid:null,committed:null,operationKind:'fund_transfer',proposalId:'110001520260001',instrumentId:'6900',coverageStatus:'partial'}],
  };
  await Promise.all(Object.entries(rows).map(([source,found])=>root.collection('sources').doc(`2026-${source}`).set({scope,source,year:2026,rows:found,status:source==='fnas'?'partial':'ok',message:source==='fnas'?'Publicação histórica; cobertura parcial.':'Consulta concluída.',checkedAt:Timestamp.now(),successAt:Timestamp.now()})));
  await materializeAmendments(tenant,config,scope,'v1');
  const first=await readMaterializedAmendments(tenant,config,1,false);
  const amendment=first.rows.find(row=>row.amendment===code);
  const conventional=first.rows.find(row=>row.amendment==='202643600009');
  assert.equal(conventional.financial.metrics.proposals.amount,150);
  assert.equal(conventional.rows[0].proposalNumber,'75/2026');
  assert.equal(amendment.rows.filter(row=>row.source==='fnas').length,1);
  assert.equal(amendment.financial.metrics.paid.amount,0);
  assert.equal(first.sources.find(source=>source.source==='fnas').status,'partial');
  const otherResult=await readMaterializedAmendments(other,config,1,false);
  assert.equal(otherResult.rows.length,0);

  await root.collection('sources').doc('2026-fnas').update({status:'error',message:'Falha simulada; registros anteriores preservados.',checkedAt:Timestamp.now()});
  await materializeAmendments(tenant,config,scope,'v1');
  const preserved=await readMaterializedAmendments(tenant,config,1,false);
  assert.equal(preserved.rows.find(row=>row.amendment===code).rows.filter(row=>row.source==='fnas').length,1);
  assert.equal(preserved.sources.find(source=>source.source==='fnas').status,'error');
  assert.equal(preserved.rows.find(row=>row.amendment===code).financial.metrics.paid.amount,0);

  const uid='fnas-user-'+randomUUID(),runId=`${randomUUID()}-2026-fnas`,rawId=`${runId}-0`;
  const payload=JSON.stringify({encoding:'base64-xlsx',sha256:'a'.repeat(64),data:Buffer.from('PKfixture').toString('base64')});
  const payloadHash=createHash('sha256').update(payload).digest('hex');
  await Promise.all([
    db.collection('tenants').doc(tenant).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'4360'}}),
    db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:tenant}),
    root.collection('connectorRuns').doc(runId).set({source:'fnas',amendments:[code]}),
    root.collection('rawPayloads').doc(rawId).set({connectorRunId:runId,source:'fnas',url:'https://paineis.mds.gov.br/public/tempcontent/fixture/file.xlsx',payloadHash,parts:1}),
    root.collection('rawPayloads').doc(rawId).collection('parts').doc('000000').set({index:0,data:Buffer.from(payload).toString('base64')}),
  ]);
  const request={auth:{uid,token:{email:'fnas@example.test'}},data:{tenantId:tenant,action:'rawPayload',filter:{year:2026},amendment:code,rawId}};
  const evidence=await handleAmendments(request);
  assert.equal(evidence.payload,payload);
  await assert.rejects(handleAmendments({...request,data:{...request.data,tenantId:other}}),{code:'permission-denied'});
});
