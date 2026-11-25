"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Link} from "react-router-dom";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {auth} from "@/lib/firebase";
import {formatCnpj} from "@/lib/format-cnpj";
import {requestAmendments} from "./amendments-client";
import {cachedAmendmentsRead,peekAmendmentsCache} from "./amendments-dashboard-cache";
import {reportMoney,reportSources} from "./amendment-report-projection";
import {formatPublishedDate} from "./amendment-prototype-model";
import "./amendments-neural.css";
import "./amendments-beneficiary-profile.css";

type Company={cnpj:string;legalName:string;tradeName:string|null;openedAt:string|null;size:string|null;legalNature:string|null;branchType:string|null;mei:string|null;simples:string|null;registrationStatus:string|null;registrationStatusAt:string|null;responsibleEntity:string|null;address:string|null;district:string|null;postalCode:string|null;municipality:string|null;state:string|null;primaryActivity:string|null;secondaryActivities:string[];capitalSocial:string|null;shareholders?:{name:string;qualification:string|null}[];sourceName:string;sourceUrl:string;checkedAt:string;stale:boolean};
export type BeneficiaryProfile={cnpj:string;year:number;company:Company|null;companyStatus:string;companyMessage:string;scopeStatus:string;scopePartial:boolean;scopeGeneratedAt:string|null;amendments:{amendment:string;year:number;records:{id:string;source:string;role:string|null;name:string;proposalNumber:string|null;status:string|null;object:string|null;municipality:string|null;date:string|null;amount:number|null;amountLabel:string|null}[]}[]};
const digits=(value:string)=>value.replace(/\D/g,"");
const profileScope=(tenantId:string,year:number,cnpj:string)=>[auth.currentUser?.uid||"anonymous",tenantId,year,cnpj] as const;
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
  return <button className="amendments-cnpj-link" type="button" title={`Abrir perfil do CNPJ ${formatCnpj(value)}`} onClick={event=>{
    event.stopPropagation();window.dispatchEvent(new CustomEvent("amendments-open-cnpj",{detail:{cnpj:value,year}}));
  }}>{formatCnpj(value)}</button>;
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

function Profile({profile,onNavigate}:{profile:BeneficiaryProfile;onNavigate?:()=>void}){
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
  return <div className="amendments-beneficiary-profile">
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
    <section className="amendments-beneficiary-links"><h3>Emendas relacionadas · {profile.year}</h3>
      {profile.scopeGeneratedAt&&<p className="amendments-beneficiary-source">Retrato das emendas: {new Date(profile.scopeGeneratedAt).toLocaleString("pt-BR")}</p>}
      {profile.scopePartial&&<p className="amendments-beneficiary-source">Cobertura parcial do retrato; outros vínculos podem não estar disponíveis nesta consulta.</p>}
      {profile.scopeStatus==="not_collected"?<p>Não há retrato de emendas materializado para este exercício; a ausência de vínculos não está confirmada.</p>
      :profile.amendments.length===0?<p>Nenhum vínculo desse CNPJ foi localizado no retrato deste exercício. Isso não comprova ausência em outras fontes ou exercícios.</p>
      :<div className="amendments-beneficiary-amendments">{profile.amendments.map(item=><article key={item.amendment}>
        <h4><Link to={`/emendas?exercicio=${item.year}&emenda=${item.amendment}`} onClick={onNavigate}>Emenda {item.amendment} ↗</Link></h4>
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
  return <Dialog open={!!target} onOpenChange={open=>{if(!open)setTarget(null);}}><DialogContent className="amendments-beneficiary-modal amendments-neural">
    <DialogHeader><DialogTitle>Perfil do CNPJ {target&&formatCnpj(target.cnpj)}</DialogTitle><DialogDescription>Cadastro empresarial e vínculos do retrato de emendas autorizado para este cliente.</DialogDescription></DialogHeader>
    <div className="amendments-beneficiary-modal-scroll">{profile&&target&&profile.cnpj===target.cnpj&&profile.year===target.year?<Profile profile={profile} onNavigate={()=>setTarget(null)}/>:<p role="status">{error||"Consultando perfil…"}</p>}</div>
  </DialogContent></Dialog>;
}

export function AmendmentsBeneficiariesPage({tenantId}:{tenantId:string}){
  const [input,setInput]=useState("");const [year,setYear]=useState(new Date().getFullYear());
  const [profile,setProfile]=useState<BeneficiaryProfile|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState("");
  const requestId=useRef(0);
  useEffect(()=>{requestId.current++;setProfile(null);setInput("");setLoading(false);},[tenantId]);
  const submit=(event:FormEvent)=>{event.preventDefault();const cnpj=digits(input);
    if(cnpj.length!==14){setError("Informe os 14 dígitos do CNPJ.");return;}
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1){setError("Informe um exercício válido.");return;}
    const id=++requestId.current;
    const existing=cachedProfile(tenantId,year,cnpj);
    setLoading(!existing);setError("");setProfile(existing||null);
    void readBeneficiaryProfile(tenantId,year,cnpj).then(value=>{if(id===requestId.current)setProfile(value);}).catch(()=>{if(id===requestId.current)setError("Consulta indisponível. Tente novamente.");}).finally(()=>{if(id===requestId.current)setLoading(false);});
  };
  return <div className="amendments-neural amendments-beneficiaries-page">
    <header className="amendments-consultation-header"><p className="eyebrow">Inteligência de Emendas</p><h1>Consulta de beneficiários</h1><p className="amendments-consultation-description">Consulte um CNPJ e veja seu cadastro empresarial e somente os vínculos publicados para ele nas emendas do parlamentar deste cliente.</p></header>
    <form className="amendments-beneficiary-search amendments-search-panel" onSubmit={submit}>
      <label>CNPJ<input value={input} onChange={event=>setInput(event.target.value)} inputMode="numeric" placeholder="00.000.000/0000-00" maxLength={18}/></label>
      <label>Exercício<input type="number" min={2009} max={new Date().getFullYear()+1} value={year} onChange={event=>setYear(Number(event.target.value))}/></label>
      <button type="submit" disabled={loading}>{loading?"Consultando…":"Consultar CNPJ"}</button>
    </form>
    {error&&<p className="amendments-beneficiary-error" role="alert">{error}</p>}
    {profile&&<Profile profile={profile}/>}
  </div>;
}
