import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const preload=fileURLToPath(new URL('../functions/test/helpers/integration-network.cjs',import.meta.url));
const functionsPackage=fileURLToPath(new URL('../functions/package.json',import.meta.url));
const run=(source,env={})=>spawnSync(process.execPath,['--require',preload,'--input-type=module','-e',source],{encoding:'utf8',timeout:10000,env:{...process.env,...env}});

test('Google SDK metadata discovery is disabled before imports, including inherited ping-only settings',()=>{
 const result=run(`
  import assert from 'node:assert/strict';import {createRequire} from 'node:module';import http from 'node:http';
  let requests=0;
  const server=http.createServer((req,res)=>{requests++;res.setHeader('Metadata-Flavor','Google');res.end('{}');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  process.env.GCE_METADATA_HOST='127.0.0.1:'+server.address().port;
  try {
   const metadata=createRequire(${JSON.stringify(functionsPackage)})('gcp-metadata');
   assert.equal(await metadata.isAvailable(),false);
   assert.equal(requests,0,'SDK must not probe even an available local metadata fixture');
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 `,{METADATA_SERVER_DETECTION:'ping-only'});
 assert.equal(result.status,0,result.stdout+result.stderr);
 assert.doesNotMatch(result.stderr,/MetadataLookupWarning|Integration network violations/);
});

test('explicit metadata HTTP and DNS requests remain blocked even when their errors are caught',()=>{
 const result=run(`
  import http from 'node:http';import dns from 'node:dns';
  try {http.get('http://169.254.169.254/computeMetadata/v1/');}catch{}
  try {dns.lookup('metadata.google.internal.',()=>{});}catch{}
 `);
 assert.equal(result.status,1);
 assert.match(result.stderr,/socket:169\.254\.169\.254/);
 assert.match(result.stderr,/dns:metadata\.google\.internal\./);
});

test('integration guard permits loopback HTTP fixtures and explicitly mocked adapters',()=>{
 const result=run(`
  import assert from 'node:assert/strict';
  import http from 'node:http';
  const server=http.createServer((req,res)=>res.end('fixture'));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/fixture');
   assert.equal(await response.text(),'fixture');
   globalThis.fetch=async()=>Response.json({mocked:true});
   assert.equal((await (await fetch('https://source.invalid')).json()).mocked,true);
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 `);
 assert.equal(result.status,0,result.stderr);
});
test('caught unmocked external Fetch still fails integration without leaking URL credentials',()=>{
 const result=run(`try {await fetch('https://user:never-log-this@source.invalid/private?token=never-log-this');} catch {}`);
 assert.equal(result.status,1);
 assert.match(result.stderr,/Integration network violations: fetch:source.invalid/);
 assert.doesNotMatch(result.stdout+result.stderr,/never-log-this|private\?token/);
});
test('integration guard blocks direct HTTPS sockets and DNS outside loopback',()=>{
 const result=run(`
  import https from 'node:https'; import dns from 'node:dns';
  try {https.get('https://source.invalid');} catch {}
  try {dns.resolve4('source.invalid',()=>{});} catch {}
  try {new dns.Resolver().resolve4('resolver.invalid',()=>{});} catch {}
  try {await new dns.promises.Resolver().resolve4('promise-resolver.invalid');} catch {}
 `);
 assert.equal(result.status,1);
 assert.match(result.stderr,/socket:source.invalid/);
 assert.match(result.stderr,/dns:source.invalid/);
 assert.match(result.stderr,/dns:resolver.invalid/);
 assert.match(result.stderr,/dns:promise-resolver.invalid/);
});
test('local fixture cannot redirect native Fetch to an external service',()=>{
 const result=run(`
  import assert from 'node:assert/strict';import http from 'node:http';
  const server=http.createServer((req,res)=>{res.writeHead(307,{location:'https://source.invalid'});res.end();});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {await assert.rejects(()=>fetch('http://127.0.0.1:'+server.address().port));}
  finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 `);
 assert.equal(result.status,0,result.stderr);
});

test('the actual Node test runner fails even when a test catches the blocked request',()=>{
 const directory=mkdtempSync(join(tmpdir(),'integration-network-proof-'));
 try {
  const file=join(directory,'blocked.test.cjs');
  writeFileSync(file,`const {test}=require('node:test');test('caught request',async()=>{try{await fetch('https://source.invalid');}catch{}});`);
  const childEnvironment={...process.env};delete childEnvironment.NODE_TEST_CONTEXT;
  const result=spawnSync(process.execPath,['--require',preload,'--test',file],{encoding:'utf8',timeout:10000,env:childEnvironment});
  assert.equal(result.status,1,result.stdout+result.stderr);
  assert.match(result.stdout+result.stderr,/Integration network violations: fetch:source.invalid/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
