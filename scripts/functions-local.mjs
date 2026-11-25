import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {prepareLocalFunctionsIdentity} from './functions-local-identity.mjs';
import {createLocalLifetime} from './functions-local-lifetime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
export const localFunctionsProject='campanha-ulissis-lima-hml';

export function localFunctionsCommand(env=process.env,config=JSON.parse(readFileSync(resolve(root,'firebase.functions-local.json'),'utf8'))){
  if(env.FIREBASE_TOKEN)throw new Error('FIREBASE_TOKEN não é permitido no runtime local com identidade selecionada.');
  for(const key of ['FIREBASE_AUTH_EMULATOR_HOST','FIRESTORE_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST','STORAGE_EMULATOR_HOST','PUBSUB_EMULATOR_HOST','FUNCTIONS_EMULATOR']){
    if(env[key])throw new Error(`Remove ${key}: only Functions may be emulated by this launcher.`);
  }
  const projectValues=[env.GCLOUD_PROJECT,env.GOOGLE_CLOUD_PROJECT];
  if(env.FIREBASE_CONFIG){
    let value;try{value=JSON.parse(env.FIREBASE_CONFIG);}catch{throw new Error('FIREBASE_CONFIG must be explicit homologacao JSON.');}
    projectValues.push(value?.projectId);
  }
  if(projectValues.some(value=>value&&value!==localFunctionsProject))throw new Error('Local Functions must use homologacao, never another project.');
  if(config.functions?.length!==1||config.functions[0].source!=='functions'||config.functions[0].runtime!=='nodejs22'||
      Object.keys(config).some(key=>!['functions','emulators'].includes(key)))throw new Error('Unexpected local Functions source or services.');
  const ports={functions:5011,hub:4411,logging:4511,eventarc:9311,tasks:9511};
  if(Object.keys(config.emulators||{}).some(key=>!Object.hasOwn(ports,key)&&!['ui','singleProjectMode'].includes(key))||
      config.emulators?.ui?.enabled!==true||config.emulators.ui.host!=='127.0.0.1'||config.emulators.ui.port!==4011||config.emulators?.singleProjectMode!==true||
      Object.entries(ports).some(([name,port])=>config.emulators[name]?.host!=='127.0.0.1'||config.emulators[name]?.port!==port)){
    throw new Error('Local Functions must bind only the approved loopback services.');
  }
  const childEnv={...env};delete childEnv.FIREBASE_TOKEN;
  return {command:process.execPath,args:[resolve(root,'node_modules/firebase-tools/lib/bin/firebase.js'),'emulators:start','--only','functions','--project',localFunctionsProject,'--config',resolve(root,'firebase.functions-local.json'),'--non-interactive'],env:{...childEnv,GCLOUD_PROJECT:localFunctionsProject,GOOGLE_CLOUD_PROJECT:localFunctionsProject}};
}

async function run(command,args,env,lifetime){
  lifetime.signal.throwIfAborted();
  return new Promise((accept,reject)=>{
    const child=spawn(command,args,{cwd:root,env,stdio:'inherit'});
    let finished=false;
    const unregister=lifetime.register(()=>{
      if(finished)return;
      return new Promise(resolve=>{
        const timer=setTimeout(()=>child.kill('SIGKILL'),10000);timer.unref();
        child.once('close',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');
      });
    });
    child.once('error',()=>{finished=true;unregister();reject(new Error('Não foi possível iniciar o comando local.'));});
    child.once('exit',code=>{finished=true;unregister();code===0?accept():reject(new Error(`Local command exited with ${code}.`));});
  });
}

export async function launchLocalFunctions(env=process.env,dependencies={}){
  const lifetime=dependencies.lifetime||createLocalLifetime();
  try{
    const command=localFunctionsCommand(env);
    console.log('Functions locais em 127.0.0.1:5011; Auth/Firestore/Storage reais na homologação. Nenhum seed ou deploy.');
    await (dependencies.compile||((env,lifetime)=>run(process.execPath,[resolve(root,'functions/node_modules/typescript/bin/tsc'),'--project',resolve(root,'functions/tsconfig.json')],env,lifetime)))(command.env,lifetime);
    lifetime.signal.throwIfAborted();
    const identity=await (dependencies.prepareIdentity||prepareLocalFunctionsIdentity)(command.env,{lifetime});
    lifetime.register(identity.cleanup);
    lifetime.signal.throwIfAborted();
    console.log('Identidade existente verificada para Firestore HML; credencial temporária restrita ao processo.');
    await (dependencies.start||((command,identity,lifetime)=>run(command.command,[...command.args,'--account',identity.email],{...command.env,GOOGLE_APPLICATION_CREDENTIALS:identity.path},lifetime)))(command,identity,lifetime);
  }finally{await lifetime.dispose();}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.versions.node.split('.')[0]!=='22')throw new Error('Use Node.js 22 for the Functions runtime.');
    if(process.argv.length>2)throw new Error('This launcher accepts no project, host, seed or deployment flags.');
    await launchLocalFunctions();
  }catch(error){if(error.name!=='AbortError')console.error(error.message);process.exitCode=1;}
}
