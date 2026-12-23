"use client";
import { SpatialButton } from "@/design-system";
import {useEffect,useRef,useState} from 'react';
import {useMandato} from '@/components/MandatoProvider';
import {callCallable,generateOperationId,normalizeCallableError} from '@/lib/backend/callables';
type Receipt={status:string;deliveryState?:string};
export function EmailDeliveryTest({cabinets,onResult}:{cabinets:Array<{id:string;name:string}>;onResult:()=>void}){
 const {user}=useMandato();
 const [recipient,setRecipient]=useState(user?.email??''),[tenantId,setTenantId]=useState('');
 const [busy,setBusy]=useState(false),[mode,setMode]=useState<'send'|'inspect'|'retry'>('send'),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [cooldownUntil,setCooldownUntil]=useState(0),[remaining,setRemaining]=useState(0);
 const pending=useRef<Record<string,unknown>|null>(null),inFlight=useRef(false);
 useEffect(()=>{
  if(!cooldownUntil)return;
  const update=()=>setRemaining(Math.max(0,Math.ceil((cooldownUntil-Date.now())/1000)));
  update();
  const timer=setInterval(()=>{update();if(Date.now()>=cooldownUntil)clearInterval(timer);},1000);
  return()=>clearInterval(timer);
 },[cooldownUntil]);
 function startCooldown(){setCooldownUntil(Date.now()+60_000);setRemaining(60);}
 async function submit(){
  if(inFlight.current||(mode==='send'&&Date.now()<cooldownUntil))return;
  inFlight.current=true;setBusy(true);setError('');setMessage('');
  const payload=pending.current??{version:1,action:'sendEmailDeliveryTest',operationId:generateOperationId(),recipient:recipient.trim(),tenantId:tenantId||null};
  pending.current=payload;
  try{
   const result=await callCallable<Record<string,unknown>,Receipt>('mandatoPlatformBilling',mode==='inspect'?{version:1,action:'inspectOperation',operationId:payload.operationId}:payload);
   if(result.status==='unknown'){
    setMode('retry');setMessage('O servidor não encontrou o recibo. Repita com segurança usando a mesma tentativa.');return;
   }
   if(result.deliveryState==='accepted'){
    startCooldown();
    pending.current=null;setMode('send');setMessage('O servidor de e-mail aceitou o teste. Confira a caixa de entrada e o spam. O resultado também está no histórico.');
   }else if(result.deliveryState==='failed'){
    startCooldown();
    pending.current=null;setMode('send');setError('O teste não foi enviado. Confira o remetente e a configuração SMTP antes de tentar novamente.');
   }else{
    setMode('inspect');setMessage('O resultado do teste é incerto. Consulte o recibo antes de tentar outro envio.');
   }
   onResult();
  }catch(err){
   const e=normalizeCallableError(err);
   if(e.isUncertain){setMode('inspect');setError('Não foi possível confirmar o envio. Consulte o resultado para evitar duplicação.');}
   else {
    pending.current=null;setMode('send');
    if(e.reason==='EMAIL_RATE_LIMIT')startCooldown();
    else setError(e.reason==='TENANT_UNAVAILABLE'?'O gabinete selecionado não está disponível.':e.reason==='ACTION_FORBIDDEN'?'Sua conta não pode executar testes de entrega.':'Não foi possível enviar o teste. Confira os dados e a configuração de e-mail.');
   }
  }finally{inFlight.current=false;setBusy(false);}
 }
 return <section aria-labelledby="email-test-heading" className="p-3 rounded atomic-border flex flex-col gap-3">
  <h3 id="email-test-heading" className="font-headline text-title-md">Teste de entrega</h3>
  <p>Envie uma mensagem de teste usando o template pronto. O envio será registrado no histórico.</p>
  <form onSubmit={e=>{e.preventDefault();void submit();}} className="flex flex-wrap items-end gap-3">
   <label className="min-w-0 max-w-full">Destinatário do teste<input type="email" aria-label="Destinatário do teste" required maxLength={254} value={recipient} disabled={busy||mode!=='send'} onChange={e=>setRecipient(e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"/></label>
   <label className="min-w-0 max-w-full">Gabinete do teste<select aria-label="Gabinete do teste" value={tenantId} disabled={busy||mode!=='send'} onChange={e=>setTenantId(e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"><option value="">Sem gabinete</option>{cabinets.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <SpatialButton variant="primary" type="submit" disabled={busy||(mode==='send'&&remaining>0)} className="p-2 rounded prime-gradient text-light-on-primary disabled:opacity-50">{busy?'Aguarde...':mode==='inspect'?'Consultar resultado do teste':mode==='retry'?'Repetir teste com segurança':'Enviar e-mail de teste'}</SpatialButton>
  </form>
  {mode==='send'&&remaining>0&&<p role="status">Novo teste disponível em até {remaining} s.</p>}
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
