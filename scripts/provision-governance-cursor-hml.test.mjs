import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cursorDocument,PROJECT,NAME} from './provision-governance-cursor-hml.mjs';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {readFirestoreIntegrationCredential}=require('./lib/integration-credentials');
test('cursor key uses the existing encrypted HML contract and independent signing material',async()=>{
 const master=Buffer.alloc(32,1).toString('base64'),value=Buffer.alloc(32,2).toString('base64url');
 const document=cursorDocument(master,value);assert.equal(document.projectId,PROJECT);assert.equal(document.scope,'platform');assert.equal(document.enabled,true);
 assert.equal(JSON.stringify(document).includes(value),false);assert.equal(JSON.stringify(document).includes(master),false);
 const opened=await readFirestoreIntegrationCredential(NAME,{projectId:PROJECT,readDocument:async()=>document,encryptionKey:()=>master});assert.equal(opened.value,value);
 await assert.rejects(readFirestoreIntegrationCredential(NAME,{projectId:PROJECT,readDocument:async()=>document,encryptionKey:()=>Buffer.alloc(32,3).toString('base64')}));
});
test('rejects malformed signing material or protection without exposing it',()=>{
 for(const value of ['short','x'.repeat(44),'x'.repeat(42)+'\n'])assert.throws(()=>cursorDocument(Buffer.alloc(32).toString('base64'),value));
 assert.throws(()=>cursorDocument('invalid',Buffer.alloc(32).toString('base64url')));
});
