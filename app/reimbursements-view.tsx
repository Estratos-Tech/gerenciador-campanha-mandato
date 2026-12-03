'use client';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {MoneyInput} from '@/components/ui/money-input';
import {Textarea} from '@/components/ui/textarea';
import {UploadCloud} from 'lucide-react';
type Invoice={id:string;version:string;supplier:string;supplierDocument:string;number:string;issuedAt:string;amountCents:number;category:string;description:string;paid:boolean;status:string;reviewReason:string;updatedAt:string;attachment:{name:string;type:string;size:number}|null};
const statuses:Record<string,string>={draft:'Rascunho',review:'Aguardando revisão',approved:'Aprovada internamente',rejected:'Recusada internamente',archived:'Arquivada'};
const actions:Record<string,string>={submit:'Solicitar revisão',approve:'Aprovar internamente',reject:'Recusar',reopen:'Reabrir rascunho',archive:'Arquivar'};
const blank={supplier:'',supplierDocument:'',number:'',issuedAt:'',amount:'',category:'',description:'',paid:false};
const money=(n:unknown)=>typeof n==='number'?n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Não informado';
function officialDocument(value:unknown) {
 try {const u=new URL(String(value));return u.protocol==='https:'&&(u.hostname==='camara.leg.br'||u.hostname.endsWith('.camara.leg.br'))?u.href:null;}catch{return null;}
}
export function ReimbursementsView({tenantId,clientName}:{tenantId:string;clientName:string}){
 const [rows,setRows]=useState<Invoice[]>([]),[limited,setLimited]=useState(false),[filter,setFilter]=useState('active');
 const [form,setForm]=useState(blank),[editing,setEditing]=useState<Invoice|null>(null),[file,setFile]=useState<File|null>(null),[fileKey,setFileKey]=useState(0),[formOpen,setFormOpen]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reason,setReason]=useState(''),[reviewing,setReviewing]=useState<Invoice|null>(null),[history,setHistory]=useState<any[]|null>(null);
 const [year,setYear]=useState(new Date().getFullYear()),[published,setPublished]=useState<{rows:any[];page:number;hasMore:boolean;url:string;year:number}|null>(null);
 const api=async(action:string,data:Record<string,unknown>={})=>(await httpsCallable<any,any>(functions,'createPerson',{timeout:120000})({action:'reimbursements',reimbursementAction:action,tenantId,...data})).data;
 async function refresh(){const r=await api('list');setRows(r.rows);setLimited(r.limited);}
 async function run(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Não foi possível concluir.');}finally{setBusy(false);}}
 useEffect(()=>{void run(refresh);},[tenantId]);
 function edit(row?:Invoice){setEditing(row||null);setForm(row?{supplier:row.supplier,supplierDocument:row.supplierDocument,number:row.number,issuedAt:row.issuedAt,amount:(row.amountCents/100).toFixed(2),category:row.category,description:row.description,paid:row.paid}:blank);setFile(null);setFileKey(x=>x+1);setFormOpen(true);}
 async function save(){
  const value=Number(form.amount.replace(',','.'));
  if(!Number.isFinite(value)||value<=0||!/^\d+(?:[.,]\d{1,2})?$/.test(form.amount))throw new Error('Informe o valor com até duas casas decimais.');
  let attachment;
  if(file){
   if(file.size>2*1024*1024)throw new Error('O anexo deve ter até 2 MB.');
   const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Falha ao ler o arquivo.'));reader.readAsDataURL(file);});
   attachment={name:file.name,base64};
  }
  await api('save',{id:editing?.id,version:editing?.version,values:{...form,amountCents:Math.round(value*100)},...(attachment?{attachment}:{})});
  setFormOpen(false);setEditing(null);setFile(null);await refresh();setNotice('Rascunho salvo. Nenhum documento foi enviado à Câmara.');
 }
 async function change(row:Invoice,action:string){
  await api(action,{id:row.id,version:row.version,reason});setReason('');setReviewing(null);await refresh();
  setNotice(action==='approve'?'Nota aprovada internamente. Ainda não enviada ao Cotas Net.':'Situação interna atualizada.');
 }
 async function download(row:Invoice){
  const f=await api('attachment',{id:row.id}),bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:f.type})),a=document.createElement('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 const shown=rows.filter(r=>filter==='all'||(filter==='active'?r.status!=='archived':r.status===filter));
 return <section className="space-y-5">
  <div><p className="eyebrow">Gestão de mandato</p><h1 className="text-3xl font-black">Notas e reembolsos</h1><p>{clientName}</p></div>
  <article className="mandate-source-warning rounded-2xl border border-amber-400 bg-card p-5 space-y-2"><h2 className="font-bold">Envio ao Cotas Net: aguardando integração</h2><p>Você já pode cadastrar documentos e fazer a revisão interna. A aprovação aqui não protocola uma solicitação de reembolso na Câmara.</p><p className="text-sm">Para habilitar o envio, precisamos do acesso do gabinete e da documentação de integração fornecida pela Câmara. A API pública disponível permite consultar despesas já publicadas.</p><a href="https://www.camara.leg.br/internet/servicos-tic/cotas-ficha-cotasnet.htm" target="_blank" rel="noreferrer" className="underline">Serviço oficial Cotas Net e unidade gestora (Cogep)</a></article>
  {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
  {notice&&<p role="status" className="mandate-surface rounded-xl border p-4">{notice}</p>}
  <article className="mandate-surface rounded-2xl border bg-card p-5 space-y-4"><div className="flex flex-wrap justify-between gap-3"><h2 className="font-bold">Documentos do cliente</h2><Button disabled={busy} onClick={()=>edit()}>Cadastrar nota</Button></div>
   <label>Situação<select className="mandate-control block rounded border bg-background p-2" value={filter} onChange={e=>setFilter(e.target.value)}><option value="active">Todos os ativos</option><option value="all">Incluindo arquivados</option>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <p className="text-sm">Notas internas: {rows.filter(r=>r.status!=='archived').length} · Aguardando revisão: {rows.filter(r=>r.status==='review').length} · Aprovadas e não enviadas: {rows.filter(r=>r.status==='approved').length}</p>
   {limited&&<p className="mandate-source-warning rounded-xl border p-3 text-sm">Exibindo os 200 registros atualizados mais recentemente. A consulta pode não representar todo o histórico.</p>}
   {!shown.length&&<p role="status" className="mandate-reimbursement-empty rounded-xl border p-4">Nenhum documento nesta situação.</p>}
   {shown.map(row=><div key={row.id} className="mandate-reimbursement-row space-y-2 rounded-xl border p-4"><h3 className="font-semibold">Nota {row.number} · {row.supplier} · {money(row.amountCents/100)}</h3><p className="flex flex-wrap items-center gap-2"><span className="mandate-reimbursement-status rounded-full border px-2 py-1 text-xs font-semibold" data-status={row.status}>{statuses[row.status]||row.status}</span><span>{row.issuedAt.split('-').reverse().join('/')} · {row.category}</span></p><p className="text-sm">{row.description}</p><p className="text-xs text-muted-foreground">Não enviada ao Cotas Net. Quitação informada pelo responsável: {row.paid?'sim':'não'}.</p>{row.reviewReason&&<p>Motivo da recusa: {row.reviewReason}</p>}
    <div className="flex flex-wrap gap-2">
     {row.attachment&&<Button variant="outline" disabled={busy} onClick={()=>run(()=>download(row))}>Baixar {row.attachment.name}</Button>}
     {row.status==='draft'&&<><Button variant="outline" disabled={busy} onClick={()=>edit(row)}>Editar rascunho</Button><Button disabled={busy} onClick={()=>run(()=>change(row,'submit'))}>Solicitar revisão</Button></>}
     {row.status==='review'&&<><Button disabled={busy} onClick={()=>run(()=>change(row,'approve'))}>Aprovar internamente</Button><Button variant="outline" disabled={busy} onClick={()=>{setReviewing(row);setReason('');}}>Recusar</Button></>}
     {['approved','rejected','archived'].includes(row.status)&&<Button variant="outline" disabled={busy} onClick={()=>run(()=>change(row,'reopen'))}>Reabrir rascunho</Button>}
     {row.status!=='archived'&&<Button variant="ghost" disabled={busy} onClick={()=>run(()=>change(row,'archive'))}>Arquivar</Button>}
     <Button variant="ghost" disabled={busy} onClick={()=>run(async()=>setHistory((await api('audit',{id:row.id})).rows))}>Histórico</Button>
    </div>
   </div>)}
  </article>
  {formOpen&&<form className="mandate-surface rounded-2xl border bg-card p-5 space-y-4" onSubmit={e=>{e.preventDefault();void run(save);}}><h2 className="font-bold">{editing?'Editar rascunho':'Cadastrar nota fiscal'}</h2>
   <div className="grid gap-4 md:grid-cols-2">
    <label>Fornecedor<Input required maxLength={160} value={form.supplier} onChange={e=>setForm({...form,supplier:e.target.value})}/></label>
    <label>CPF/CNPJ do fornecedor<Input required disabled={!!editing} value={form.supplierDocument} onChange={e=>setForm({...form,supplierDocument:e.target.value})}/></label>
    <label>Número da nota<Input required disabled={!!editing} value={form.number} onChange={e=>setForm({...form,number:e.target.value})}/></label>
    <label>Data de emissão<Input required type="date" disabled={!!editing} value={form.issuedAt} onChange={e=>setForm({...form,issuedAt:e.target.value})}/></label>
    <label>Valor do documento (R$)<MoneyInput required placeholder="850,00" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
    <label>Categoria interna<Input required maxLength={120} placeholder="Ex.: hospedagem" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></label>
   </div>
   <label className="block">Descrição da despesa<Textarea required maxLength={2000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <label data-slot="file-upload" className="flex cursor-pointer flex-col items-center gap-2 p-5 text-center"><UploadCloud aria-hidden="true" className="size-6 text-primary"/><span className="font-semibold">Documento fiscal</span><span className="text-sm text-muted-foreground">PDF, PNG ou JPEG, até 2 MB · clique para selecionar</span><Input key={fileKey} className="sr-only" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e=>setFile(e.target.files?.[0]||null)}/>{file&&<span className="text-sm font-medium">Selecionado: {file.name}</span>}{editing?.attachment&&<span className="text-xs">Anexo atual: {editing.attachment.name}. Deixe sem selecionar para manter.</span>}</label>
   <label className="flex gap-2"><input className="mandate-native-checkbox" type="checkbox" checked={form.paid} onChange={e=>setForm({...form,paid:e.target.checked})}/> Confirmo que a despesa está quitada.</label>
   <p className="text-xs text-muted-foreground">O anexo fica restrito aos administradores autorizados deste cliente. A categoria e a revisão são internas e não representam aprovação da Câmara.</p>
   <div className="flex gap-2"><Button disabled={busy} type="submit">Salvar rascunho</Button><Button disabled={busy} type="button" variant="outline" onClick={()=>setFormOpen(false)}>Cancelar</Button></div>
  </form>}
  {reviewing&&<article className="mandate-surface rounded-2xl border bg-card p-5 space-y-3"><h2 className="font-bold">Recusar nota {reviewing.number}</h2><label>Motivo<Textarea value={reason} maxLength={2000} onChange={e=>setReason(e.target.value)}/></label><Button disabled={busy||!reason.trim()} onClick={()=>run(()=>change(reviewing,'reject'))}>Confirmar recusa interna</Button><Button variant="ghost" onClick={()=>setReviewing(null)}>Cancelar</Button></article>}
  {history&&<article className="mandate-surface rounded-2xl border bg-card p-5 space-y-2"><h2 className="font-bold">Histórico interno</h2>{history.map((h,i)=><p key={i} className="text-sm">{new Date(h.at).toLocaleString('pt-BR')} · {actions[h.action]||h.action} · {statuses[h.status]||h.status}{h.reason?` · ${h.reason}`:''}</p>)}<Button variant="ghost" onClick={()=>setHistory(null)}>Fechar histórico</Button></article>}
  <article className="mandate-surface rounded-2xl border bg-card p-5 space-y-3"><h2 className="font-bold">Despesas publicadas pela Câmara</h2><p className="text-sm">Consulta pública do parlamentar cadastrado. Esses dados não mostram a fila privada de solicitações do Cotas Net nem todas as notas emitidas para o CPF/CNPJ.</p><label>Ano<Input type="number" min={2008} max={new Date().getFullYear()} value={year} onChange={e=>{setYear(Number(e.target.value));setPublished(null);}} disabled={busy}/></label><Button disabled={busy} onClick={()=>run(async()=>setPublished(await api('public',{year,page:1})))}>Consultar publicações</Button>
   {published&&<><a href={published.url} target="_blank" rel="noreferrer" className="block underline">Fonte oficial · {published.year} · página {published.page}</a>{!published.rows.length&&<p role="status" className="mandate-reimbursement-empty rounded-xl border p-4">Nenhum registro retornado nesta consulta pública. Isso não confirma ausência de notas ou de solicitações pendentes no Cotas Net.</p>}{published.rows.map((r,i)=><div key={i} className="mandate-public-expense rounded-xl border p-4 text-sm"><strong>{String(r.nomeFornecedor||'Fornecedor não informado')} · documento {String(r.numDocumento||'não informado')}</strong><p>{String(r.tipoDespesa||'')} · {String(r.dataDocumento||'')}</p><p>Documento: {money(r.valorDocumento)} · Glosa: {money(r.valorGlosa)} · Débito na cota: {money(r.valorLiquido)}</p><p>Lote: {String(r.codLote||'não informado')} · Identificador de ressarcimento: {String(r.numRessarcimento||'não informado')}</p>{officialDocument(r.urlDocumento)&&<a href={officialDocument(r.urlDocumento)!} target="_blank" rel="noreferrer" className="underline">Documento publicado</a>}</div>)}<p className="text-xs">O valor líquido é o débito na cota parlamentar; não é uma confirmação de crédito bancário.</p><div className="flex gap-2"><Button variant="outline" disabled={busy||published.page===1} onClick={()=>run(async()=>setPublished(await api('public',{year:published.year,page:published.page-1})))}>Anterior</Button><Button variant="outline" disabled={busy||!published.hasMore} onClick={()=>run(async()=>setPublished(await api('public',{year:published.year,page:published.page+1})))}>Próxima</Button></div></>}
  </article>
 </section>;
}
