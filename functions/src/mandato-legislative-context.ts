import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {type MandatoPermission} from './mandato-policy';
import {readMandatoAuthorization,assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';

export async function legislativeContext(db:Firestore,tx:Transaction,uid:string|undefined,permission:MandatoPermission){
  const {actor,tenantId}=await readMandatoAuthorization(db,tx,uid);
  assertMandatoAction(actor,permission,tenantId);
  return {uid:actor.uid,tenantId,root:db.doc(`mandatoLegislative/${tenantId}`)};
}
