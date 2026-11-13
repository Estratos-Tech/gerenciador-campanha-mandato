import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLeanFirestoreRows,createSanitizer,selectOpenPrograms} from '../scripts/firebase-prod-snapshot.mjs';

const emails=new Map([['uid-login','login.real@example.com']]);
const sanitize=createSanitizer({loginEmailsByUid:emails,secret:Buffer.alloc(32,7)});

test('preserva somente o email associado ao login',()=>{
  const login=sanitize({email:'login.real@example.com',contactEmail:'contato.real@example.com'},{path:'users/uid-login',key:'document'});
  assert.equal(login.email,'login.real@example.com');
  assert.match(login.contactEmail,/^dev\+[a-f0-9]+@example\.invalid$/);
});

test('sanitiza documentos, telefone, endereço e credenciais deterministicamente',()=>{
  const input={cpf:'123.456.789-09',cnpj:'12.345.678/0001-90',phone:'+55 61 99999-9999',address:'Rua real',accessToken:'segredo'};
  const first=sanitize(input,{path:'people/p1',key:'document'}),second=sanitize(input,{path:'people/p1',key:'document'});
  assert.deepEqual(first,second);
  assert.notEqual(first.cpf,input.cpf);assert.notEqual(first.cnpj,input.cnpj);assert.notEqual(first.phone,input.phone);assert.notEqual(first.address,input.address);assert.equal(first.accessToken,null);
});

test('preserva estrutura e valores operacionais não sensíveis',()=>{
  const result=sanitize({tenantId:'tenant-1',status:'active',amount:123.45,items:[{year:2026}]},{path:'campaignExpenses/e1',key:'document'});
  assert.deepEqual(result,{tenantId:'tenant-1',status:'active',amount:123.45,items:[{year:2026}]});
});

test('seed lean mantém raízes, fontes do ano e limites determinísticos',()=>{
  const timestamp=value=>({__snapshotType:'timestamp',value});
  const rows=[
    {path:'tenants/tenant-1',data:{name:'Tenant'}},
    {path:'amendmentMonitors/tenant-1',data:{activeScopes:[{year:2025,id:'old'},{year:2026,id:'current'}]}},
    {path:'amendmentMonitors/tenant-1/sources/2025-siop',data:{year:2025,rows:[{id:'old'}]}},
    {path:'amendmentMonitors/tenant-1/sources/2026-siop',data:{year:2026,rows:[{id:'current'}]}},
    {path:'amendmentMonitors/tenant-1/notifications/old',data:{source:'siop',createdAt:timestamp('2026-01-01T00:00:00Z')}},
    {path:'amendmentMonitors/tenant-1/notifications/new',data:{source:'siop',createdAt:timestamp('2026-02-01T00:00:00Z')}},
    {path:'amendmentMonitors/tenant-1/notifications/other',data:{source:'transparencia',createdAt:timestamp('2026-01-15T00:00:00Z')}},
  ];
  const selected=buildLeanFirestoreRows(rows,{tenantId:'tenant-1',year:2026,notificationLimit:2});
  assert.deepEqual(selected.map(row=>row.path),[
    'amendmentMonitors/tenant-1',
    'amendmentMonitors/tenant-1/notifications/new',
    'amendmentMonitors/tenant-1/notifications/other',
    'amendmentMonitors/tenant-1/sources/2026-siop',
    'tenants/tenant-1',
  ]);
  assert.deepEqual(selected.find(row=>row.path==='amendmentMonitors/tenant-1').data.activeScopes,[{year:2026,id:'current'}]);
});

test('seed lean mantém automaticamente todos os programas abertos',()=>{
  const programs=[
    {id:'expired-rp6',status:'expired',windowKind:'amendment',rps:['RP6'],startDate:'2026-01-01'},
    {id:'open-rp6-old',status:'open',windowKind:'amendment',rps:['RP6'],startDate:'2026-02-01'},
    {id:'open-rp6-new',status:'open',windowKind:'amendment',rps:['RP6'],startDate:'2026-03-01'},
    {id:'open-rp7',status:'open',windowKind:'voluntary',rps:['RP7'],startDate:'2026-01-15'},
  ];
  const selected=selectOpenPrograms(programs);
  assert.deepEqual(selected.map(row=>row.id),['open-rp6-old','open-rp6-new','open-rp7']);
});

test('seed lean conecta a baseline de programas ao monitor',()=>{
  const selected=buildLeanFirestoreRows([
    {path:'amendmentMonitors/tenant-1',data:{activeScopes:[]}},
  ],{tenantId:'tenant-1',programBaseline:{path:'amendmentMonitors/tenant-1/sources/programas-transferegov',data:{scope:'program-scope',rows:[{id:'open',status:'open'},{id:'expired',status:'expired'}]}}});
  assert.equal(selected.find(row=>row.path==='amendmentMonitors/tenant-1').data.programScope,'program-scope');
  assert.deepEqual(selected.find(row=>row.path.endsWith('/sources/programas-transferegov')).data.rows,[{id:'open',status:'open'}]);
});
