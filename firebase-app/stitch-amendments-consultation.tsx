import { stitchCardTheme } from '../components/stitch/card-theme';
import { StitchPageLoading } from '../components/stitch/components';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StitchAmendmentCard } from '../components/stitch/amendment-card';
import { StitchExecutionDocuments } from '../components/stitch/execution-documents';
import { samples, reportProvenance, money, filterOptions, defaults, toUnified, type Filters } from './stitch-consultation-data';
import { reportSources } from '../app/amendment-report-projection';
import { amendmentLimits, amendmentLimitId } from '../app/amendments-query-limits';
import { buildAmendmentsPdfHtml, type AmendmentPdfInput } from '../app/amendments-pdf-report';
import '../app/amendments-dashboard.css';

const foldSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g,'');

function MultiChoice({label,options,value,onChange}:{label:string;options:string[];value:string[];onChange:(value:string[])=>void}) {
  const [open,setOpen]=useState(false),[query,setQuery]=useState('');
  const shown=options.filter(option=>foldSearch(option).includes(foldSearch(query)));
  return <div className="relative min-w-0 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 p-2.5 flex flex-col gap-1.5">
    <label className="block text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</label>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="w-full min-h-9 flex flex-wrap items-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2 py-1.5 text-left text-body-sm">
      {value.length ? value.map(item=><span className="rounded bg-light-primary-container dark:bg-dark-primary-container px-1.5 py-0.5 text-label-sm" key={item}>{item}<span className="sr-only"> selecionado</span></span>) : <span className="text-light-outline dark:text-dark-outline">Selecione…</span>}<span className="material-symbols-outlined ml-auto text-light-outline dark:text-dark-outline" aria-hidden="true" style={{fontSize:18}}>expand_more</span>
    </button>
    {open&&<div className="absolute z-20 top-full mt-1 w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface shadow-soft-premium p-2">
      <input autoFocus type="search" aria-label={`Buscar ${label}`} value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar opções…" className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant px-2 py-1.5 text-body-sm" />
      <div className="max-h-40 overflow-auto mt-1" role="group" aria-label={label}>{shown.map(option=><label className="flex items-center gap-2 px-1 py-1.5 text-body-sm" key={option}><input type="checkbox" checked={value.includes(option)} onChange={()=>onChange(value.includes(option)?value.filter(item=>item!==option):[...value,option])}/>{option}</label>)}</div>
      <button type="button" className="text-label-sm underline mt-1" onClick={()=>onChange([])}>Limpar seleção</button>
    </div>}
  </div>;
}

