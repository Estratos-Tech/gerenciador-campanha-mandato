export function cancelled(){return Object.assign(new Error('Inicialização local cancelada.'),{name:'AbortError'});}
export function abortable(promise,signal){
  if(signal.aborted){void Promise.resolve(promise).catch(()=>{});return Promise.reject(cancelled());}
  return new Promise((resolve,reject)=>{
    const stop=()=>reject(cancelled());signal.addEventListener('abort',stop,{once:true});
    Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
  });
}

/** Installed before startup awaits; cleanup owners register before acquiring async resources. */
export function createLocalLifetime({signals=true}={}){
  const controller=new AbortController(),hooks=new Set();let closing;
  const register=cleanup=>{
    let called=false;
    const once=()=>{if(called)return;called=true;return cleanup();};
    if(closing||controller.signal.aborted)void Promise.resolve().then(once).catch(()=>{});else hooks.add(once);
    return ()=>hooks.delete(once);
  };
  const close=()=>closing??=(async()=>{for(const hook of [...hooks].reverse()){hooks.delete(hook);try{await hook();}catch{/* Preserve the startup/business error. */}}})();
  const exitCleanup=()=>{for(const hook of [...hooks].reverse()){try{void hook();}catch{}}};
  const stop=name=>{controller.abort();void close().finally(()=>process.exit(name==='SIGINT'?130:143));};
  const int=()=>stop('SIGINT'),term=()=>stop('SIGTERM');
  if(signals){process.on('SIGINT',int);process.on('SIGTERM',term);process.once('exit',exitCleanup);}
  return {signal:controller.signal,register,close,abort:()=>{controller.abort();return close();},dispose:async()=>{await close();if(signals){process.off('SIGINT',int);process.off('SIGTERM',term);process.off('exit',exitCleanup);}}};
}
