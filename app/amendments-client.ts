import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';

/** Existing Callable transport, with tenant/action fixed by the caller. */
export async function requestAmendments<T>(tenantId:string,amendmentsAction:string,extra:Record<string,unknown>={}):Promise<{data:T}>{
  return httpsCallable<unknown,T>(functions,'createPerson',{timeout:540000})({
    ...extra,tenantId,action:'amendments',amendmentsAction,clientRequestId:crypto.randomUUID(),
  });
}