export function StitchAmendmentsConsultation() {
  const [draft,setDraft]=useState<Filters>(defaults),[applied,setApplied]=useState<Filters>(defaults),[filtersOpen,setFiltersOpen]=useState(true),[expanded,setExpanded]=useState<string[]>([samples[0].code]),[page,setPage]=useState(1);
  const [phase,setPhase]=useState<'loading'|'ready'|'error'>('loading'),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;setPhase('loading');
    const scenario=new URLSearchParams(window.location.search).get('consultationScenario');
    if(scenario==='loading')return ()=>{active=false;};
    queueMicrotask(()=>{if(active)setPhase(scenario==='error'?'error':'ready');});
    return ()=>{active=false;};
  },[revision]);
  const rows=useMemo(()=>samples.filter(row=>{
    const q=foldSearch(applied.search);
    return applied.years.includes(String(row.year))&&applied.types.includes(row.type)&&(!applied.organs.length||applied.organs.includes(row.organ))&&(!applied.programs.length||applied.programs.includes(row.program))&&(!applied.states.length&&!applied.municipalities.length||row.locations.some(location=>applied.states.includes(location.uf)||applied.municipalities.includes(`${location.municipality} · ${location.uf}`)))&&(!applied.badges.length||applied.badges.some(badge=>row.badges.includes(badge==='Cobertura confirmada'?'coverage:confirmed':badge==='Cobertura parcial'?'coverage:partial':'tracking:tracked')))&&(!q||foldSearch([row.code,row.title,row.beneficiary,row.program,row.organ,row.source,...toUnified(row).rows.map(record=>record.beneficiaryDocument||'')].join(' ')).includes(q));
  }),[applied]);
  const pageSize=15,pageCount=Math.max(1,Math.ceil(rows.length/pageSize)),pageRows=rows.slice((page-1)*pageSize,page*pageSize);
  const dirty=JSON.stringify(draft)!==JSON.stringify(applied);
  const appliedFilterChips: {key:'years'|'types'|'organs'|'programs'|'states'|'municipalities'|'badges';value:string;label:string}[] = [
    ...applied.years.map(value=>({key:'years' as const,value,label:`Exercício ${value}`})),
    ...applied.types.map(value=>({key:'types' as const,value,label:value})),
    ...applied.organs.map(value=>({key:'organs' as const,value,label:value})),
    ...applied.programs.map(value=>({key:'programs' as const,value,label:value})),
    ...applied.states.map(value=>({key:'states' as const,value,label:value})),
    ...applied.municipalities.map(value=>({key:'municipalities' as const,value,label:value})),
    ...applied.badges.map(value=>({key:'badges' as const,value,label:value})),
  ];
  function removeAppliedFilter(key:typeof appliedFilterChips[number]['key'],value:string){
    if((key==='years'||key==='types')&&applied[key].length===1)return;
    const next={...applied,[key]:applied[key].filter(item=>item!==value)};
    setApplied(next);setDraft(next);setPage(1);
  }
  function apply(){setApplied({...draft,years:[...draft.years],types:[...draft.types],organs:[...draft.organs],programs:[...draft.programs],states:[...draft.states],municipalities:[...draft.municipalities],badges:[...draft.badges]});setPage(1);}
  function clear(){setDraft({...defaults,years:[...draft.years]});}
  const [pdfInput,setPdfInput]=useState<AmendmentPdfInput|null>(null),[pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState('');
  const pdfOwner=useRef(0);
  const pdfDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=pdfDialog.current;if(pdfInput&&dialog&&!dialog.open)dialog.showModal();if(!pdfInput&&dialog?.open)dialog.close();},[pdfInput]);
  useEffect(()=>()=>{pdfOwner.current++;},[]);
  function exportPdf(){
    if(phase!=='ready'){setNotice('Aguarde um retrato disponível para exportar.');return;}
    setPdfError('');
    setPdfInput({name:'Fixture de relatório arquivado · Dr. Fernando Máximo',year:2026,years:applied.years.map(Number),type:applied.types.join(', '),query:applied.search,filterLabels:[`Órgãos: ${applied.organs.join(', ')||'todos'}`,`Programas: ${applied.programs.join(', ')||'todos'}`,`Badges: ${applied.badges.join(', ')||'todas'}`],territoryFilter:{states:applied.states,municipalities:applied.municipalities.map(value=>{const [municipality,uf]=value.split(' · ');return {municipality,uf};})},rows:rows.map(toUnified),sources:[],generatedAt:null,partial:true,stale:false,missingYears:applied.years.includes('2025')?[2025]:[],options:{theme:document.documentElement.classList.contains('dark')?'dark':'light',indicators:true,charts:false,amendments:true,proposals:true,limits:true}});
  }
  async function downloadPdf(){
    if(!pdfInput||pdfBusy)return;
    const owner=pdfOwner.current;
    setPdfBusy(true);setPdfError('');
    try { const {downloadAmendmentsPdf}=await import('../app/amendments-pdf-document');await downloadAmendmentsPdf(pdfInput,{canDownload:()=>pdfOwner.current===owner}); }
    catch { if(pdfOwner.current===owner)setPdfError('Não foi possível gerar o PDF. Tente novamente; o recorte continua disponível.'); }
    finally {if(pdfOwner.current===owner)setPdfBusy(false);}
  }
  const previewHtml=useMemo(()=>pdfInput?buildAmendmentsPdfHtml(pdfInput):'',[pdfInput]);
  const [cnpj,setCnpj]=useState<string|null>(null);
  const cnpjDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const open=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.year===2026&&/^\d{14}$/.test(detail.cnpj))setCnpj(detail.cnpj);};
    window.addEventListener('amendments-open-cnpj',open);return ()=>window.removeEventListener('amendments-open-cnpj',open);
  },[]);
  useEffect(()=>{const dialog=cnpjDialog.current;if(cnpj&&dialog&&!dialog.open)dialog.showModal();if(!cnpj&&dialog?.open)dialog.close();},[cnpj]);
  const cnpjRecords=useMemo(()=>cnpj?samples.flatMap(item=>toUnified(item).rows.filter(record=>record.id.startsWith('html-')&&record.beneficiaryDocument===cnpj)):[],[cnpj]);
  const [limitsOpen,setLimitsOpen]=useState(false);
  const limitsRef=useRef<HTMLDetailsElement>(null);
  function openCoverage(event: React.MouseEvent<HTMLDivElement>){
    const link=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#amendments-limit"],a[href^="#amendments-query-limits"]');
    if(!link)return;
    event.preventDefault();event.stopPropagation();setLimitsOpen(true);
    requestAnimationFrame(()=>{limitsRef.current?.scrollIntoView({block:'center',behavior:'smooth'});limitsRef.current?.querySelector<HTMLElement>('summary')?.focus();});
  }
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    // Open after the contextual toolbar click has finished bubbling.
    let pdfTimer: ReturnType<typeof setTimeout>;
    const pdf=()=>{pdfTimer=setTimeout(()=>exportPdf(),0);};
    const refresh=()=>{setPdfInput(null);setRevision(value=>value+1);setNotice('Fixture do relatório arquivado relida. Nenhuma fonte externa foi consultada.');};
    window.addEventListener('mandato-consultation-pdf',pdf); window.addEventListener('mandato-consultation-refresh',refresh);
    return ()=>{clearTimeout(pdfTimer);window.removeEventListener('mandato-consultation-pdf',pdf);window.removeEventListener('mandato-consultation-refresh',refresh);};
  },[applied,rows,phase]);
  const update=<K extends keyof Filters>(key:K,value:Filters[K])=>setDraft(current=>({...current,[key]:value}));
  if(phase==='loading')return <StitchPageLoading label="Carregando o retrato de demonstração…"/>;
  if(phase!=='ready')return <section aria-busy="false" className="rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-lg atomic-border"><h1 className="font-headline text-headline-lg">Consulta &amp; Filtros de Emendas</h1><p role="alert">Não foi possível carregar o retrato. A falha não confirma ausência de emendas nem execução zero.</p><button type="button" className="stitch-button" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button></section>;
  return <div className="stitch-consultation-page min-w-0 flex flex-col gap-gutter-md" onClickCapture={openCoverage}>
    <header className="flex flex-wrap items-end justify-between gap-gutter-md">
      <div className="flex flex-col gap-1"><h1 className="font-headline text-headline-lg">Consulta &amp; Filtros de Emendas</h1><p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Rastreamento analítico de propostas, empenhos e ordens bancárias nas fontes oficiais.</p></div>
      <div className="flex items-center gap-gutter-md bg-light-surface dark:bg-dark-surface rounded-md px-gutter-md py-2.5 shadow-soft-btn atomic-border"><div><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Total filtrado</span><strong className="font-headline text-title-md tabular-nums">{rows.length} de {samples.length} emendas</strong></div><div className="w-px h-8 bg-light-outline-variant dark:bg-dark-outline-variant"/><div title="Soma da dotação das emendas no recorte aplicado do relatório arquivado"><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Volume selecionado</span><strong className="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">{money(rows.reduce((sum,row)=>sum+row.amount,0))}</strong></div></div>
    </header>
    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Relatório arquivado: {reportProvenance.snapshotDate.split('-').reverse().join('/')} · Dados fornecidos pelo usuário; resumo e classificações calculados pela aplicação.</p>
    {notice&&<p role="status" className="text-body-sm">{notice}</p>}
    {applied.years.includes('2025')&&<p role="status" className="rounded bg-light-tertiary-container dark:bg-dark-tertiary-container p-3 text-body-sm">Exercício 2025 sem retrato nesta demonstração. Quantidades e valores refletem apenas registros conhecidos de 2026; o ano ausente não equivale a zero.</p>}
    <section className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/75 dark:bg-dark-surface/75 p-gutter-md shadow-soft-premium flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-[240px]"><span className="sr-only">Buscar emendas</span><span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-light-outline dark:text-dark-outline" style={{fontSize:18,lineHeight:1}}>search</span><input type="search" value={draft.search} onChange={event=>update('search',event.target.value)} placeholder="Emenda, programa, proponente ou destinação…" className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant pl-9 pr-3 py-2 text-body-sm"/></label>
        <button type="button" onClick={()=>setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen} className="inline-flex items-center gap-1.5 rounded bg-light-primary-container dark:bg-dark-primary-container px-3 py-2 text-label-sm"><span className="material-symbols-outlined" aria-hidden="true">tune</span>Filtros avançados<span className="material-symbols-outlined" aria-hidden="true">{filtersOpen?"expand_less":"expand_more"}</span></button>
        
        <button type="button" onClick={()=>clear()} className="inline-flex items-center gap-1 px-2.5 py-2 text-label-sm text-light-outline dark:text-dark-outline"><span className="material-symbols-outlined" aria-hidden="true">close</span>Limpar</button>
      </div>
      {filtersOpen&&<div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <MultiChoice label="Anos / exercícios" options={filterOptions.years} value={draft.years} onChange={value=>update('years',value)}/>
          <MultiChoice label="Tipos de emendas" options={filterOptions.types} value={draft.types} onChange={value=>update('types',value)}/>
          <MultiChoice label="Ministérios / órgãos" options={filterOptions.organs} value={draft.organs} onChange={value=>update('organs',value)}/>
          <MultiChoice label="Programas" options={filterOptions.programs} value={draft.programs} onChange={value=>update('programs',value)}/>
          <MultiChoice label="Estados inteiros" options={filterOptions.states} value={draft.states} onChange={value=>update('states',value)}/>
          <MultiChoice label="Municípios / UF" options={filterOptions.municipalities} value={draft.municipalities} onChange={value=>update('municipalities',value)}/>
          <MultiChoice label="Badges e situações" options={filterOptions.badges} value={draft.badges} onChange={value=>update('badges',value)}/>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm"><span role="status">{dirty?'Alterações não aplicadas. A lista e o PDF continuam no recorte aplicado.':'Os filtros aplicados definem a lista e o PDF.'}</span><button type="button" disabled={!dirty||!draft.years.length||!draft.types.length} onClick={apply} className="rounded prime-gradient px-3 py-1.5 text-label-sm text-light-on-primary dark:text-dark-on-primary disabled:opacity-50">Aplicar filtros</button></div>
      </div>}
    </section>
    <section className="flex flex-col gap-2 px-1"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><h2 className="font-headline text-title-md">{rows.length} {rows.length===1?'emenda':'emendas'} na consulta</h2><span className="rounded-full bg-light-primary-container dark:bg-dark-primary-container px-2.5 py-0.5 text-label-sm">Fixture de relatório arquivado</span></div><div className="flex gap-2"><button type="button" onClick={()=>setExpanded(rows.map(row=>row.code))} className="rounded border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1 text-label-sm">Expandir todas</button><button type="button" onClick={()=>setExpanded([])} className="rounded border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1 text-label-sm">Recolher todas</button></div></div><div className="flex flex-wrap gap-1.5" aria-label="Filtros aplicados">{appliedFilterChips.map(chip=><span key={`${chip.key}:${chip.value}`} className="inline-flex items-center gap-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/50 dark:bg-dark-surface-variant/60 px-2.5 py-1 text-label-sm"><span>{chip.label}</span><button type="button" disabled={(chip.key==='years'||chip.key==='types')&&applied[chip.key].length===1} onClick={()=>removeAppliedFilter(chip.key,chip.value)} aria-label={`Remover filtro ${chip.label}`} title={`Remover ${chip.label}`} className="inline-flex rounded-full text-light-outline dark:text-dark-outline hover:text-light-primary dark:hover:text-dark-primary disabled:opacity-40"><span className="material-symbols-outlined" aria-hidden="true" style={{fontSize:15}}>close</span></button></span>)}</div></section>
    <section aria-label="Listagem de emendas na consulta" style={stitchCardTheme} className="stitch-legacy-cards flex flex-col gap-3">{pageRows.map(row=><div key={row.code} className="flex flex-col gap-2"><StitchAmendmentCard key={`${row.code}:${expanded.includes(row.code)}`} row={toUnified(row)} initiallyExpanded={expanded.includes(row.code)} tracked={row.badges.includes('tracking:tracked')} trackingLinkAvailable={false} onCardOpenChange={open=>setExpanded(current=>open?[...new Set([...current,row.code])]:current.filter(code=>code!==row.code))}/><StitchExecutionDocuments amendment={row.code} year={row.year} rows={toUnified(row).rows}/></div>) }{!rows.length&&<p role="status">{applied.years.includes('2025')?'Nenhum registro conhecido neste recorte. O retrato de 2025 permanece indisponível.':'Nenhuma emenda encontrada com o recorte aplicado.'}</p>}</section>
    <nav className="flex flex-wrap items-center justify-between gap-3 pt-2" aria-label="Paginação"><span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">Exibindo {rows.length?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,rows.length)} de {rows.length} emendas no retrato</span><div className="flex items-center gap-1.5"><button type="button" disabled={page===1} onClick={()=>setPage(Math.max(1,page-1))} className="rounded border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1 text-label-sm disabled:opacity-50">Anterior</button>{Array.from({length:pageCount},(_,index)=>index+1).map(number=><button key={number} type="button" aria-current={page===number?"page":undefined} onClick={()=>setPage(number)} className={`rounded px-2.5 py-1 text-label-sm tabular-nums ${page===number?"prime-gradient text-light-on-primary":"border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface"}`}>{number}</button>)}<button type="button" disabled={page===pageCount} onClick={()=>setPage(Math.min(pageCount,page+1))} className="rounded border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1 text-label-sm disabled:opacity-50">Próxima</button></div></nav>    <details ref={limitsRef} id="amendments-query-limits" open={limitsOpen} onToggle={event=>setLimitsOpen(event.currentTarget.open)} className="bg-light-surface dark:bg-dark-surface rounded-lg atomic-border px-gutter-md py-3"><summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-3"><span className="flex flex-wrap items-center gap-2"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Cobertura e interpretação</span><strong className="font-headline text-body-md">Limites da consulta</strong><span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Cobertura parcial e regras de leitura dos valores oficiais</span></span><span className="material-symbols-outlined text-light-outline" aria-hidden="true">expand_more</span></summary><p className="mt-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-body-sm">Valores coletivos (RP8) são institucionais, sem atribuição pessoal. Ausência de dado não equivale a zero. O volume selecionado soma a dotação das emendas do recorte. A prévia usa uma fixture extraída de relatório arquivado; saúde e sincronização das fontes não foram consultadas.</p>{rows.map(item=><section key={item.code} id={amendmentLimitId(item.code)} className="border-t border-light-outline-variant dark:border-dark-outline-variant mt-3 pt-3 text-body-sm"><strong>Emenda {item.code}</strong><ul className="list-disc pl-5">{amendmentLimits(toUnified(item)).map(message=><li key={message}>{message}</li>)}</ul></section>)}</details>
    <footer className="stitch-source-health rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/75 dark:bg-dark-surface/75 px-gutter-md py-3 flex flex-wrap items-center gap-x-5 gap-y-2 shadow-soft-btn"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Saúde das fontes oficiais</span><div className="flex flex-wrap gap-x-5 gap-y-2">{['Portal da Transparência','SIOP (Orçamento)','Transferegov','FNS (Saúde)'].map(source=><span key={source} className="inline-flex items-center gap-2 text-body-sm"><span className="w-2 h-2 rounded-full bg-light-outline dark:bg-dark-outline"/><span>{source}</span><span className="text-label-sm text-light-outline dark:text-dark-outline">Indisponível</span></span>)}</div><span className="ml-auto text-label-sm text-light-outline dark:text-dark-outline">A conexão será habilitada na etapa de backend.</span></footer>
    <dialog ref={pdfDialog} aria-labelledby="consultation-pdf-title" className="stitch-reference-modal stitch-consultation-pdf" onCancel={event=>{event.preventDefault();if(!pdfBusy)setPdfInput(null);}}><header><h2 id="consultation-pdf-title" className="font-headline text-title-md">Prévia do relatório</h2><p className="text-body-sm mt-2">O relatório contém todas as emendas do recorte aplicado, além da página atual. Dados do relatório arquivado de 13/11/2026; sem nova consulta às fontes.</p></header><iframe tabIndex={-1} title="Prévia do relatório de emendas" srcDoc={previewHtml} sandbox=""/>{pdfError&&<p role="alert">{pdfError}</p>}<div className="flex justify-end gap-3"><button type="button" disabled={pdfBusy} onClick={()=>setPdfInput(null)} className="stitch-button">Fechar</button><button type="button" disabled={pdfBusy} onClick={()=>void downloadPdf()} className="stitch-button prime-gradient text-light-on-primary dark:text-dark-on-primary">{pdfBusy?'Gerando PDF…':'Baixar PDF'}</button></div></dialog>
