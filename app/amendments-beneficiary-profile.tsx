"use client";
import {useCallback,useEffect,useRef,useState,type CSSProperties,type FormEvent} from "react";
import {Link} from "react-router-dom";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {auth} from "@/lib/firebase";
import {formatCnpj} from "@/lib/format-cnpj";
import {requestAmendments} from "./amendments-client";
import {cachedAmendmentsRead,peekAmendmentsCache} from "./amendments-dashboard-cache";
import {reportMoney,reportSources} from "./amendment-report-projection";
import {formatPublishedDate} from "./amendment-prototype-model";
import {combineBeneficiaryYears,type MultiYearBeneficiaryProfile} from "./beneficiary-multi-year";
import {AmendmentsDashboardBanner} from "./amendments-dashboard-layout";
import "./amendments-dashboard.css";
import "./amendments-neural.css";
import "./amendments-beneficiary-profile.css";

type Company={cnpj:string;legalName:string;tradeName:string|null;openedAt:string|null;size:string|null;legalNature:string|null;branchType:string|null;mei:string|null;simples:string|null;registrationStatus:string|null;registrationStatusAt:string|null;responsibleEntity:string|null;address:string|null;district:string|null;postalCode:string|null;municipality:string|null;state:string|null;primaryActivity:string|null;secondaryActivities:string[];capitalSocial:string|null;shareholders?:{name:string;qualification:string|null}[];sourceName:string;sourceUrl:string;checkedAt:string;stale:boolean};
type BeneficiaryMetric={amount:number|null;coverage:"confirmed"|"partial"|"unavailable";note:string};
type BeneficiarySummary={indicated:BeneficiaryMetric;proposals:BeneficiaryMetric;committed:BeneficiaryMetric;transfers:BeneficiaryMetric;paid:BeneficiaryMetric;received:BeneficiaryMetric};
type BeneficiaryContext={name:string;years:number[]};
export type BeneficiaryProfile={cnpj:string;year:number;company:Company|null;companyStatus:string;companyMessage:string;scopeStatus:string;scopePartial:boolean;scopeGeneratedAt:string|null;summary?:BeneficiarySummary;amendments:{amendment:string;year:number;records:{id:string;source:string;role:string|null;name:string;proposalNumber:string|null;status:string|null;object:string|null;municipality:string|null;date:string|null;amount:number|null;amountLabel:string|null}[]}[]};
const digits=(value:string)=>value.replace(/\D/g,"");
function readBeneficiaryDeepLink(){
  if(typeof window==="undefined")return null;
  const params=new URLSearchParams(window.location.search);
  const cnpj=digits(params.get("cnpj")||"");
  const yearText=params.get("exercicio")||"";
  if(cnpj.length!==14||!/^\d{4}$/.test(yearText))return null;
  return {cnpj,year:Number(yearText)};
}
const profileScope=(tenantId:string,year:number,cnpj:string)=>[auth.currentUser?.uid||"anonymous",tenantId,year,cnpj,"financial-summary-v3"] as const;
type BeneficiaryRecord=BeneficiaryProfile["amendments"][number]["records"][number];
function groupedRecords(records:BeneficiaryRecord[]){
  const groups=new Map<string,{record:BeneficiaryRecord;count:number}>();
  for(const record of records){
    const key=JSON.stringify([record.source,record.role,record.proposalNumber,record.status,record.object,record.municipality,record.date,record.amount,record.amountLabel]);
    const group=groups.get(key);
    if(group)group.count++;
    else groups.set(key,{record,count:1});
  }
  return [...groups.values()];
}
function recordTitle(record:BeneficiaryRecord){
  if(record.proposalNumber)return `Proposta ${record.proposalNumber}`;
  if(record.source==="siop")return "Indicação orçamentária";
  if(record.object==="indication"||record.role==="indication")return "Indicação de beneficiário";
  if(record.object==="execution"||record.role==="execution")return "Documento de execução";
  return record.object||record.role||"Vínculo publicado";
}
const beneficiaryMoney=(value:number|null)=>value===null?"Não informado":reportMoney(value);
const coverageLabel=(coverage:BeneficiaryMetric["coverage"])=>coverage==="confirmed"?"Confirmado para o CNPJ":coverage==="partial"?"Cobertura parcial":"Informação indisponível";
function BeneficiaryNeuralMap(){return <svg className="neural-map" viewBox="0 0 650 300" aria-hidden="true"><defs><linearGradient id="neural-line" x1="0" x2="1"><stop stopColor="#729afa" stopOpacity=".05"/><stop offset=".55" stopColor="#a6c5ff" stopOpacity=".55"/><stop offset="1" stopColor="#a78bfa" stopOpacity=".12"/></linearGradient></defs><path d="M77 247C190 226 190 90 303 92S427 226 585 151"/><path d="M75 104C189 118 229 202 345 177S455 54 599 83"/>{[[148,60,212,220],[148,60,355,46],[212,220,430,240],[355,46,510,132],[345,177,510,132],[510,132,585,151]].map(([x1,y1,x2,y2],index)=><line key={index} {...{x1,y1,x2,y2}}/>)}{[[77,247,5],[75,104,4],[148,60,6],[212,220,5],[345,177,8],[303,92,5],[355,46,4],[430,240,5],[510,132,7],[585,151,4],[599,83,5]].map(([cx,cy,r],index)=><circle key={index} {...{cx,cy,r}} className={index===4?"core":index%2?"node-a":"node-b"}/>)}</svg>}
export function readBeneficiaryProfile(tenantId:string,year:number,cnpj:string){
  return cachedAmendmentsRead("beneficiary-profile",profileScope(tenantId,year,cnpj),
    async()=>(await requestAmendments<BeneficiaryProfile>(tenantId,"beneficiaryProfile",{year,cnpj})).data,
    {ttl:5*60*1000});
}
function cachedProfile(tenantId:string,year:number,cnpj:string){
  return peekAmendmentsCache<BeneficiaryProfile>("beneficiary-profile",profileScope(tenantId,year,cnpj));
}

