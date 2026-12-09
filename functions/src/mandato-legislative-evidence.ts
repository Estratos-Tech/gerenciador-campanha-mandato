import {HttpsError} from 'firebase-functions/v2/https';
import type {DocumentReference,Transaction} from 'firebase-admin/firestore';
import type {CapturedPayload} from './amendments-core';

export function writeLegislativeEvidence(tx:Transaction,run:DocumentReference,payloads:readonly CapturedPayload[],metadata:{checkedAt:string;sources:unknown;limits:string}){
  if(payloads.reduce((sum,payload)=>sum+Buffer.byteLength(payload.payload,'utf8'),0)>3*1024*1024)
    throw new HttpsError('unavailable','Evidência bruta acima do limite desta consulta.');
  const raw=payloads.map((payload,index)=>{
    const encoded=Buffer.from(payload.payload,'utf8').toString('base64'),parts=encoded.match(/.{1,400000}/g)??[''];
    parts.forEach((part,partIndex)=>tx.create(run.collection('payloadParts').doc(`${index}-${partIndex}`),{payloadIndex:index,partIndex,data:part}));
    return {url:payload.url,sha256:payload.payloadHash,capturedAt:payload.capturedAt,encoding:'base64-utf8',parts:parts.length};
  });
  tx.create(run,{version:1,...metadata,payloads:raw});
}
