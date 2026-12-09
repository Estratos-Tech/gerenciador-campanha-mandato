const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const express = require('express');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {mandatoAppCheckRequired} = require('../lib/mandato-app-check');
const local = {FUNCTIONS_EMULATOR:'true',GCLOUD_PROJECT:'campanha-ulissis-lima-hml',GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima-hml'};

test('exceção C02 exige emulador e ambos os projetos HML explícitos',()=>{
  assert.equal(mandatoAppCheckRequired(local),false);
  for(const env of [{},{...local,FUNCTIONS_EMULATOR:undefined},{...local,FUNCTIONS_EMULATOR:'false'},
    {...local,GCLOUD_PROJECT:undefined},{...local,GOOGLE_CLOUD_PROJECT:undefined},
    {...local,GCLOUD_PROJECT:'campanha-ulissis-lima'},{...local,GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima'},
    {...local,FUNCTIONS_EMULATOR:'false',data:local}]) assert.equal(mandatoAppCheckRequired(env),true);
});

test('transporte Callable sem App Check alcança autorização somente no emulador HML',async()=>{
  for(const env of [local,{...local,FUNCTIONS_EMULATOR:'false'},{...local,GCLOUD_PROJECT:'campanha-ulissis-lima'}]) {
    let entered = false;
    const callable = onCall({enforceAppCheck:mandatoAppCheckRequired(env)}, request=>{
      entered=true;
      if(!request.auth) throw new HttpsError('unauthenticated','Autenticação necessária.',{reason:'AUTH_REQUIRED'});
      throw new Error('Nenhuma identidade foi fornecida neste ensaio.');
    });
    const app=express();
    app.use(express.json());
    app.post('/',callable);
    const server=createServer(app);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try {
      const response=await fetch(`http://127.0.0.1:${server.address().port}`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{version:2,action:'getNavigationContext'}}),signal:AbortSignal.timeout(5000),
      });
      const body=await response.json();
      assert.equal(response.status,401);
      assert.equal(body.error.status,'UNAUTHENTICATED');
      assert.equal(entered,env===local);
      assert.equal(body.error.details?.reason,env===local?'AUTH_REQUIRED':undefined);
    } finally {await new Promise(resolve=>server.close(resolve));}
  }
});
