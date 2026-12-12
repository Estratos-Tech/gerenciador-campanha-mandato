import {useState} from 'react';
import {signInWithCustomToken,signOut} from 'firebase/auth';
import {auth} from '@/lib/firebase';
export default function AssistantEmulatorNotice(){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const enter=async(cabinet:'alfa'|'beta')=>{
  setBusy(true);setError('');
  try{
   await signOut(auth);
   const response=await fetch('/__preview/emulator/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cabinet}),cache:'no-store'});
   const token=(await response.json() as {token?:unknown}|null)?.token;if(!response.ok||typeof token!=='string')throw Error();
   await signInWithCustomToken(auth,token);
  }catch{setError('Não foi possível entrar no gabinete fictício. Confira os emuladores locais.');}
  finally{setBusy(false);}
 };
 return <aside aria-label="Ambiente de teste local" className="border-b border-amber-500 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-50"><div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3"><p className="flex-1 text-sm"><strong>Teste local — dados fictícios.</strong> Auth e banco emulados. Use os botões abaixo; não informe sua senha real. A resposta de IA será identificada na tela.</p><button className="rounded-lg border border-current px-4 py-2 text-sm font-semibold disabled:opacity-50" disabled={busy} onClick={()=>void enter('alfa')}>Entrar no gabinete Alfa</button><button className="rounded-lg border border-current px-4 py-2 text-sm font-semibold disabled:opacity-50" disabled={busy} onClick={()=>void enter('beta')}>Entrar no gabinete Beta</button>{error&&<p role="alert" className="w-full text-sm">{error}</p>}</div></aside>;
}