<button type="button" disabled aria-label="AI Mandato Coach indisponível" title="Indisponível nesta prévia: integração C09 não habilitada" className="fixed bottom-16 right-6 z-40 inline-flex items-center gap-2 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant px-4 py-2.5 text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant shadow-soft-premium opacity-80 cursor-not-allowed"><span className="material-symbols-outlined" aria-hidden="true">auto_awesome</span><span>AI Mandato Coach</span><span className="rounded-full bg-light-tertiary-container px-1.5 text-label-sm text-light-on-tertiary-container">Indisponível</span></button>
        <dialog ref={cnpjDialog} className="stitch-reference-modal" aria-labelledby="consultation-cnpj-title" onCancel={event=>{event.preventDefault();setCnpj(null);}}><h2 id="consultation-cnpj-title" className="font-headline text-title-md">Vínculos do CNPJ no relatório</h2><p className="font-mono text-mono-sm mt-2">{cnpj?.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/,'$1.$2.$3/$4-$5')}</p><p className="text-body-sm mt-2">Relatório arquivado de 13/11/2026. Cadastro empresarial e situação atual não consultados.</p><div className="flex flex-col gap-3 my-4">{cnpjRecords.map(record=><article key={record.id} className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-3 text-body-sm"><strong>{record.beneficiary}</strong><p>Emenda {record.amendment}{record.proposalNumber?` · Proposta ${record.proposalNumber}`:''}</p><p>{record.status}</p><small>{reportSources[record.source]||record.source}{record.date?` · Data publicada: ${record.date.split('-').reverse().join('/')}`:''}</small></article>)}{!cnpjRecords.length&&<p>Documento sem vínculos individualizados na fixture.</p>}</div><button type="button" className="stitch-button" onClick={()=>setCnpj(null)}>Fechar</button></dialog>

  </div>;
}
