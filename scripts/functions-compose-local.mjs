#!/usr/bin/env node
import {spawn} from 'node:child_process';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {dirname,isAbsolute,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {prepareLocalFunctionsIdentity} from './functions-local-identity.mjs';
import {createLocalLifetime} from './functions-local-lifetime.mjs';
import {localFunctionsCommand} from './functions-local.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function launchCompose(env=process.env,dependencies={}){
  const lifetime=dependencies.lifetime||createLocalLifetime();
  try{
    localFunctionsCommand(env);
    const config=dependencies.config||parseEnv(readFileSync(resolve(root,'.env.homologacao'),'utf8'));
    const selected={...config,...env};
    const backendFile=selected.FUNCTIONS_LOCAL_ENV_FILE;
    if(!backendFile||!isAbsolute(backendFile)||!(dependencies.isFile||((file)=>statSync(file).isFile()))(backendFile))throw Error('FUNCTIONS_LOCAL_ENV_FILE deve apontar para um arquivo HML existente, por caminho absoluto.');
    const frontendFile=resolve(root,selected.FRONTEND_DEV_ENV_FILE||'frontend/.env.local');
    const frontendConfig=dependencies.frontendConfig??(existsSync(frontendFile)?parseEnv(readFileSync(frontendFile,'utf8')):{});
    if(Object.keys(frontendConfig).some(key=>!key.startsWith('NEXT_PUBLIC_')&&key!=='APP_URL'))throw Error('O arquivo do frontend dev deve conter somente configuração pública do navegador.');
    if(frontendConfig.NEXT_PUBLIC_FIREBASE_PROJECT_ID&&frontendConfig.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=='campanha-ulissis-lima-hml')throw Error('O frontend do Compose dev deve usar o projeto Firebase de homologacao.');
    const identity=await (dependencies.prepareIdentity||prepareLocalFunctionsIdentity)({...env,FUNCTIONS_LOCAL_ACCOUNT_ID:selected.FUNCTIONS_LOCAL_ACCOUNT_ID},{lifetime});
    lifetime.register(identity.cleanup);
    lifetime.signal.throwIfAborted();
    const childEnv={...env,...(selected.FRONTEND_DEV_PORT?{FRONTEND_DEV_PORT:selected.FRONTEND_DEV_PORT}:{}),...(selected.FRONTEND_DEV_ENV_FILE?{FRONTEND_DEV_ENV_FILE:selected.FRONTEND_DEV_ENV_FILE}:{}),FUNCTIONS_LOCAL_ENV_FILE:backendFile,FUNCTIONS_LOCAL_CREDENTIAL_DIR:dirname(identity.path)};
    delete childEnv.FIREBASE_TOKEN;
    console.log('Frontend em http://127.0.0.1:'+(selected.FRONTEND_DEV_PORT||'5173')+'. Functions em 127.0.0.1:5011 e Emulator UI em http://127.0.0.1:4011. Auth, Firestore e Storage remotos em HML.');
    const child=(dependencies.spawn||spawn)('docker',['compose','--env-file','.env.homologacao','up','--build','--abort-on-container-exit'],{cwd:root,env:childEnv,stdio:'inherit'});
    lifetime.register(()=>new Promise(accept=>{
      if(child.exitCode!==null||child.signalCode!==null)return accept();
      child.once('exit',accept);child.kill('SIGTERM');
    }));
    const code=await new Promise((accept,reject)=>{child.once('error',reject);child.once('exit',accept);});
    if(code!==0)throw Error(`Compose encerrou com código ${code??1}.`);
  }finally{await lifetime.dispose();}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.versions.node.split('.')[0]!=='22')throw Error('Use Node.js 22 para iniciar o Compose local.');
    if(process.argv.length!==2)throw Error('Este launcher não aceita argumentos.');
    await launchCompose();
  }catch(error){if(error.name!=='AbortError'){console.error(error.message);process.exitCode=1;}}
}