export function CnpjProfileLink({cnpj,year}:{cnpj:string;year:number}){
  const value=digits(cnpj);
  if(value.length!==14)return <>{cnpj}</>;
  const openProfile=()=>window.dispatchEvent(new CustomEvent("amendments-open-cnpj",{detail:{cnpj:value,year}}));
  return <span className="amendments-cnpj-link" role="button" tabIndex={0} title={`Abrir perfil do CNPJ ${formatCnpj(value)}`} onClick={event=>{
    event.stopPropagation();
    const selection=window.getSelection();
    if(selection&&!selection.isCollapsed&&selection.containsNode(event.currentTarget,true))return;
    openProfile();
  }} onKeyDown={event=>{
    if(event.key!=="Enter"&&event.key!==" ")return;
    event.preventDefault();event.stopPropagation();openProfile();
  }}>{formatCnpj(value)}</span>;
}

export function CompanyNameFallback({name,cnpj,tenantId,year}:{name:string;cnpj:string|null|undefined;tenantId:string;year:number}){
  const [resolved,setResolved]=useState<{name:string;source:string}|null>(null);
  const missing=/^Nome não publicado pela fonte$/i.test(name);
  useEffect(()=>{
    setResolved(null);
    if(!missing||!cnpj||digits(cnpj).length!==14)return;
    let live=true;
    void readBeneficiaryProfile(tenantId,year,digits(cnpj)).then(result=>{
      if(!live)return;
      const published=result.amendments.flatMap(item=>item.records).find(record=>record.name&&!/^Nome não publicado/i.test(record.name));
      setResolved(result.company?.legalName?{name:result.company.legalName,source:result.company.sourceName||"CNPJ.biz"}:
        published?{name:published.name,source:reportSources[published.source]||published.source}:null);
    }).catch(()=>{});
    return()=>{live=false;};
  },[missing,cnpj,tenantId,year]);
  if(!missing||!resolved)return <>{name}</>;
  return <><span>{resolved.name}</span><small className="amendments-company-provenance">Nome segundo {resolved.source}, pelo mesmo CNPJ · não publicado neste registro</small></>;
}

