#!/usr/bin/env node
import {spawn} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {dirname,isAbsolute,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {prepareLocalFunctionsIdentity} from './functions-local-identity.mjs';
import {createLocalLifetime} from './functions-local-lifetime.mjs';
import {localFunctionsCommand} from './functions-local.mjs';
import {resolveFirebaseConfig} from '../lib/firebase-config.mjs';
import {resolveAppCheckSiteKey} from '../lib/firebase-app-check-config.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function launchCompose(env=process.env,dependencies={}){
  const lifetime=dependencies.lifetime||createLocalLifetime();
  try{
    localFunctionsCommand(env);
    const config=dependencies.config||parseEnv(readFileSync(resolve(root,'.env.homologacao'),'utf8'));
    const selected={...config,...env};
    const port=selected.DEV_PORT||'5173';
    if(!/^\d+$/.test(port)||Number(port)<1024||Number(port)>65535)throw Error('DEV_PORT deve estar entre 1024 e 65535.');
    resolveFirebaseConfig({VITE_DEPLOY_ENVIRONMENT:'homologacao',VITE_FIREBASE_CONFIG:selected.HOMOLOG_FIREBASE_WEB_CONFIG,DEV:true});
    const appCheckSiteKey=resolveAppCheckSiteKey(selected.VITE_APP_CHECK_SITE_KEY,{required:false});
    const backendFile=selected.FUNCTIONS_LOCAL_ENV_FILE;
    if(!backendFile||!isAbsolute(backendFile)||!(dependencies.isFile||((file)=>statSync(file).isFile()))(backendFile))throw Error('FUNCTIONS_LOCAL_ENV_FILE deve apontar para um arquivo HML existente, por caminho absoluto.');
    const identity=await (dependencies.prepareIdentity||prepareLocalFunctionsIdentity)({...env,FUNCTIONS_LOCAL_ACCOUNT_ID:selected.FUNCTIONS_LOCAL_ACCOUNT_ID},{lifetime});
    lifetime.register(identity.cleanup);
    lifetime.signal.throwIfAborted();
    const childEnv={...env,HOMOLOG_FIREBASE_WEB_CONFIG:selected.HOMOLOG_FIREBASE_WEB_CONFIG,VITE_APP_CHECK_SITE_KEY:appCheckSiteKey??'',DEV_PORT:port,FUNCTIONS_LOCAL_ENV_FILE:backendFile,FUNCTIONS_LOCAL_CREDENTIAL_DIR:dirname(identity.path)};
    delete childEnv.FIREBASE_TOKEN;
    console.log(`Compose FNS: frontend http://127.0.0.1:${port}/emendas; Functions 5011; Emulator UI http://127.0.0.1:4011. Auth/Firestore/Storage remotos em HML.`);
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
