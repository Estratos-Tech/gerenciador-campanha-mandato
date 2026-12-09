/** One page owns its controller. Clearing/unmounting makes every late response inert. */
export function createReadChatRunner({request,onResult,onError,onBusy}) {
 let sequence=0,controller;
 return {
  async send(message){
   const current=++sequence;controller?.abort();controller=new AbortController();onBusy(true);
   try{const response=await request(message,controller.signal);if(current===sequence)onResult(response);}
   catch(error){if(current===sequence&&!controller.signal.aborted)onError(error instanceof Error?error.message:'Não foi possível consultar os dados.');}
   finally{if(current===sequence){controller=undefined;onBusy(false);}}
  },
  clear(){sequence++;controller?.abort();controller=undefined;onBusy(false);},
 };
}
