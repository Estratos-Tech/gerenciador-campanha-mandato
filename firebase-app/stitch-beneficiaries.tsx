import { StitchAmendmentCard } from '../components/stitch/amendment-card';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Card, Icon, StitchPageLoading } from '../components/stitch/components';
import { formatCnpj } from '../lib/format-cnpj';
import { combineBeneficiaryYears } from '../app/beneficiary-multi-year';
import type { BeneficiaryProfile } from '../app/amendments-beneficiary-profile';
import { beneficiaryAmendmentCardRow, maskBeneficiaryCnpj, groupBeneficiaryAmendments, beneficiaryCoverage, beneficiaryMetrics, beneficiaryRows, filterBeneficiaryRows, validBeneficiaryProfile, type BeneficiaryFilters, type BeneficiarySource } from '../lib/stitch-beneficiaries';
import { beneficiaryExampleCnpj } from '../tests/fixtures/stitch-beneficiaries-source';
import './stitch-beneficiaries.css';
import { stitchCardTheme } from '../components/stitch/card-theme';
const money = (value:number|null|undefined) => value == null ? 'Não informado' : value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const clean = (value:string) => value.replace(/\D/g,'');
const emptyFilters:BeneficiaryFilters = {search:'',years:[],amendments:[],sources:[],statuses:[],roles:[],municipalities:[]};
const foldSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g,'');
function MultiChoice({label,options,value,onChange}:{label:string;options:string[];value:string[];onChange:(value:string[])=>void}) {
  const [open,setOpen]=useState(false),[query,setQuery]=useState('');
  const shown=options.filter(option=>foldSearch(option).includes(foldSearch(query)));
  return <div className="relative min-w-0 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 p-2.5 flex flex-col gap-1.5">
    <span className="block text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</span>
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
export function StitchBeneficiaries({source}:{source:BeneficiarySource}) {
  const [params,setParams]=useSearchParams();
  const initial=useRef({cnpj:clean(params.get('cnpj')||''),years:(params.get('exercicio')||'').split(',').filter(Boolean).map(Number)});
  const [cnpj,setCnpj]=useState(initial.current.cnpj),[years,setYears]=useState<number[]>([]),[context,setContext]=useState<{name:string;years:number[]}|null>(null);
  const [profiles,setProfiles]=useState<BeneficiaryProfile[]>([]),[failed,setFailed]=useState<number[]>([]),[applied,setApplied]=useState<{cnpj:string;years:number[]}|null>(null);
  const [phase,setPhase]=useState<'context'|'idle'|'loading'|'ready'|'error'|'denied'>('context'),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [draft,setDraft]=useState<BeneficiaryFilters>(emptyFilters),[filters,setFilters]=useState<BeneficiaryFilters>(emptyFilters),[filtersOpen,setFiltersOpen]=useState(true),[page,setPage]=useState(1);
  const request=useRef(0),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++;};},[]);
  useEffect(()=>{let live=true;setPhase('context');setError('');source.context().then(value=>{
    if(!live)return;
    if(!value.years.length||value.years.some(y=>!Number.isInteger(y)))throw Error('Nenhum exercício autorizado disponível.');
    setContext(value);const selected=initial.current.years.length?initial.current.years:[value.years[0]];setYears(selected.filter(y=>value.years.includes(y)));setPhase('idle');
    if(initial.current.cnpj){if(selected.some(y=>!value.years.includes(y))){setError('O exercício do link não está disponível neste gabinete.');return;}void query(initial.current.cnpj,selected,value);}
  }).catch(()=>{if(live){setPhase('error');setError('Não foi possível carregar o contexto autorizado.');}});return()=>{live=false;request.current++;};},[source,retry]);
  async function query(document:string, selected:number[], ctx=context) {
    if(!ctx||document.length!==14||!selected.length||selected.some(y=>!ctx.years.includes(y))){setError('Informe um CNPJ de 14 dígitos e selecione ao menos um exercício autorizado.');return;}
    const id=++request.current;setPhase('loading');setError('');setProfiles([]);setApplied(null);setDraft(emptyFilters);setFilters(emptyFilters);setPage(1);
    setParams({cnpj:document,exercicio:selected.join(',')},{replace:true});
    const results=await Promise.allSettled([...new Set(selected)].map(async year=>{const profile=await source.profile(document,year);if(!validBeneficiaryProfile(profile,document,year))throw Error('Resposta incompatível');return profile;}));
    if(!alive.current||id!==request.current)return;
    const denied=results.some(r=>r.status==='rejected'&&/permission-denied|unauthenticated/.test(String(r.reason?.code)));
    if(denied){setProfiles([]);setContext(null);setPhase('denied');setError('Acesso indisponível. Verifique a sessão e as permissões do gabinete.');return;}
    const found=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]),missing=[...new Set(selected)].filter((_,i)=>results[i].status==='rejected');
    setFailed(missing);setProfiles(found);setApplied({cnpj:document,years:selected});setPhase(found.length?'ready':'error');
    if(missing.length)setError(found.length?`Consulta indisponível em ${missing.join(', ')}. Os valores consideram apenas exercícios consultados com sucesso.`:'Consulta indisponível. Tente novamente.');
  }
  const profile=useMemo(()=>applied?combineBeneficiaryYears(profiles,applied.years,failed):null,[profiles,applied,failed]);
  const rows=useMemo(()=>beneficiaryRows(profiles),[profiles]);
  const filtered=useMemo(()=>filterBeneficiaryRows(rows,filters),[rows,filters]);
  const amendments=useMemo(()=>groupBeneficiaryAmendments(filtered),[filtered]);
  const filterOptions=useMemo(()=>({years:[...new Set(rows.map(row=>String(row.year)))].sort().reverse(),amendments:[...new Set(rows.map(row=>row.amendment))].sort(),sources:[...new Set(rows.map(row=>row.source).filter(Boolean))].sort(),statuses:[...new Set(rows.map(row=>row.status).filter((value):value is string=>!!value))].sort(),roles:[...new Set(rows.map(row=>row.role).filter((value):value is string=>!!value))].sort(),municipalities:[...new Set(rows.map(row=>row.municipality).filter((value):value is string=>!!value))].sort()}),[rows]);
  const filtersDirty=JSON.stringify(draft)!==JSON.stringify(filters);
  const applyFilters=()=>{setFilters({...draft,years:[...draft.years],amendments:[...draft.amendments],sources:[...draft.sources],statuses:[...draft.statuses],roles:[...draft.roles],municipalities:[...draft.municipalities]});setPage(1);};
  const pages=Math.max(1,Math.ceil(amendments.length/10)),shown=amendments.slice((page-1)*10,page*10);
  const published=rows.find(row=>row.name&&row.name!=='Nome não publicado pela fonte');
  const dirty=!!applied&&(clean(cnpj)!==applied.cnpj||[...years].sort().join()!==[...applied.years].sort().join());
  function submit(event:FormEvent){event.preventDefault();void query(clean(cnpj),years);}
  const busy=phase==='context'||phase==='loading';
  if(busy)return <StitchPageLoading label={phase==='context'?'Carregando exercícios autorizados…':'Consultando os exercícios selecionados…'}/>;
  return <div className="stitch-beneficiaries" style={stitchCardTheme}>
    <p className="stitch-badge" role="status">PRÉVIA · dados sintéticos C04-B1 · integração/backend real desabilitados</p>
    <header><h1 className="font-headline text-headline-lg">Beneficiários &amp; Entidades</h1><p>Consulte um CNPJ e acompanhe seus vínculos publicados com as emendas do gabinete.</p></header>
    <Card title="Consultar beneficiário"><form onSubmit={submit} className="sb-query">
      <label>CNPJ<input value={maskBeneficiaryCnpj(cnpj)} onChange={e=>setCnpj(clean(e.target.value).slice(0,14))} placeholder="00.000.000/0000-00" maxLength={18} inputMode="numeric" disabled={busy||!context}/></label>
      <fieldset disabled={busy||!context}><legend>Exercícios</legend><div className="sb-years">{context?.years.map(year=><label key={year}><input type="checkbox" checked={years.includes(year)} onChange={e=>setYears(current=>e.target.checked?[...current,year]:current.filter(y=>y!==year))}/>{year}</label>)}</div></fieldset>
      <Button type="submit" disabled={busy||!context}>{phase==='loading'?'Consultando…':'Consultar CNPJ'}</Button>
      <Button variant="secondary" disabled={busy||!context} onClick={()=>{setCnpj(beneficiaryExampleCnpj);void query(beneficiaryExampleCnpj,years);}}>Carregar exemplo sintético</Button>
    </form></Card>
    {error&&<div role="alert" className="sb-alert">{error}{!context&&phase==='error'&&<Button variant="secondary" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</Button>}</div>}
    {dirty&&<p role="status" className="sb-alert">Seleção alterada. O resultado ainda corresponde ao CNPJ {formatCnpj(applied!.cnpj)} em {applied!.years.join(', ')}. Clique em Consultar CNPJ para aplicar.</p>}
    {!profile&&!busy&&!error&&<Card title="Encontre um beneficiário"><p>Informe o CNPJ e os exercícios para abrir o perfil. Você também pode carregar o exemplo sintético desta prévia.</p></Card>}
    {profile&&<>
      <section className="sb-profile stitch-panel" aria-label="Barra de perfil do beneficiário"><span className="sb-avatar"><Icon name="apartment"/></span><div><p className="sb-caption">PERFIL DO BENEFICIÁRIO · {formatCnpj(profile.cnpj)}</p><h2>{profile.company?.legalName||published?.name||'Nome não publicado'}</h2><p>{profile.company?`${profile.company.municipality||'Município não informado'} · ${profile.company.state||'UF não informada'}`:published?.municipality||'Localidade não publicada'}</p><p className="sb-caption">{profile.company?`Cadastro: ${profile.company.sourceName} · ${profile.company.registrationStatus||'Situação não informada'}`:'Nome e localidade dos vínculos publicados · cadastro empresarial indisponível'}</p>{profile.company&&<p className="sb-caption">Consulta cadastral: {profile.company.checkedAt}{profile.company.stale?' · retrato anterior':''}</p>}</div><span className="stitch-badge">{profile.scopePartial?'Cobertura parcial':'Retrato disponível'}</span></section>
      <p>{profile.companyMessage}</p>
      <details className="sb-financial-summary"><summary>Resumo financeiro do CNPJ · exercícios {profile.selectedYears.join(', ')}</summary><p className="sb-caption">Indicadores do perfil completo. Os filtros abaixo afetam somente as emendas e seus vínculos. Repasse publicado não confirma crédito em conta.</p><div className="sb-metrics">{beneficiaryMetrics.map(([key,label])=>{const metric=profile.summary?.[key];return <Card key={key} title={label}><strong className="sb-value">{money(metric?.amount)}</strong><p className="sb-caption">{beneficiaryCoverage[metric?.coverage||'unavailable']}</p><details><summary>Entenda o indicador</summary><p>{metric?.note||'Sem valor atribuível publicado para este CNPJ.'}</p></details></Card>;})}</div></details>
      <Card title="Emendas vinculadas"><section className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/75 dark:bg-dark-surface/75 p-gutter-md shadow-soft-premium flex flex-col gap-3" aria-label="Filtros dos vínculos carregados">
        <div className="flex flex-wrap items-center gap-3"><label className="relative flex-1 min-w-[240px]"><span className="sr-only">Buscar vínculos</span><span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-light-outline dark:text-dark-outline" style={{fontSize:18,lineHeight:1}}>search</span><input type="search" value={draft.search} onChange={event=>setDraft(current=>({...current,search:event.target.value}))} placeholder="Emenda, beneficiário, proposta ou município…" className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant pl-9 pr-3 py-2 text-body-sm"/></label>
          <button type="button" onClick={()=>setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen} className="inline-flex items-center gap-1.5 rounded bg-light-primary-container dark:bg-dark-primary-container px-3 py-2 text-label-sm"><span className="material-symbols-outlined" aria-hidden="true">tune</span>Filtros avançados<span className="material-symbols-outlined" aria-hidden="true">{filtersOpen?'expand_less':'expand_more'}</span></button>
          <button type="button" onClick={()=>setDraft({...emptyFilters})} className="inline-flex items-center gap-1 px-2.5 py-2 text-label-sm text-light-outline dark:text-dark-outline"><span className="material-symbols-outlined" aria-hidden="true">close</span>Limpar</button>
        </div>
        {filtersOpen&&<div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 flex flex-col gap-3"><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <MultiChoice label="Anos / exercícios" options={filterOptions.years} value={draft.years} onChange={value=>setDraft(current=>({...current,years:value}))}/><MultiChoice label="Emendas" options={filterOptions.amendments} value={draft.amendments} onChange={value=>setDraft(current=>({...current,amendments:value}))}/><MultiChoice label="Fontes publicadas" options={filterOptions.sources} value={draft.sources} onChange={value=>setDraft(current=>({...current,sources:value}))}/><MultiChoice label="Situações publicadas" options={filterOptions.statuses} value={draft.statuses} onChange={value=>setDraft(current=>({...current,statuses:value}))}/><MultiChoice label="Tipos de vínculo" options={filterOptions.roles} value={draft.roles} onChange={value=>setDraft(current=>({...current,roles:value}))}/><MultiChoice label="Municípios" options={filterOptions.municipalities} value={draft.municipalities} onChange={value=>setDraft(current=>({...current,municipalities:value}))}/>
        </div><div className="flex flex-wrap items-center justify-between gap-2 text-body-sm"><span role="status">{filtersDirty?'Alterações não aplicadas. A lista continua no recorte aplicado.':'Os filtros aplicados definem os vínculos exibidos.'}</span><button type="button" disabled={!filtersDirty} onClick={applyFilters} className="rounded bg-light-primary dark:bg-dark-primary px-3 py-1.5 text-label-sm text-light-on-primary dark:text-dark-on-primary disabled:opacity-50">Aplicar filtros</button></div></div>}
      </section>
      <p className="sb-caption">Os cards exibem o recorte publicado para este CNPJ. Totais globais da emenda não fornecidos pelo perfil permanecem indisponíveis.</p>
      <p className="sb-caption">{amendments.length} emendas · {filtered.length} de {rows.length} vínculos carregados · CNPJ e exercícios consultados.</p>
      {profile.scopeStatus==='not_collected'?<p role="status">Não há retrato coletado. A ausência de vínculos não está confirmada.</p>:!filtered.length?<p role="status">{rows.length?'Nenhum vínculo corresponde aos filtros.':'Nenhum vínculo deste CNPJ foi localizado no retrato consultado. Isso não confirma ausência em outras fontes.'}</p>:<div className="stitch-legacy-cards sb-amendments">{shown.map(group=><StitchAmendmentCard key={`${group.year}:${group.amendment}`} row={beneficiaryAmendmentCardRow(group,profile.cnpj)} trackingLinkAvailable={false}/>)}</div>}

      <nav className="sb-pagination" aria-label="Páginas das emendas vinculadas"><Button variant="secondary" disabled={page<=1} onClick={()=>setPage(v=>v-1)}>Anterior</Button><span>Página {page} de {pages}</span><Button variant="secondary" disabled={page>=pages} onClick={()=>setPage(v=>v+1)}>Próxima</Button></nav>
      <details><summary>Fontes e cobertura dos exercícios</summary>{profile.yearSnapshots.map(s=><p key={s.year}>{s.year}: {s.status==='not_collected'?'Retrato não coletado':s.generatedAt||'Data indisponível'} · {s.partial?'Cobertura parcial':'Cobertura do retrato disponível'}</p>)}</details>
      </Card>
    </>}
  </div>;
}
