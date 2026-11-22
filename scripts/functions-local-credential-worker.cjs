const {parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const cli=Module.createRequire(workerData.cliPackage);
const helperFile=workerData.helperModule||cli.resolve('./lib/defaultCredentials');
const account=workerData.account;
const expected=workerData.sourcePath||path.join(os.homedir(),'.config','firebase',account.user.email.replace('@','_').replace('.','_')+'_application_default_credentials.json');
const directories=new Set([path.dirname(expected),path.dirname(path.dirname(expected))]);
// The installed helper remains unchanged. Only its fs dependency sees this private adapter.
// It never opens, truncates, reads or restores a shared CLI credential path.
const allowed=p=>{if(p!==expected)throw Error('Unexpected helper filesystem access');};
const privateFs={
 existsSync:p=>p===expected||directories.has(p),
 mkdirSync:p=>{if(!directories.has(p))throw Error('Unexpected helper directory');},
 statSync:p=>p===expected?fs.fstatSync(workerData.fd):directories.has(p)?fs.statSync(workerData.directory):(()=>{throw Error('Unexpected helper stat');})(),
 writeFile:(p,data,...args)=>{allowed(p);fs.writeFile(workerData.fd,data,...args);},
 writeFileSync:(p,data,...args)=>{allowed(p);fs.writeFileSync(workerData.fd,data,...args);},
};
const load=Module._load;
Module._load=function(name,parent){
 if(parent?.filename===helperFile&&(name==='fs'||name==='node:fs'||name.startsWith('fs/')||name.startsWith('node:fs/'))){
  if(name==='fs'||name==='node:fs')return privateFs;
  throw Error('Unsupported helper filesystem API');
 }
 return load.apply(this,arguments);
};
(async()=>{
 try{
  const helper=require(helperFile).getCredentialPathAsync;
  if(await helper(account)!==expected)throw Error('Unexpected helper result');
  parentPort.postMessage({ok:true});parentPort.close();
 }catch{parentPort.postMessage({ok:false});parentPort.close();}
 finally{Module._load=load;}
})();
