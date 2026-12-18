import {isAmendmentChangeAlert} from './amendment-alert-change';
import {Timestamp} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';

export type AlertKind='amendments'|'programs'|'mandate';
type AlertSource=FirebaseFirestore.CollectionReference;

function receipts(db:FirebaseFirestore.Firestore,tenant:string,uid:string,kind:AlertKind){
  return db.collection('alertReadTenants').doc(tenant).collection('users').doc(uid).collection('kinds').doc(kind).collection('items');
}

// The source event is shared and immutable for reading purposes. Only its owner
// can see a receipt, and the receipt is written through an authorized Callable.
export async function individualReadFlags(db:FirebaseFirestore.Firestore,tenant:string,uid:string,kind:AlertKind,docs:FirebaseFirestore.QueryDocumentSnapshot[]){
  if(!docs.length)return new Set<string>();
  const refs=docs.filter(doc=>doc.data().read!==true).map(doc=>receipts(db,tenant,uid,kind).doc(doc.id));
  if(!refs.length)return new Set<string>();
  const snapshots=await db.getAll(...refs);
  return new Set(snapshots.filter(doc=>doc.exists).map(doc=>doc.id));
}

export async function markIndividualRead(db:FirebaseFirestore.Firestore,tenant:string,uid:string,kind:AlertKind,source:AlertSource,id:string,allowedScopes:string[],field:'scope'|'identityKey'='scope',authorize?:(tx:FirebaseFirestore.Transaction)=>Promise<void>){
  if(authorize)return db.runTransaction(async tx=>{
    await authorize(tx);const target=receipts(db,tenant,uid,kind).doc(id),[snapshot,saved]=await tx.getAll(source.doc(id),target);
    if(!snapshot.exists||(!allowedScopes.includes(snapshot.get(field))||kind==='amendments'&&!isAmendmentChangeAlert(snapshot.data()!)))throw new HttpsError('not-found','Alerta não encontrado neste escopo.');
    if(snapshot.get('read')!==true&&!saved.exists)tx.create(target,{scope:snapshot.get(field),readAt:Timestamp.now()});
  });
  const snapshot=await source.doc(id).get();
  if(!snapshot.exists||(!allowedScopes.includes(snapshot.data()?.[field])||kind==='amendments'&&!isAmendmentChangeAlert(snapshot.data()!)))
    throw new HttpsError('not-found','Alerta não encontrado neste escopo.');
  if(snapshot.data()?.read===true)return;
  try{
    await receipts(db,tenant,uid,kind).doc(id).create({scope:snapshot.data()![field],readAt:Timestamp.now()});
  }catch(error){
    if((error as {code?:unknown})?.code!==6&&(error as {code?:unknown})?.code!=='already-exists')throw error;
  }
}

export async function individualUnreadCount(db:FirebaseFirestore.Firestore,tenant:string,uid:string,kind:AlertKind,source:AlertSource,allowedScopes:string[],field:'scope'|'identityKey'='scope',include?:(row:FirebaseFirestore.DocumentData)=>boolean){
  const collection=receipts(db,tenant,uid,kind);
  const totals=await Promise.all([...new Set(allowedScopes)].map(async scope=>{
    // Single-field equality avoids requiring a new composite index on HML.
    const [sourceDocs,readDocs]=await Promise.all([source.where(field,'==',scope).select(...(kind==='amendments'?['read','reason','row.source','row.id','row.payment','row.documentGrain','row.status']:['read','category','baseline'])).get(),collection.where('scope','==',scope).select('readAt').get()]);
    const unread=new Set(sourceDocs.docs.filter(doc=>doc.data().read!==true&&(include?include(doc.data()):kind!=='amendments'||isAmendmentChangeAlert(doc.data()))).map(doc=>doc.id));
    readDocs.docs.forEach(doc=>unread.delete(doc.id));
    return unread.size;
  }));
  return totals.reduce((total,value)=>total+value,0);
}

export async function markAllIndividualRead(db:FirebaseFirestore.Firestore,tenant:string,uid:string,kind:AlertKind,source:AlertSource,allowedScopes:string[],field:'scope'|'identityKey'='scope',authorize?:(tx:FirebaseFirestore.Transaction)=>Promise<void>){
  if(authorize)await db.runTransaction(authorize,{readOnly:true});
  const collection=receipts(db,tenant,uid,kind);
  let written=0;
  for(const scope of new Set(allowedScopes)){
    const [sourceDocs,readDocs]=await Promise.all([source.where(field,'==',scope).get(),collection.where('scope','==',scope).get()]);
    const already=new Set(readDocs.docs.map(doc=>doc.id));
    const pending=sourceDocs.docs.filter(doc=>doc.data().read!==true&&!already.has(doc.id)&&(kind!=='amendments'||isAmendmentChangeAlert(doc.data())));
    for(let index=0;index<pending.length;index+=400){
      if(authorize){
        const added=await db.runTransaction(async tx=>{
          await authorize(tx);const page=pending.slice(index,index+400),fresh=await tx.getAll(...page.map(doc=>source.doc(doc.id)),{fieldMask:kind==='amendments'?[field,'read','reason','row']:[field,'read']});
          let count=0;fresh.forEach(doc=>{if(doc.exists&&doc.get(field)===scope&&doc.get('read')!==true&&(kind!=='amendments'||isAmendmentChangeAlert(doc.data()!))){tx.set(collection.doc(doc.id),{scope,readAt:Timestamp.now()},{merge:true});count++;}});return count;
        });written+=added;continue;
      }
      const batch=db.batch();
      pending.slice(index,index+400).forEach(doc=>batch.set(collection.doc(doc.id),{scope,readAt:Timestamp.now()},{merge:true}));
      await batch.commit();
      written+=Math.min(400,pending.length-index);
    }
  }
  return written;
}
