import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';

/** Dedicated amendments Callable; the action is resolved inside this module. */
export async function requestAmendments<T>(tenantId:string,amendmentsAction:string,extra:Record<string,unknown>={}):Promise<{data:T}>{
  return httpsCallable<unknown,T>(functions,'manageAmendments',{timeout:540000})({
    ...extra,tenantId,action:amendmentsAction,clientRequestId:crypto.randomUUID(),
  });
}
