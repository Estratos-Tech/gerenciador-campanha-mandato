"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import {useEffect,useRef,useState} from 'react';
import {callCallable} from '@/lib/backend/callables';
type Account={uid:string;email:string|null;name:string|null;role:string;active:boolean;emailVerified:boolean;authState:string};
type Directory={items:Account[];nextCursor:string|null;invitedAdministrator:{email:string;invitationState:string;authState:string;emailVerified:boolean}|null};
export function DeploymentAccounts({tenantId}:{tenantId:string}){
 const [data,setData]=useState<Directory|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=useRef(true),inFlight=useRef(false);
 async function load(cursor?:string){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const result=await callCallable<Record<string,unknown>,Directory>('mandatoPlatformBilling',{version:1,action:'listDeploymentAccounts',tenantId,...(cursor?{cursor}:{})});
   if(current.current)setData(previous=>({...result,items:cursor?[...(previous?.items??[]),...result.items.filter(row=>!previous?.items.some(old=>old.uid===row.uid))]:result.items}));
  }catch{if(current.current)setError('Não foi possível consultar as contas desta implantação. Tente atualizar.');}
  finally{inFlight.current=false;if(current.current)setBusy(false);}
 }
 useEffect(()=>{current.current=true;void load();return()=>{current.current=false;};},[tenantId]);
 return <section aria-label="Contas da implantação" className="p-3 rounded atomic-border flex flex-col gap-3 min-w-0">
  <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Contas da implantação</h3><SpatialButton variant="ghost" type="button" disabled={busy} onClick={()=>void load()} className="underline disabled:opacity-50">Atualizar contas</SpatialButton></div>
  <p className="text-body-sm">Contas vinculadas a este gabinete. O convite pendente não concede acesso nem cria outra conta para um e-mail já cadastrado.</p>
  {busy&&<LoadingIndicator>Consultando contas...</LoadingIndicator>}
  {error&&<p role="alert">{error}</p>}
  {data?.invitedAdministrator&&<div className="text-body-sm break-words">
   <strong>Administrador convidado: </strong>{data.invitedAdministrator.email}
   <p>{data.invitedAdministrator.authState==='not_registered'?'Conta ainda não cadastrada':data.invitedAdministrator.authState==='disabled'?'Conta desativada no Firebase':'Conta já cadastrada; entrar com o acesso existente'} · {data.invitedAdministrator.emailVerified?'E-mail verificado':'E-mail não verificado'} · Convite {data.invitedAdministrator.invitationState}</p>
  </div>}
  {data?.items.length===0&&!error&&!busy&&<p>Nenhuma conta vinculada a esta implantação.</p>}
  {!!data?.items.length&&<div className="overflow-x-auto"><table className="w-full text-body-sm"><thead><tr><th className="text-left">Conta</th><th className="text-left">Vínculo</th><th className="text-left">Situação</th></tr></thead><tbody>{data.items.map(account=><tr key={account.uid} className="border-t border-light-outline-variant"><td className="py-2 break-all">{account.email??'Sem e-mail no Firebase'}{account.name&&<p>{account.name}</p>}</td><td>{account.role==='initial_administrator'?'Administrador inicial':'Membro'} · {account.active?'Vínculo ativo':'Vínculo inativo'}</td><td>{account.authState==='missing'?'Conta ausente no Firebase':account.authState==='disabled'?'Conta desativada no Firebase':account.emailVerified?'E-mail verificado':'E-mail não verificado'}</td></tr>)}</tbody></table></div>}
  {data?.nextCursor&&<SpatialButton variant="ghost" type="button" disabled={busy} onClick={()=>void load(data.nextCursor!)} className="underline disabled:opacity-50">Carregar mais contas</SpatialButton>}
 </section>;
}
