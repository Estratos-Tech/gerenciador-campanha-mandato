"use client";
import {useEffect,useMemo,useRef,useState,type DragEvent,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {auth} from '@/lib/firebase';
import {Sheet,SheetContent,SheetDescription,SheetHeader,SheetTitle} from '@/components/ui/sheet';
import {requestAmendments} from './amendments-client';
import {useAmendmentTracking,type TrackedAmendment,type TrackedNote,type TrackedNotesPage,type TrackingStage} from './use-amendment-tracking';
import { AmendmentsDashboardBanner, AmendmentsSectionContainer } from './amendments-dashboard-layout';
import './amendments-dashboard.css';
import './amendments-neural.css';
import './amendments-tracking-page.css';

const priorityLabel={normal:'Rotina',high:'Prioridade alta',critical:'Atenção imediata'} as const;
const stages=[
  {id:'queue',label:'Para revisar',description:'Na fila da equipe'},
  {id:'reviewing',label:'Em revisão',description:'Em análise pela equipe'},
  {id:'waiting',label:'Aguardando retorno',description:'Depende de resposta ou providência'},
  {id:'reviewed',label:'Revisada',description:'Revisão interna concluída'},
] as const satisfies ReadonlyArray<{id:TrackingStage;label:string;description:string}>;
const stageIndex=(stage:TrackingStage)=>Math.max(0,stages.findIndex(item=>item.id===stage));
const date=(value:string|null)=>value?new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR'):'Não definida';
const timestamp=(value:string|null)=>value?new Date(value).toLocaleString('pt-BR'):'Data indisponível';
function officialTitle(item:TrackedAmendment){
  const name=item.row?.programIdentities?.map(program=>program.name).find(Boolean)||item.row?.rows.find(record=>record.budgetProgramName)?.budgetProgramName;
  return name||'Programa não identificado no retrato';
}

export function AmendmentsTrackingPage({tenantId}:{tenantId:string}){
  const tracking=useAmendmentTracking(tenantId);
  const preferenceKey=`amendments-tracking-view:${auth.currentUser?.uid||'anonymous'}:${tenantId}`;
  const [view,setView]=useState<'kanban'|'list'>(()=>{
    try{return localStorage.getItem(preferenceKey)==='list'?'list':'kanban';}catch{return 'kanban';}
  });
  const [draggedCode,setDraggedCode]=useState<string|null>(null),[dropStage,setDropStage]=useState<TrackingStage|null>(null);
  const [search,setSearch]=useState(''),[selectedCode,setSelectedCode]=useState<string|null>(null),[notes,setNotes]=useState<TrackedNote[]>([]),[next,setNext]=useState<string|null>(null),[notesBusy,setNotesBusy]=useState(false),[notesError,setNotesError]=useState('');
  const [priority,setPriority]=useState<TrackedAmendment['priority']>('normal'),[ownerLabel,setOwnerLabel]=useState(''),[nextReviewDate,setNextReviewDate]=useState(''),[noteText,setNoteText]=useState(''),[saving,setSaving]=useState(false);
  const [latestNotes,setLatestNotes]=useState<Record<string,TrackedNote>>({}),[loadingLatest,setLoadingLatest]=useState<Record<string,boolean>>({}),[latestErrors,setLatestErrors]=useState<Record<string,boolean>>({});
  const pendingNoteId=useRef<string|null>(null);
  const selected=tracking.data?.items.find(item=>item.amendment===selectedCode)||null;
  const visible=useMemo(()=>tracking.data?.items.filter(item=>{
    const term=search.trim().toLocaleLowerCase('pt-BR');
    return !term||[item.amendment,item.ownerLabel,officialTitle(item),item.row?.paymentStatus||''].some(text=>text.toLocaleLowerCase('pt-BR').includes(term));
  })||[],[tracking.data,search]);
  useEffect(()=>{try{localStorage.setItem(preferenceKey,view);}catch{/* A preferência é opcional. */}},[preferenceKey,view]);
  function move(item:TrackedAmendment,stage:TrackingStage){
    if((item.stage||'queue')===stage||tracking.mutating===item.amendment)return;
    void tracking.move(item.amendment,stage).catch(()=>{});
  }
  function startDrag(event:DragEvent<HTMLElement>,code:string){
    event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('application/x-mandato-amendment',code);setDraggedCode(code);
  }
  function drop(event:DragEvent<HTMLElement>,stage:TrackingStage){
    event.preventDefault();setDropStage(null);setDraggedCode(null);
    const code=event.dataTransfer.getData('application/x-mandato-amendment')||draggedCode;
    const item=tracking.data?.items.find(row=>row.amendment===code);
    if(item)move(item,stage);
  }
  async function loadLatest(item:TrackedAmendment){
    if((latestNotes[item.amendment]&&(!item.latestNoteAt||latestNotes[item.amendment].createdAt===item.latestNoteAt))||loadingLatest[item.amendment])return;
    setLoadingLatest(current=>({...current,[item.amendment]:true}));setLatestErrors(current=>({...current,[item.amendment]:false}));
    try{const {data}=await requestAmendments<TrackedNotesPage>(tenantId,'trackedNotes',{amendment:item.amendment});
      if(data.notes[0])setLatestNotes(current=>({...current,[item.amendment]:data.notes[0]}));
    }catch{setLatestErrors(current=>({...current,[item.amendment]:true}));}
    finally{setLoadingLatest(current=>({...current,[item.amendment]:false}));}
  }
  function renderCard(item:TrackedAmendment,mode:'kanban'|'list'){
    const currentStage=item.stage||'queue',index=stageIndex(currentStage);
    return <article className={`card tracking-card ${mode==='kanban'?'tracking-kanban-card':''}`} key={item.amendment}
      draggable={mode==='kanban'&&tracking.mutating!==item.amendment}
      onDragStart={mode==='kanban'?event=>startDrag(event,item.amendment):undefined}
      onDragEnd={mode==='kanban'?()=>{setDraggedCode(null);setDropStage(null);}:undefined}>
      <header><div><p className="tracking-card-year">Exercício {item.year} · {item.row?.essential?.rp||'RP não informado'}</p><h3><Link to={`/emendas?exercicio=${item.year}&emenda=${item.amendment}`}>Emenda {item.amendment} ↗</Link></h3><p className="tracking-card-program">{officialTitle(item)}</p></div><span className={`tracking-priority ${item.priority}`}>{priorityLabel[item.priority]}</span></header>
      {mode==='list'&&<span className="tracking-stage-chip">Etapa da equipe · {stages[index].label}</span>}
      <div className="tracking-card-context"><span><small>Situação financeira publicada</small><strong className="tracking-official-state">{item.row?.paymentStatus||'Retrato da emenda indisponível'}</strong></span></div>
      <details className="tracking-card-extra"><summary><span>Planejamento e notas</span><small>{item.noteCount} {item.noteCount===1?'nota':'notas'}</small></summary><div className="tracking-card-extra-body"><div className="tracking-card-context tracking-card-private"><span><small>Responsável informado</small><strong>{item.ownerLabel||'Não definido'}</strong></span><span><small>Próxima revisão</small><strong>{date(item.nextReviewDate)}</strong></span></div>{item.noteCount>0?<details className="tracking-card-note" onToggle={event=>{if(event.currentTarget.open)void loadLatest(item);}}><summary><span>Última anotação</span><small>{item.latestNoteAt?new Date(item.latestNoteAt).toLocaleDateString('pt-BR'):'Data indisponível'}</small></summary><p>{loadingLatest[item.amendment]?'Carregando texto…':latestErrors[item.amendment]?'Não foi possível carregar o texto completo. Feche e abra para tentar novamente.':latestNotes[item.amendment]&&(!item.latestNoteAt||latestNotes[item.amendment].createdAt===item.latestNoteAt)?latestNotes[item.amendment].text:'Aguardando texto completo…'}</p>{item.latestNoteAt&&<span>{item.latestNoteBy?`${item.latestNoteBy} · `:''}{timestamp(item.latestNoteAt)}</span>}</details>:<p className="tracking-note-empty">Nenhuma anotação registrada.</p>}</div></details>
      <footer><button type="button" onClick={()=>setSelectedCode(item.amendment)}>Abrir acompanhamento</button><div className="tracking-card-move" role="group" aria-label={`Mover emenda ${item.amendment} entre etapas`}><button type="button" className="tracking-secondary" aria-label={`Mover emenda ${item.amendment} para ${stages[Math.max(0,index-1)].label}`} title={index>0?`Mover para ${stages[index-1].label}`:'Primeira etapa'} disabled={index===0||tracking.mutating===item.amendment} onClick={()=>move(item,stages[index-1].id)}>←</button><button type="button" className="tracking-secondary" aria-label={`Mover emenda ${item.amendment} para ${stages[Math.min(stages.length-1,index+1)].label}`} title={index<stages.length-1?`Mover para ${stages[index+1].label}`:'Última etapa'} disabled={index===stages.length-1||tracking.mutating===item.amendment} onClick={()=>move(item,stages[index+1].id)}>→</button></div><button type="button" className="tracking-secondary" aria-label={`Encerrar acompanhamento da emenda ${item.amendment}`} disabled={tracking.mutating===item.amendment} onClick={()=>void tracking.setTracked(item.amendment,false).catch(()=>{})}>{tracking.mutating===item.amendment?'Salvando…':mode==='kanban'?'Encerrar':'Encerrar acompanhamento'}</button></footer>
    </article>;
  }
  useEffect(()=>{
    if(!selected)return;
    setPriority(selected.priority);setOwnerLabel(selected.ownerLabel);setNextReviewDate(selected.nextReviewDate||'');setNoteText('');pendingNoteId.current=null;
  },[selectedCode]);
  useEffect(()=>{
    if(!selectedCode)return;
    let active=true;setNotesBusy(true);setNotesError('');setNotes([]);setNext(null);
    void requestAmendments<TrackedNotesPage>(tenantId,'trackedNotes',{amendment:selectedCode})
      .then(({data})=>{if(active){setNotes(data.notes);setNext(data.next);}})
      .catch(()=>{if(active)setNotesError('Não foi possível carregar as anotações.');})
      .finally(()=>{if(active)setNotesBusy(false);});
    return()=>{active=false;};
  },[tenantId,selectedCode]);
  async function loadMore(){if(!selectedCode||!next||notesBusy)return;setNotesBusy(true);setNotesError('');
    try{const {data}=await requestAmendments<TrackedNotesPage>(tenantId,'trackedNotes',{amendment:selectedCode,after:next});setNotes(current=>[...current,...data.notes]);setNext(data.next);}
    catch{setNotesError('Não foi possível carregar as anotações anteriores.');}finally{setNotesBusy(false);}
  }
  async function savePlan(event:FormEvent){event.preventDefault();if(!selected)return;setSaving(true);
    try{await tracking.update(selected.amendment,{priority,ownerLabel:ownerLabel.trim(),nextReviewDate:nextReviewDate||null});}
    catch{/* The shared error is displayed below the form. */}finally{setSaving(false);}
  }
  async function addNote(event:FormEvent){event.preventDefault();if(!selected||!noteText.trim())return;setSaving(true);setNotesError('');
    const id=pendingNoteId.current||crypto.randomUUID();pendingNoteId.current=id;
    try{await tracking.addNote(selected.amendment,noteText.trim(),id);pendingNoteId.current=null;setNoteText('');setLatestNotes(current=>{const next={...current};delete next[selected.amendment];return next;});
      const {data}=await requestAmendments<TrackedNotesPage>(tenantId,'trackedNotes',{amendment:selected.amendment});setNotes(data.notes);setNext(data.next);
    }catch{setNotesError('Não foi possível confirmar a anotação. Tente novamente; a mesma operação será reutilizada.');}
    finally{setSaving(false);}
  }
  return <div className="amendments-prototype amendments-neural amendments-tracking-page">
    <AmendmentsDashboardBanner className="tracking-hero" titleId="tracking-title" eyebrow="Dashboard estratégico" title="Acompanhamento de emendas" description="Organize as emendas que exigem atenção da equipe. Situações oficiais e anotações internas aparecem separadas." status={<><span className="chip">{tracking.data?`${tracking.data.total} em acompanhamento`:tracking.error?'Acompanhamento indisponível':'Carregando acompanhamento…'}</span><span className="chip">{tracking.data?.unavailableYears?.length?`Identificação parcial · ${tracking.data.unavailableYears.join(', ')}`:'Todos os exercícios autorizados'}</span></>} visual={<div className="tracking-hero-art" aria-hidden="true"><i/><i/><i/><i/></div>} />
    <div className="topbar tracking-toolbar amendments-search-panel"><label htmlFor="tracking-search">Pesquisar acompanhamento<input id="tracking-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Número, programa, situação ou responsável"/></label><div className="tracking-toolbar-actions"><div className="tracking-view-switch" role="group" aria-label="Visualização do acompanhamento"><button type="button" aria-pressed={view==='kanban'} onClick={()=>setView('kanban')}>Kanban</button><button type="button" aria-pressed={view==='list'} onClick={()=>setView('list')}>Lista</button></div><button type="button" onClick={()=>void tracking.refresh(true).catch(()=>{})} disabled={tracking.loading}>Atualizar lista</button></div></div>
    {tracking.error&&<p className="tracking-feedback" role="alert">{tracking.error}</p>}
    {tracking.loading&&!tracking.data&&<div className="tracking-skeleton" role="status" aria-label="Carregando emendas acompanhadas"><span/><span/><span/></div>}
    {!tracking.loading&&tracking.data?.total===0&&view==='list'&&<section className="card tracking-empty"><h2>Nenhuma emenda em acompanhamento</h2><p>Abra uma emenda no dashboard e use “Acompanhar emenda”. Ela aparecerá aqui com o retrato oficial e espaço para anotações.</p><Link to="/emendas">Ir ao dashboard de emendas ↗</Link></section>}
    {tracking.data&&(tracking.data.total>0||view==='kanban')&&<AmendmentsSectionContainer className="tracking-list" aria-label="Emendas acompanhadas"><div className="tracking-list-heading"><div><p className="eyebrow">Em acompanhamento</p><h2>{visible.length} {visible.length===1?'emenda':'emendas'} {search?'no filtro':view==='kanban'?'no quadro':'na lista'}</h2></div><p>Etapas de revisão da equipe · situação oficial separada em cada card</p></div>
      {visible.length===0&&!!search&&tracking.data.total>0&&<p className="tracking-feedback">Nenhuma emenda corresponde à pesquisa.</p>}
      {visible.length>0&&view==='list'&&<div className="tracking-list-cards">{visible.map(item=>renderCard(item,'list'))}</div>}
      {view==='kanban'&&<div className="tracking-kanban" aria-label="Quadro de revisão das emendas">{stages.map(stage=>{
        const items=visible.filter(item=>(item.stage||'queue')===stage.id);
        return <section className={`tracking-column tracking-column-${stage.id} ${dropStage===stage.id?'is-drop-target':''}`} key={stage.id} aria-labelledby={`tracking-column-${stage.id}`}
          onDragOver={event=>{if(draggedCode||event.dataTransfer.types.includes('application/x-mandato-amendment')){event.preventDefault();event.dataTransfer.dropEffect='move';setDropStage(stage.id);}}}
          onDrop={event=>drop(event,stage.id)}>
          <header className="tracking-column-heading"><div><h3 id={`tracking-column-${stage.id}`}>{stage.label}</h3><p>{stage.description}</p></div><span aria-label={`${items.length} ${items.length===1?'emenda':'emendas'}`}>{items.length}</span></header>
          <div className="tracking-column-cards">{items.length?items.map(item=>renderCard(item,'kanban')):tracking.data.total===0&&stage.id==='queue'?<div className="tracking-column-empty"><p>Nenhuma emenda em acompanhamento. Marque uma emenda no dashboard para iniciar a revisão.</p><Link to="/emendas">Ir ao dashboard ↗</Link></div>:<p className="tracking-column-empty">Nenhuma emenda nesta etapa.</p>}</div>
        </section>;
      })}</div>}
    </AmendmentsSectionContainer>}
    <Sheet open={!!selectedCode} onOpenChange={open=>{if(!open)setSelectedCode(null);}}><SheetContent side="right" className="amendments-neural tracking-sheet"><SheetHeader><p className="eyebrow">Anotações da equipe</p><SheetTitle>Emenda {selectedCode}</SheetTitle><SheetDescription>Planejamento interno. Consulte a emenda para conferir os fatos publicados pelas fontes.</SheetDescription></SheetHeader>
      {selected&&<div className="tracking-sheet-scroll"><Link className="tracking-sheet-link" to={`/emendas?exercicio=${selected.year}&emenda=${selected.amendment}`}>Abrir dados oficiais da emenda ↗</Link>
        <form className="tracking-plan" onSubmit={savePlan}><h3>Planejamento</h3><label>Prioridade<select value={priority} onChange={event=>setPriority(event.target.value as TrackedAmendment['priority'])}><option value="normal">Rotina</option><option value="high">Prioridade alta</option><option value="critical">Atenção imediata</option></select></label><label>Responsável informado pela equipe<input value={ownerLabel} maxLength={100} onChange={event=>setOwnerLabel(event.target.value)} placeholder="Nome do responsável"/></label><label>Próxima revisão<input type="date" value={nextReviewDate} onChange={event=>setNextReviewDate(event.target.value)}/></label><button type="submit" disabled={saving||tracking.mutating===selected.amendment}>{saving?'Salvando…':'Salvar planejamento'}</button></form>
        <section className="tracking-notes" aria-label="Histórico de anotações"><h3>Anotações · {selected.noteCount}</h3><form onSubmit={addNote}><div className="flex items-center justify-between gap-2"><label htmlFor="tracked-note-text">Nova anotação</label><span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Manual</span></div><textarea id="tracked-note-text" value={noteText} maxLength={2000} rows={4} onChange={event=>{setNoteText(event.target.value);pendingNoteId.current=null;}} placeholder="Registre o contexto e a próxima ação da equipe."/><div className="flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">Separada dos dados oficiais da emenda.</span><span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">{noteText.length} / 2000</span></div><button type="submit" disabled={saving||!noteText.trim()}>{saving?'Registrando…':'Registrar anotação'}</button></form>
          {notesError&&<p className="tracking-feedback" role="alert">{notesError}</p>}{notesBusy&&!notes.length&&<p role="status">Carregando anotações…</p>}{!notesBusy&&!notes.length&&!notesError&&<p className="tracking-note-empty">Ainda não há anotações.</p>}
          <ol>{notes.map(note=><li key={note.id}><details><summary>{note.authorName} · {timestamp(note.createdAt)}</summary><p>{note.text}</p></details></li>)}</ol>{next&&<button type="button" className="tracking-secondary" disabled={notesBusy} onClick={()=>void loadMore()}>{notesBusy?'Carregando…':'Carregar anteriores'}</button>}
        </section>{tracking.error&&<p className="tracking-feedback" role="alert">{tracking.error}</p>}</div>}
    </SheetContent></Sheet>
  </div>;
}
