#!/usr/bin/env node
import {createRequire} from 'node:module';

const args=new Set(process.argv.slice(2));
const dryRun=args.has('--dry-run');
const allowProduction=args.has('--allow-production');
if(!process.env.FIRESTORE_EMULATOR_HOST){
  if(!allowProduction||!process.argv.some(arg=>arg.startsWith('--project=')))throw new Error('Produção recusada. Use o emulador ou informe explicitamente --allow-production e --project=<id>.');
}
const projectArg=process.argv.find(arg=>arg.startsWith('--project='));
const projectId=projectArg?.slice('--project='.length)||process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
if(!projectId)throw new Error('Informe um projeto Firebase explícito.');
process.env.GCLOUD_PROJECT=projectId;
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {getApps,initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {materializeAmendments}=require('../functions/lib/amendments');
if(!getApps().length)initializeApp({projectId});
const db=getFirestore();

let scopes=0,skipped=0;
const monitors=await db.collection('amendmentMonitors').get();
for(const monitor of monitors.docs){
  const data=monitor.data(),snapshots=await monitor.ref.collection('sources').get();
  if(data.lockUntil?.toMillis?.()>Date.now())throw new Error(`Monitor ${monitor.id} em atualização; tente depois.`);
  const candidates=new Map();
  for(const item of Array.isArray(data.activeScopes)?data.activeScopes:[]){
    if(Number.isInteger(item.year)&&/^[0-9]{1,8}$/.test(String(item.authorCode||''))&&typeof item.scope==='string')candidates.set(`${item.year}:${item.authorCode}:${item.scope}`,{year:item.year,authorCode:String(item.authorCode),scope:item.scope});
  }
  for(const snapshot of snapshots.docs){
    const source=snapshot.data(),year=Number(source.year),scope=String(source.scope||'');
    if(!Number.isInteger(year)||!scope||!Array.isArray(source.rows))continue;
    for(const row of source.rows){
      const code=String(row.amendment||'');
      if(new RegExp(`^${year}\\d{8}$`).test(code)){
        const authorCode=code.slice(4,8);
        candidates.set(`${year}:${authorCode}:${scope}`,{year,authorCode,scope});
      }
    }
  }
  for(const candidate of candidates.values()){
    const rows=snapshots.docs.filter(doc=>doc.data().scope===candidate.scope&&doc.data().year===candidate.year).flatMap(doc=>Array.isArray(doc.data().rows)?doc.data().rows:[]);
    const count=new Set(rows.map(row=>String(row.amendment||'')).filter(code=>new RegExp(`^${candidate.year}${candidate.authorCode}\\d{4}$`).test(code))).size;
    if(!count){skipped++;continue;}
    scopes++;
    if(!dryRun)await materializeAmendments(monitor.id,{name:'',year:candidate.year,authorCode:candidate.authorCode,enabled:false},candidate.scope,String(data.version||''));
  }
}
console.log(`${dryRun?'Dry-run':'Migração'}: ${scopes} escopos com emendas; ${skipped} sem códigos completos. Origens preservadas.`);
