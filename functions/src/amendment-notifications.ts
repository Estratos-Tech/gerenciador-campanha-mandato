import {FieldPath} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {repairTransferProgramText} from './transfer-programs';

export type NotificationScope={amendments:string[];programs:string[]};
const collectionFor=(kind:'amendments'|'programs')=>kind==='programs'?'programNotifications':'notifications';

export async function markAllNotificationsRead(root:FirebaseFirestore.DocumentReference,scopes:NotificationScope){
  let updated=0;
  for(const kind of ['amendments','programs'] as const){
    const collection=root.collection(collectionFor(kind));
    for(const scope of new Set(scopes[kind])){
      for(let page=0;page<250;page++){
        const pending=await collection.where('scope','==',scope).where('read','==',false).limit(400).get();
        if(pending.empty)break;
        const batch=root.firestore.batch();
        pending.docs.forEach(doc=>batch.update(doc.ref,{read:true}));
        await batch.commit();
        updated+=pending.size;
        if(pending.size<400)break;
        if(page===249)throw new HttpsError('resource-exhausted','Muitos alertas para uma única operação. Repita a ação.');
      }
    }
  }
  return updated;
}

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
  const compare=(a:FirebaseFirestore.QueryDocumentSnapshot,b:FirebaseFirestore.QueryDocumentSnapshot)=>{
    const left=a.data().createdAt,right=b.data().createdAt;
    return right.seconds-left.seconds||right.nanoseconds-left.nanoseconds||(a.id<b.id?1:a.id>b.id?-1:0);
  };
  const documents:FirebaseFirestore.QueryDocumentSnapshot[]=[];
  // Limit concurrent queries; each scope contributes only its next 21 records.
  for(let start=0;start<allowed.length;start+=8){
    const results=await Promise.all(allowed.slice(start,start+8).map(async scope=>{
      let query=collection.where('scope','==',scope).orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
      if(cursor)query=query.startAfter(cursor.data()!.createdAt,cursor.id);
      try{return await query.limit(21).get();}
      catch(error){
        // HML may not yet have the composite index. A scope equality query uses
        // Firestore's single-field index and is still isolated to this tenant.
        const code=(error as {code?:unknown})?.code;
        if(code!==9&&code!=='failed-precondition')throw error;
        const unindexed=await collection.where('scope','==',scope).get();
        const ordered=unindexed.docs.sort(compare);
        const afterCursor=cursor?ordered.filter(doc=>{
          const a=doc.data().createdAt,b=cursor.data()!.createdAt;
          return a.seconds<b.seconds||a.seconds===b.seconds&&(a.nanoseconds<b.nanoseconds||a.nanoseconds===b.nanoseconds&&doc.id<cursor.id);
        }):ordered;
        return {docs:afterCursor.slice(0,21)};
      }
    }));
    results.forEach(result=>documents.push(...result.docs));
  }
  documents.sort(compare);
  const selected=documents.slice(0,20),hasMore=documents.length>20;
  return {kind,items:selected.map(doc=>{
    const data=doc.data();
    return {...data,...(kind==='programs'&&data.program?{program:repairTransferProgramText(data.program)}:{}),id:doc.id,createdAt:data.createdAt.toDate().toISOString()};
  }),hasMore,nextCursor:hasMore?selected[selected.length-1].id:null};
}
