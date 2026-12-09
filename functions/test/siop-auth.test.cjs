const {test}=require('node:test');const assert=require('node:assert/strict');
const {siopAccessToken,siopCredentials,siop,testSiopItemsConnection}=require('../lib/amendments-core');
test('SIOP connection probe checks the authorized author with a small query',async()=>{
 const original=global.fetch;
 try{
  for(const [payload,expected] of [[{data:{itens:[{classificacao:{autor:1,exercicio:2025}}]}},true],[{data:{itens:[{classificacao:{autor:2,exercicio:2025}}]}},false],[{data:{itens:[]},errors:[{message:'rejected'}]},false]]){
   global.fetch=async(url,init)=>{assert.match(String(url),/\/impositivo\/itens\/api$/);assert.equal(init.headers.Authorization,'Bearer synthetic-probe-token');assert.doesNotMatch(JSON.parse(init.body).query,/beneficiario|detalhamento|valor/);return new Response(JSON.stringify(payload));};
   assert.equal(await testSiopItemsConnection({year:2025,authorCode:'0001',siopToken:'synthetic-probe-token'}),expected);
  }
 }finally{global.fetch=original;}
});
test('SIOP waits only after a newly issued token is rejected as not yet active',async()=>{
 const original=global.fetch,delays=[];let logins=0,queries=0;
 global.fetch=async url=>String(url).includes('/login/')?(logins++,new Response(JSON.stringify('abcdefghijklmnopqrstuv'))):new Response(JSON.stringify(++queries<4?{errors:[{message:'token used before issued'}]}:{data:{itens:[]}}));
 try{assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},async ms=>{delays.push(ms);}),[]);assert.equal(logins,1);assert.equal(queries,4);assert.deepEqual(delays,[5000,5000,5000]);}
 finally{global.fetch=original;}
});
test('SIOP preserves, replaces and removes credentials without mixing users',()=>{
 const old={siopCpf:'12345678901',siopPassword:'old secret'};
 assert.deepEqual(siopCredentials({},old),old);
 assert.throws(()=>siopCredentials({siopCpf:'12345678902'},old),/senha/);
 assert.throws(()=>siopCredentials({siopCpf:'123'},{}),/juntos/);
 assert.deepEqual(siopCredentials({clear_siopLogin:true},old),{siopCpf:'',siopPassword:''});
 assert.equal(siopCredentials({siopPassword:' new secret '},old).siopPassword,' new secret ');
});
test('each tenant logs in independently and fresh credentials override expired manual tokens',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify('abcdefghijklmnopqrstuv.'+JSON.parse(init.body).cpf.replace(/\D/g,'')));};
 try{for(const cpf of ['12345678901','12345678902','12345678901'])assert.equal(await siopAccessToken({siopCpf:cpf,siopPassword:'private',siopToken:'expired'}),'abcdefghijklmnopqrstuv.'+cpf);
 assert.equal(calls.length,3);assert.equal(calls[0].init.redirect,'error');}finally{global.fetch=original;}
});
test('login failures never expose response secrets or silently use a stale token',async()=>{
 const original=global.fetch;
 try{for(const response of [new Response('password secret',{status:401}),new Response(JSON.stringify({error:'password secret'})),new Response('<html>password secret</html>')]){
 global.fetch=async()=>response;await assert.rejects(()=>siopAccessToken({siopCpf:'12345678901',siopPassword:'private',siopToken:'fallback'}),e=>!e.message.includes('secret')&&!e.message.includes('private'));
 }}finally{global.fetch=original;}
});
test('fresh login token is used for the GraphQL query and only results are returned',async()=>{
 const original=global.fetch;let count=0;
 global.fetch=async(url,init)=>{if(++count===1){assert.equal(JSON.parse(init.body).cpf,'123.456.789-01');return new Response(JSON.stringify({tokenSiop:'abcdefghijklmnopqrstuv',refreshToken:'not-exposed'}));}assert.equal(init.headers.Authorization,'Bearer abcdefghijklmnopqrstuv');return new Response(JSON.stringify({data:{itens:[]}}));};
 try{assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2025}),[]);assert.equal(count,2);}finally{global.fetch=original;}
});
test('SIOP reuses the fresh token when the items API intermittently returns 401',async()=>{
 const original=global.fetch;let logins=0,queries=0;const delays=[];
 global.fetch=async(url,init)=>{
  if(String(url).includes('/login/')){logins++;return new Response(JSON.stringify('abcdefghijklmnopqrstuv'+logins));}
  queries++;assert.equal(init.headers.Authorization,'Bearer abcdefghijklmnopqrstuv1');
  return queries===1?new Response('',{status:401}):new Response(JSON.stringify({data:{itens:[]}}));
 };
 try{assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},async ms=>{delays.push(ms);}),[]);assert.equal(logins,1);assert.equal(queries,2);assert.deepEqual(delays,[5000]);}finally{global.fetch=original;}
});
test('SIOP stops after a second 401 and does not retry an unrenewable manual token',async()=>{
 const original=global.fetch;let logins=0,queries=0;
 global.fetch=async url=>{if(String(url).includes('/login/')){logins++;return new Response(JSON.stringify('abcdefghijklmnopqrstuv'));}queries++;return new Response('',{status:401});};
 try{
  await assert.rejects(()=>siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},async()=>{}),/HTTP 401/);
  assert.equal(logins,2);assert.equal(queries,8);
  await assert.rejects(()=>siop({siopToken:'manual',authorCode:'4360',year:2026},async()=>{}),/HTTP 401/);
  assert.equal(logins,2);assert.equal(queries,12);
 }finally{global.fetch=original;}
});
test('SIOP renews only after bounded retries of a transient 401 and token activation errors',async()=>{
 const original=global.fetch;let logins=0,queries=0;const delays=[];
 global.fetch=async(url,init)=>{
  if(String(url).includes('/login/')){logins++;return new Response(JSON.stringify('abcdefghijklmnopqrstuv'+logins));}
  queries++;assert.equal(init.headers.Authorization,`Bearer abcdefghijklmnopqrstuv${queries<=4?1:2}`);
  return queries===1||queries===3||queries===4?new Response('',{status:401}):queries===2?new Response(JSON.stringify({errors:[{message:'token used before issued'}]})):new Response(JSON.stringify({data:{itens:[]}}));
 };
 try{assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},async ms=>{delays.push(ms);}),[]);assert.equal(logins,2);assert.equal(queries,5);assert.deepEqual(delays,[5000,5000,5000]);}
 finally{global.fetch=original;}
});
test('SIOP uses string filters and joins short official codes only with matching year and author',async()=>{
 const original=global.fetch;let author='4360';global.fetch=async(url,init)=>{const q=JSON.parse(init.body).query;assert.ok(q.includes('exercicio:"2025",autor:"4360"'));return new Response(JSON.stringify({data:{itens:[{classificacao:{emenda:'43600001',exercicio:'2025',autor:author},valor:{dotacao:0},detalhamento:[]}]}}));};
 try{const cfg={siopToken:'manual',year:2025,authorCode:'4360'};const rows=await siop(cfg);assert.equal(rows[0].amendment,'202543600001');author='9999';await assert.rejects(()=>siop(cfg),/outro autor/);}finally{global.fetch=original;}
});
