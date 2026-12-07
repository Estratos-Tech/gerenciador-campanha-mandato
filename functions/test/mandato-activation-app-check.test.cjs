const {test} = require('node:test');
const assert = require('node:assert/strict');
const {activationAppCheckRequired} = require('../lib/mandato-activation-app-check');
const local = {FUNCTIONS_EMULATOR:'true',GCLOUD_PROJECT:'campanha-ulissis-lima-hml',GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima-hml'};
test('App Check de ativação é dispensado somente no emulador HML explícito',()=>{
  assert.equal(activationAppCheckRequired(local),false);
  for(const env of [{},{...local,FUNCTIONS_EMULATOR:undefined},{...local,FUNCTIONS_EMULATOR:'false'},{...local,FUNCTIONS_EMULATOR:'1'},
    {...local,GCLOUD_PROJECT:'campanha-ulissis-lima'}, {...local,GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima'},
    {...local,GCLOUD_PROJECT:undefined}, {...local,GOOGLE_CLOUD_PROJECT:undefined}])
    assert.equal(activationAppCheckRequired(env),true);
});