function Profile({profile,onNavigate}:{profile:BeneficiaryProfile|MultiYearBeneficiaryProfile;onNavigate?:()=>void}){
  const multi='selectedYears' in profile && profile.selectedYears.length>1;
  const company=profile.company;
  const published=profile.amendments.flatMap(item=>item.records).find(record=>record.name&&!/^Nome não publicado/i.test(record.name));
  const facts:[string,string|null][]=[
    ["Razão social",company?.legalName||null],["Nome fantasia",company?.tradeName||null],
    ["Situação cadastral",company?.registrationStatus||null],["Data da situação",company?.registrationStatusAt?formatPublishedDate(company.registrationStatusAt):null],
    ["Abertura",company?.openedAt?formatPublishedDate(company.openedAt):null],["Natureza jurídica",company?.legalNature||null],
    ["Porte",company?.size||null],["Tipo",company?.branchType||null],["MEI",company?.mei||null],["Simples Nacional",company?.simples||null],
    ["Atividade principal",company?.primaryActivity||null],["Capital social",company?.capitalSocial&&Number.isFinite(Number(company.capitalSocial))?reportMoney(Number(company.capitalSocial)):company?.capitalSocial||null],["Ente responsável",company?.responsibleEntity||null],
    ["Endereço",company?.address||null],["Bairro",company?.district||null],
    ["CEP",company?.postalCode?.replace(/^(\d{5})(\d{3})$/, "$1-$2")||null],["Município",company?.municipality||null],["Estado",company?.state||null],
  ];
  const unavailable:BeneficiaryMetric={amount:null,coverage:"unavailable",note:"O retrato atual não publicou um total atribuível com segurança a este CNPJ."};
  const summary=profile.summary;
  const indicators:[string,BeneficiaryMetric][]=[
    ["Indicado ao CNPJ",summary?.indicated||unavailable],["Em propostas vigentes",summary?.proposals||unavailable],
    ["Empenhado ao CNPJ",summary?.committed||unavailable],["Repasses publicados",summary?.transfers||unavailable],
    ["Pago atribuído",summary?.paid||unavailable],["Recebido em conta",summary?.received||unavailable],
  ];
  return <div className="amendments-beneficiary-profile">
    <section className="amendments-beneficiary-summary" aria-labelledby="beneficiary-summary-title">
      <header className="amendments-beneficiary-summary-head"><div><p className="eyebrow">Leitura financeira</p><h2 id="beneficiary-summary-title">Valores vinculados ao beneficiário</h2><p>Somente fatos publicados para este CNPJ {multi?`nos exercícios ${profile.selectedYears.join(', ')}`:`no exercício ${profile.year}`}. Cada indicador considera apenas sua própria etapa financeira. Etapas e fontes diferentes não são somadas entre si.</p></div></header>
      <div className="beneficiary-summary-grid">{indicators.map(([label,metric],index)=><article className="card kpi beneficiary-summary-card" key={label} data-metric-tone={index>=4?"success":"primary"} style={{"--tone":index>=4?"var(--success)":"var(--primary)"} as CSSProperties}>
        <div className="kpi-label"><span>{label}</span><span aria-hidden="true">—</span></div>
        <p className={`kpi-value${metric.amount===null?" unavailable":""}`}>{beneficiaryMoney(metric.amount)}</p>
        <span className="amendment-metric-coverage" data-coverage={metric.coverage}>{coverageLabel(metric.coverage)}</span>
        <details className="kpi-explanation"><summary aria-label={`Entenda o indicador ${label}`}>Entenda o indicador</summary><p>{metric.note}</p></details>
      </article>)}</div>
    </section>
    <section className="amendments-beneficiary-company">
      <p className="eyebrow">Cadastro empresarial · {formatCnpj(profile.cnpj)}</p>
      <h3>{company?.legalName||published?.name||"Cadastro empresarial indisponível"}</h3>
      {!company&&published&&<p className="amendments-beneficiary-source">Nome publicado em {reportSources[published.source]||published.source}, para o mesmo CNPJ; cadastro empresarial indisponível.</p>}
      {company ? <><div className="amendments-beneficiary-facts">{facts.filter(([,value])=>value).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        {company.secondaryActivities?.length>0&&<details className="amendments-beneficiary-secondary"><summary>Outras atividades · {company.secondaryActivities.length}</summary><ul>{company.secondaryActivities.map(activity=><li key={activity}>{activity}</li>)}</ul></details>}
        {!!company.shareholders?.length&&<details className="amendments-beneficiary-secondary"><summary>Quadro de sócios e administradores · {company.shareholders.length}</summary><ul>{company.shareholders.map((item,index)=><li key={`${item.name}:${index}`}>{item.name}{item.qualification?` · ${item.qualification}`:""}</li>)}</ul></details>}
        <p className="amendments-beneficiary-source">Fonte: <a href={company.sourceUrl} target="_blank" rel="noreferrer">{company.sourceName||"CNPJ.biz"}</a> · consultado em {new Date(company.checkedAt).toLocaleString("pt-BR")}{company.stale?" · retrato anterior; atualização indisponível":""}{profile.companyMessage?` · ${profile.companyMessage}`:""} Contatos mascarados ou não publicados não são exibidos.</p></>
      : <p className="amendments-beneficiary-source">{profile.companyMessage||"A fonte empresarial não respondeu ou não confirmou este CNPJ."} Os vínculos de emendas abaixo permanecem independentes dela.</p>}
    </section>
    <section className="amendments-beneficiary-links"><h3>Emendas relacionadas · {multi?profile.selectedYears.join(', '):profile.year}</h3>
      {multi? <p className="amendments-beneficiary-source">Retratos: {profile.yearSnapshots.map(item=>`${item.year}: ${item.generatedAt?new Date(item.generatedAt).toLocaleString('pt-BR'):'não coletado'}${item.partial&&item.status!=='not_collected'?' (parcial)':''}`).join(' · ')}{profile.failedYears.length?` · ${profile.failedYears.join(', ')}: consulta indisponível`:''}</p>
        :profile.scopeGeneratedAt&&<p className="amendments-beneficiary-source">Retrato das emendas: {new Date(profile.scopeGeneratedAt).toLocaleString("pt-BR")}</p>}
      {profile.scopePartial&&<p className="amendments-beneficiary-source">Cobertura parcial do retrato; outros vínculos podem não estar disponíveis nesta consulta.</p>}
      {profile.scopeStatus==="not_collected"?<p>Não há retrato de emendas materializado para {multi?'os exercícios consultados':'este exercício'}; a ausência de vínculos não está confirmada.</p>
      :profile.amendments.length===0?<p>Nenhum vínculo desse CNPJ foi localizado no retrato {multi?'dos exercícios selecionados':'deste exercício'}. Isso não comprova ausência em outras fontes ou exercícios.</p>
      :<div className="amendments-beneficiary-amendments">{profile.amendments.map(item=><article key={`${item.year}:${item.amendment}`}>
        <h4><span className="beneficiary-amendment-year">Exercício {item.year}</span><Link to={`/emendas?exercicio=${item.year}&emenda=${item.amendment}`} onClick={onNavigate}>Emenda {item.amendment} ↗</Link></h4>
        <p>{item.records.length} {item.records.length===1?"registro vinculado":"registros vinculados"} a este CNPJ</p>
        <ul>{groupedRecords(item.records).map(({record,count})=><li key={`${record.source}:${record.id}`}>
          <strong>{recordTitle(record)}</strong>
          <span>{reportSources[record.source]||record.source}{record.status?` · ${record.status}`:""}{record.municipality?` · ${record.municipality}`:""}</span>
          {record.amount!=null&&<b>{record.amountLabel}: {reportMoney(record.amount)}</b>}
          {count>1&&<small>{count} registros de origem coincidentes</small>}
        </li>)}</ul>
      </article>)}</div>}
      <small>Somente registros cujo CNPJ publicado coincide exatamente com {formatCnpj(profile.cnpj)}. Valores de fontes diferentes não são somados.</small>
    </section>
  </div>;
}
export {Profile as BeneficiaryProfileContent};

export function AmendmentsBeneficiaryModal({tenantId}:{tenantId:string}){
  const [target,setTarget]=useState<{cnpj:string;year:number}|null>(null);
  const [profile,setProfile]=useState<BeneficiaryProfile|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const open=(event:Event)=>{const detail=(event as CustomEvent<{cnpj:string;year:number}>).detail;
      if(detail&&digits(detail.cnpj).length===14)setTarget({cnpj:digits(detail.cnpj),year:detail.year});};
    window.addEventListener("amendments-open-cnpj",open);return()=>window.removeEventListener("amendments-open-cnpj",open);
  },[]);
  useEffect(()=>{if(!target)return;let live=true;setProfile(cachedProfile(tenantId,target.year,target.cnpj)||null);setError("");
    void readBeneficiaryProfile(tenantId,target.year,target.cnpj).then(value=>{if(live)setProfile(value);}).catch(()=>{if(live)setError("Não foi possível consultar este perfil agora.");});
    return()=>{live=false;};
  },[tenantId,target]);
  return <Dialog open={!!target} onOpenChange={open=>{if(!open)setTarget(null);}}><DialogContent className="amendments-beneficiary-modal amendments-beneficiary-full-modal amendments-neural">
    <DialogHeader><DialogTitle>Perfil do CNPJ {target&&formatCnpj(target.cnpj)}</DialogTitle><DialogDescription>Cadastro empresarial e vínculos do retrato de emendas autorizado para este cliente.</DialogDescription></DialogHeader>
    <div className="amendments-beneficiary-modal-scroll">{profile&&target&&profile.cnpj===target.cnpj&&profile.year===target.year?<Profile profile={profile} onNavigate={()=>setTarget(null)}/>:<p role="status">{error||"Consultando perfil…"}</p>}</div>
  </DialogContent></Dialog>;
}

