import {FieldPath} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {repairTransferProgramText} from './transfer-programs';

export type NotificationScope={amendments:string[];programs:string[]};
const collectionFor=(kind:'amendments'|'programs')=>kind==='programs'?'programNotifications':'notifications';

// Scopes are resolved by the handler from the authenticated tenant, never input.
export async function unreadNotificationCounts(root:FirebaseFirestore.DocumentReference,scopes:NotificationScope){
  const count=async(kind:'amendments'|'programs')=>{
    const values=await Promise.all([...new Set(scopes[kind])].map(scope=>root.collection(collectionFor(kind)).where('scope','==',scope).where('read','==',false).count().get()));
    return values.reduce((total,result)=>total+result.data().count,0);
  };
  const [amendments,programs]=await Promise.all([count('amendments'),count('programs')]);
  return {amendments,programs,total:amendments+programs};
}

export async function notificationPage(root:FirebaseFirestore.DocumentReference,scopes:NotificationScope,kind:unknown,after:unknown){
  if(kind!=='amendments'&&kind!=='programs')throw new HttpsError('invalid-argument','Categoria de alerta inválida.');
  if(after!==undefined&&(typeof after!=='string'||!/^[a-f0-9]{64}$/.test(after)))throw new HttpsError('invalid-argument','Página de alertas inválida.');
  const collection=root.collection(collectionFor(kind)),allowed=[...new Set(scopes[kind])];
  const cursor=after?(await collection.doc(after as string).get()):null;
  if(cursor&&(!cursor.exists||!allowed.includes(cursor.data()?.scope)||!cursor.data()?.createdAt))throw new HttpsError('invalid-argument','Página indisponível para este escopo. Reinicie a consulta.');
  const documents:FirebaseFirestore.QueryDocumentSnapshot[]=[];
  // Limit concurrent queries; each scope contributes only its next 21 records.
  for(let start=0;start<allowed.length;start+=8){
    const results=await Promise.all(allowed.slice(start,start+8).map(async scope=>{
      let query=collection.where('scope','==',scope).orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
      if(cursor)query=query.startAfter(cursor.data()!.createdAt,cursor.id);
      return query.limit(21).get();
    }));
    results.forEach(result=>documents.push(...result.docs));
  }
  documents.sort((a,b)=>{
    const left=a.data().createdAt,right=b.data().createdAt;
    return right.seconds-left.seconds||right.nanoseconds-left.nanoseconds||(a.id<b.id?1:a.id>b.id?-1:0);
  });
  const selected=documents.slice(0,20),hasMore=documents.length>20;
  return {kind,items:selected.map(doc=>{
    const data=doc.data();
    return {...data,...(kind==='programs'&&data.program?{program:repairTransferProgramText(data.program)}:{}),id:doc.id,createdAt:data.createdAt.toDate().toISOString()};
  }),hasMore,nextCursor:hasMore?selected[selected.length-1].id:null};
}
