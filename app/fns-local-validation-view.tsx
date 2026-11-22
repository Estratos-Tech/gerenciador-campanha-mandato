import {useEffect,useRef,useState} from 'react';
import {auth} from '@/lib/firebase';
import {localFnsHealth,queryLocalFns} from '@/lib/fns-local-validation.mjs';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {LoaderCircle} from 'lucide-react';
import {formatCnpjInText} from '@/lib/format-cnpj';

type LocalResult={rows:{id:string;amendment:string;beneficiary:string;status:string;amount:number|null;date:string;detail:string}[];provenance:{url:string;payload:string;payloadHash:string;capturedAt:string}[];generatedAt:string;inputOrigin:string;coverage:string;cacheHit:boolean};
const currency=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function FnsLocalValidationView({tenantId,defaultName,onOpenRemote}:{tenantId:string;defaultName:string;onOpenRemote:()=>void}){
 const [amendment,setAmendment]=useState(''),[beneficiary,setBeneficiary]=useState('');
 const [health,setHealth]=useState<'checking'|'ready'|'unavailable'>('checking'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [result,setResult]=useState<LocalResult|null>(null),[opened,setOpened]=useState<string[]>([]);
 const request=useRef(0),controller=useRef<AbortController|null>(null);
 async function checkService(){setHealth('checking');try{await localFnsHealth();setHealth('ready');setError('');}catch{setHealth('unavailable');setError('O serviço de consulta FNS local não está disponível. Verifique se ele está iniciado e tente novamente.');}}
 useEffect(()=>{request.current++;controller.current?.abort();setAmendment('');setBeneficiary('');setResult(null);setOpened([]);setBusy(false);void checkService();return()=>{request.current++;controller.current?.abort();};},[tenantId]);
 async function consult(){
  const version=++request.current;controller.current?.abort();controller.current=new AbortController();
  setBusy(true);setError('');setResult(null);setOpened([]);
  try{
   const user=auth.currentUser;if(!user)throw new Error('Entre na homologação para consultar o FNS.');
   const token=await user.getIdToken();
   const response=await queryLocalFns({tenantId,amendment:amendment.replace(/\D/g,''),beneficiary,token,signal:controller.current.signal});
   if(request.current===version)setResult(response);
  }catch(cause){if(request.current===version)setError(cause instanceof Error?cause.message:'Não foi possível concluir a consulta FNS.');}
  finally{if(request.current===version)setBusy(false);}
 }
 return <section className="space-y-5">
  <div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Validação local · somente leitura</p><h1 className="mt-1 text-2xl font-bold">Consulta pública FNS</h1><p className="text-sm text-muted-foreground">{defaultName}. O acesso usa seu login e cliente da homologação.</p></div>
  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">Consulte propostas FAF no portal oficial sem token institucional FNS. Informe a emenda completa e o CNPJ do beneficiário. Esta validação não consulta SIOP, não grava dados e não substitui a consolidação das demais fontes.</div>
  <form className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2" onSubmit={event=>{event.preventDefault();void consult();}}>
   <label className="space-y-1 text-sm"><span>Código completo da emenda</span><Input value={amendment} onChange={event=>setAmendment(event.target.value)} placeholder="Exercício + autor + número (12 dígitos)" inputMode="numeric" maxLength={18} required/><span className="block text-xs text-muted-foreground">O autor deve corresponder ao cadastrado no seu cliente.</span></label>
   <label className="space-y-1 text-sm"><span>CNPJ do beneficiário</span><Input value={beneficiary} onChange={event=>setBeneficiary(event.target.value)} placeholder="00.000.000/0000-00" inputMode="numeric" maxLength={24} required/><span className="block text-xs text-muted-foreground">O vínculo só é aceito quando a proposta oficial publica o mesmo CNPJ.</span></label>
   <div className="flex flex-wrap items-center gap-3 md:col-span-2"><Button type="submit" disabled={busy||health!=='ready'||amendment.replace(/\D/g,'').length!==12||beneficiary.replace(/\D/g,'').length!==14}>{busy&&<LoaderCircle className="animate-spin"/>}{busy?'Consultando o portal FNS…':'Consultar FNS público'}</Button>{health==='checking'&&<span className="text-sm text-muted-foreground">Verificando o serviço local…</span>}{health==='ready'&&<span className="text-sm text-green-700">Serviço local disponível</span>}{health==='unavailable'&&<Button type="button" variant="outline" onClick={()=>void checkService()}>Verificar serviço</Button>}</div>
  </form>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {result&&<div className="space-y-4"><div className="rounded-xl border p-4 text-sm"><p><strong>Cobertura parcial:</strong> propostas FAF do exercício e município identificado. Outras modalidades, anos ou beneficiários podem ficar fora da consulta.</p><p className="mt-2 text-muted-foreground">Consulta {new Date(result.generatedAt).toLocaleString('pt-BR')}{result.cacheHit?' · resultado em cache local':''}. {result.inputOrigin}</p><p className="mt-2">Valores de indicação e situação da proposta não confirmam pagamento da emenda nem crédito em conta.</p></div>
   {!result.rows.length&&<p className="rounded-xl border p-4 text-sm">Nenhuma proposta vinculada nesta consulta parcial. Isso não confirma ausência de repasses.</p>}
   {result.rows.map(row=><article key={row.id} className="space-y-2 rounded-xl border bg-card p-5 text-sm"><h2 className="font-bold">Emenda {row.amendment}</h2><p>Beneficiário: {formatCnpjInText(row.beneficiary)}</p><p>Situação da proposta: <strong>{row.status}</strong></p><p>Valor indicado por esta emenda: <strong>{currency(row.amount)}</strong></p><p className="text-muted-foreground">{row.detail}</p></article>)}
   <details className="space-y-3 rounded-xl border p-4 text-sm"><summary className="cursor-pointer font-semibold">Evidência original e proveniência</summary>{result.provenance.map(item=><div key={item.payloadHash+item.url} className="space-y-2 border-t pt-3"><a className="break-all text-primary underline" href={item.url} target="_blank" rel="noreferrer">Consulta oficial</a><p>Coleta: {new Date(item.capturedAt).toLocaleString('pt-BR')}</p><p className="break-all text-xs text-muted-foreground">SHA-256: {item.payloadHash}</p><Button type="button" variant="outline" onClick={()=>setOpened(values=>values.includes(item.payloadHash)?values.filter(value=>value!==item.payloadHash):[...values,item.payloadHash])}>Ver resposta original</Button>{opened.includes(item.payloadHash)&&<pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs">{item.payload}</pre>}</div>)}</details>
  </div>}
  <div className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm"><a className="text-primary underline" href="https://consultafns.saude.gov.br/#/proposta" target="_blank" rel="noreferrer">Abrir portal oficial FNS</a><Button type="button" variant="outline" onClick={onOpenRemote}>Outras consultas de emendas</Button><span className="text-xs text-muted-foreground">As demais consultas dependem do backend remoto de emendas.</span></div>
 </section>;
}