export function AmendmentsBeneficiariesPage({tenantId}:{tenantId:string}){
  const contextScope=[auth.currentUser?.uid||"anonymous",tenantId] as const;
  const cachedContext=peekAmendmentsCache<BeneficiaryContext>("context",contextScope);
  const [context,setContext]=useState<BeneficiaryContext|null>(cachedContext||null);
  const [input,setInput]=useState("");const [selectedYears,setSelectedYears]=useState<number[]>(cachedContext?.years||[]);
  const [profile,setProfile]=useState<BeneficiaryProfile|MultiYearBeneficiaryProfile|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState("");
  const [yearsError,setYearsError]=useState("");
  const [contextFailed,setContextFailed]=useState(false);
  const [contextLoading,setContextLoading]=useState(!cachedContext);
  const [contextRetry,setContextRetry]=useState(0);
  const requestId=useRef(0);
  const previousTenantId=useRef(tenantId);
  const deepLink=useRef(readBeneficiaryDeepLink());
  useEffect(()=>{if(previousTenantId.current===tenantId)return;previousTenantId.current=tenantId;requestId.current++;setProfile(null);setInput("");setLoading(false);},[tenantId]);
  useEffect(()=>{
    let active=true;
    setContextLoading(true);setContextFailed(false);setYearsError("");
    void cachedAmendmentsRead("context",contextScope,async()=>
      (await requestAmendments<BeneficiaryContext>(tenantId,"context")).data
    ).then(data=>{
      if(!active)return;
      setContext(data);
      setSelectedYears(current=>current.length?current.filter(year=>data.years.includes(year)):data.years);
      setYearsError(data.years.length?"":"Nenhum exercício autorizado disponível.");
    }).catch(()=>{if(active){setContextFailed(true);setYearsError("Não foi possível carregar os exercícios.");}})
      .finally(()=>{if(active)setContextLoading(false);});
    return()=>{active=false;};
  },[tenantId,contextScope[0],contextRetry]);
  const queryProfile=useCallback((cnpj:string,years:number[])=>{
    const id=++requestId.current;
    const selected=[...new Set(years)].sort((a,b)=>b-a);
    const existing=selected.map(year=>cachedProfile(tenantId,year,cnpj)).filter((item):item is BeneficiaryProfile=>!!item);
    const cached=existing.length===selected.length?(selected.length===1?existing[0]:combineBeneficiaryYears(existing,selected)):null;
    setLoading(!cached);setError("");setProfile(cached);
    void Promise.allSettled(selected.map(year=>readBeneficiaryProfile(tenantId,year,cnpj))).then(results=>{
      if(id!==requestId.current)return;
      const found=results.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
      const failed=selected.filter((_,index)=>results[index].status==='rejected');
      const combined=selected.length===1&&found.length===1?found[0]:combineBeneficiaryYears(found,selected,failed);
      setProfile(combined);
      if(failed.length)setError(found.length?`Consulta indisponível em ${failed.join(', ')}. Os totais exibem apenas os exercícios consultados com sucesso.`:'Consulta indisponível. Tente novamente.');
    }).finally(()=>{if(id===requestId.current)setLoading(false);});
  },[tenantId]);
  useEffect(()=>{
    if(!context||!deepLink.current)return;
    const {cnpj,year:linkedYear}=deepLink.current;
    deepLink.current=null;
    setInput(formatCnpj(cnpj));
    if(!context.years.includes(linkedYear)){
      setError("O exercício do link não está disponível para este parlamentar.");
      return;
    }
    setSelectedYears([linkedYear]);
    queryProfile(cnpj,[linkedYear]);
  },[context,queryProfile]);
  const submit=(event:FormEvent)=>{event.preventDefault();const cnpj=digits(input);
    if(cnpj.length!==14){setError("Informe os 14 dígitos do CNPJ.");return;}
    if(!selectedYears.length||selectedYears.some(year=>!context?.years.includes(year))){setError("Selecione ao menos um exercício disponível para este parlamentar.");return;}
    queryProfile(cnpj,selectedYears);
  };
  const displayedYears=profile?"selectedYears" in profile?profile.selectedYears:[profile.year]:[];
  const selectionPending=!!profile&&(digits(input)!==profile.cnpj||selectedYears.length!==displayedYears.length||selectedYears.some(year=>!displayedYears.includes(year)));
  return <div className="amendments-prototype amendments-neural amendments-beneficiaries-page">
    <AmendmentsDashboardBanner titleId="beneficiary-page-title" className="amendments-beneficiary-hero" eyebrow="Consulta de emendas" title="Consulta de beneficiários" description="Consulte um CNPJ e veja seu cadastro empresarial e somente os vínculos publicados para ele nas emendas do parlamentar deste cliente." status={<><span className="chip">CNPJ exato</span><span className="chip">Exercícios selecionáveis</span><span className="chip warning">Sem somar fontes</span></>} visual={<BeneficiaryNeuralMap/>}/>
    <form className="topbar amendments-beneficiary-search amendments-search-panel" onSubmit={submit} aria-busy={loading}>
      <label htmlFor="beneficiary-cnpj">CNPJ<input id="beneficiary-cnpj" value={input} onChange={event=>setInput(event.target.value)} inputMode="numeric" autoComplete="off" placeholder="00.000.000/0000-00" maxLength={18} aria-invalid={!!error} aria-describedby={error?"beneficiary-query-error":undefined}/></label>
      <div className="beneficiary-years-field"><span id="beneficiary-years-label">Exercícios</span>{context?.years.length&&!contextFailed?<details className="beneficiary-years-picker"><summary aria-label={`Exercícios selecionados: ${selectedYears.length?selectedYears.join(', '):'nenhum'}`}><span>{selectedYears.length===context.years.length?`Todos os exercícios (${selectedYears.length})`:selectedYears.length?selectedYears.join(', '):'Selecione os exercícios'}</span></summary><div className="beneficiary-years-options"><button type="button" onClick={()=>{setSelectedYears(context.years);setError("");}}>Selecionar todos</button>{context.years.map(item=><label key={item}><input type="checkbox" checked={selectedYears.includes(item)} onChange={event=>{setSelectedYears(current=>event.target.checked?[...current,item].sort((a,b)=>b-a):current.filter(year=>year!==item));setError("");}}/>{item}</label>)}</div></details>:<div className="beneficiary-years-unavailable" role="status" aria-labelledby="beneficiary-years-label">{contextLoading?"Carregando exercícios…":"Indisponível"}</div>}</div>
      <button type="submit" disabled={loading||contextFailed||!selectedYears.length||selectedYears.some(year=>!context?.years.includes(year))}>{loading?"Consultando…":"Consultar CNPJ"}</button>
    </form>
    {profile&&selectionPending&&<p className="amendments-beneficiary-pending" role="status">Seleção alterada. O resultado abaixo ainda corresponde ao CNPJ {formatCnpj(profile.cnpj)} nos exercícios {displayedYears.join(", ")}. Clique em “Consultar CNPJ” para aplicar a nova seleção.</p>}
    {yearsError&&<div className="amendments-beneficiary-context-error" role={contextFailed?"alert":"status"}><span>{yearsError}</span>{contextFailed&&<button type="button" className="beneficiary-context-retry" onClick={()=>setContextRetry(current=>current+1)} disabled={contextLoading}>Tentar carregar exercícios novamente</button>}</div>}
    {error&&<p id="beneficiary-query-error" className="amendments-beneficiary-error" role="alert">{error}</p>}
    {profile&&<Profile profile={profile}/>}
  </div>;
}
