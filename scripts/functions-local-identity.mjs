import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,openSync,closeSync,lstatSync,fstatSync,realpathSync,constants,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {createLocalLifetime,abortable,cancelled} from './functions-local-lifetime.mjs';

const require=createRequire(new URL('../node_modules/firebase-tools/package.json',import.meta.url));
const project='campanha-ulissis-lima-hml';
const requiredPermissions=['datastore.entities.get','datastore.entities.list','datastore.entities.create','datastore.entities.update'];
export function localAccountId(account){return typeof account?.user?.sub==='string'?createHash('sha256').update(account.user.sub).digest('hex'):null;}
export function selectLocalFunctionsAccount(accounts,reference){
  if(typeof reference!=='string'||!/^[a-f0-9]{64}$/.test(reference))throw new Error('Configure FUNCTIONS_LOCAL_ACCOUNT_ID com a referência estável de uma conta já autenticada no CLI.');
  const matches=accounts.filter(account=>localAccountId(account)===reference);
  if(matches.length!==1||!matches[0].tokens?.refresh_token||matches[0].user?.email_verified!==true||typeof matches[0].user.email!=='string'||!/^[^\s/\\]+@[^\s/\\]+$/.test(matches[0].user.email))throw new Error('A referência não identifica uma única conta autenticada e verificada no CLI.');
  return matches[0];
}

function privateScratchRoot(path){
  try{
    const base=realpathSync(path),owner=process.geteuid();let current=base;
    while(true){
      const stat=lstatSync(current);
      if(!stat.isDirectory()||![0,owner].includes(stat.uid)||((stat.mode&0o022)!==0&&(stat.mode&0o1000)===0))throw Error();
      const parent=dirname(current);if(parent===current)break;current=parent;
    }
    return base;
  }catch{throw new Error('Diretório temporário sem propriedade ou proteção adequadas.');}
}

/** Materialize with the unchanged CLI helper, isolated from every shared credential path. */
export async function temporaryCliCredential(account,options={}){
  if(options.getCredentialPath)throw new Error('Use helperModule para fixtures isoladas; callbacks de escrita compartilhada não são aceitos.');
  const lifetime=options.lifetime||createLocalLifetime({signals:false});
  lifetime.signal.throwIfAborted();
  const directory=mkdtempSync(join(privateScratchRoot(options.scratchRoot||tmpdir()),'campanha-functions-local-'));
  const path=join(directory,'credential.json');let fd,worker,cleaning,finished=false;
  const cleanup=()=>{
    if(finished)return cleaning;
    finished=true;
    // Unlink synchronously, even in the process exit fallback. Keep the fd until
    // the worker stops so a delayed writer can never hit a reused descriptor.
    rmSync(directory,{recursive:true,force:true});
    const remove=()=>{if(fd!==undefined){try{closeSync(fd);}catch{}fd=undefined;}};
    if(worker){const active=worker;worker=undefined;cleaning=active.terminate().finally(remove);return cleaning;}
    remove();
  };
  lifetime.register(cleanup); // Before opening the helper or awaiting its first write.
  try{
    const owner=process.geteuid();
    const dir=lstatSync(directory);
    if(!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==owner||(dir.mode&0o777)!==0o700)throw Error('Unsafe private directory');
    fd=openSync(path,constants.O_CREAT|constants.O_EXCL|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
    const file=fstatSync(fd);
    if(!file.isFile()||file.uid!==owner||file.nlink!==1||(file.mode&0o777)!==0o600)throw Error('Unsafe private file');
    worker=new Worker(new URL('./functions-local-credential-worker.cjs',import.meta.url),{workerData:{account,fd,directory,cliPackage:fileURLToPath(new URL('../node_modules/firebase-tools/package.json',import.meta.url)),helperModule:options.helperModule,sourcePath:options.sourcePath},stdout:true,stderr:true});
    worker.stdout.resume();worker.stderr.resume();
    const active=worker;
    await abortable(new Promise((accept,reject)=>{
      let ok=false;
      active.on('message',message=>{ok=message?.ok===true;});
      active.once('error',()=>reject(Error('Helper failed')));
      active.once('exit',code=>{worker=undefined;code===0&&ok?accept():reject(Error('Helper failed'));});
    }),lifetime.signal);
    closeSync(fd);fd=undefined;
    lifetime.signal.throwIfAborted();
    const generated=readFileSync(path);
    const value=JSON.parse(generated.toString());
    if(value.type!=='authorized_user'||value.refresh_token!==account.tokens.refresh_token)throw new Error('Unexpected credential identity.');
    return {path,cleanup};
  }catch{
    await cleanup();
    if(lifetime.signal.aborted)throw cancelled();
    throw new Error('Não foi possível preparar a credencial temporária da conta existente.');
  }
}

async function testPermissions(credentialPath,{signal}){
  const {GoogleAuth}=require('google-auth-library');
  let token;
  try{token=await abortable(new GoogleAuth({keyFilename:credentialPath,scopes:['https://www.googleapis.com/auth/cloud-platform']}).getAccessToken(),signal);}
  catch(error){
    if(error instanceof Error&&error.message.includes('invalid_rapt'))
      throw new Error('A sessão Google da conta selecionada expirou. Saia do Firebase CLI e entre novamente com a mesma conta antes de iniciar o Compose.');
    throw new Error('Não foi possível autenticar a conta selecionada para homologação.');
  }
  const response=await fetch(`https://cloudresourcemanager.googleapis.com/v1/projects/${project}:testIamPermissions`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({permissions:requiredPermissions}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
  if(!response.ok)throw new Error(`Não foi possível verificar o acesso à homologação (HTTP ${response.status}).`);
  const result=await response.json();return result.permissions||[];
}

export async function prepareLocalFunctionsIdentity(env=process.env,dependencies={}){
  if(env.FIREBASE_TOKEN)throw new Error('FIREBASE_TOKEN não é permitido no runtime local com identidade selecionada.');
  const lifetime=dependencies.lifetime||createLocalLifetime({signals:false});
  lifetime.signal.throwIfAborted();
  const accounts=dependencies.accounts||require('./lib/auth').getAllAccounts();
  const account=selectLocalFunctionsAccount(accounts,env.FUNCTIONS_LOCAL_ACCOUNT_ID);
  const credential=await (dependencies.createCredential||temporaryCliCredential)(account,{lifetime});
  lifetime.register(credential.cleanup);
  try{
    lifetime.signal.throwIfAborted();
    const permissions=await abortable((dependencies.testPermissions||testPermissions)(credential.path,{signal:lifetime.signal}),lifetime.signal);
    if(requiredPermissions.some(permission=>!permissions.includes(permission)))throw new Error('A conta selecionada não possui o acesso Firestore necessário na homologação. Nenhuma permissão foi alterada.');
    return {...credential,email:account.user.email,accountId:localAccountId(account)};
  }catch(error){await credential.cleanup();throw error;}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  if(process.argv[2]!=='accounts'||process.argv.length!==3){console.error('Use: node scripts/functions-local-identity.mjs accounts');process.exitCode=1;}
  else console.log(JSON.stringify(require('./lib/auth').getAllAccounts().map(account=>({accountId:localAccountId(account)})),null,2));
}
