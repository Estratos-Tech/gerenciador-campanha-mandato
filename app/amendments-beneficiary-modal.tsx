"use client";
import { PresentationScope } from '@/components/ui/presentation-scope';
import './biblioteca-2.css';
import {useEffect,useState} from "react";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {auth} from "@/lib/firebase";
import {formatCnpj} from "@/lib/format-cnpj";
import {peekAmendmentsCache} from "./amendments-dashboard-cache";
import {readBeneficiaryProfile,type BeneficiaryProfile} from "./amendments-beneficiary-profile";
import {reportSources} from "./amendment-report-projection";
import "./amendments-beneficiary-modal.css";

const digits=(value:string)=>value.replace(/\D/g,"");
const profileScope=(tenantId:string,year:number,cnpj:string)=>[auth.currentUser?.uid||"anonymous",tenantId,year,cnpj,"financial-summary-v3"] as const;

export function AmendmentsBeneficiaryModal({tenantId}:{tenantId:string}){
  const [target,setTarget]=useState<{cnpj:string;year:number}|null>(null);
  const [profile,setProfile]=useState<BeneficiaryProfile|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const open=(event:Event)=>{const detail=(event as CustomEvent<{cnpj:string;year:number}>).detail;
      if(detail&&digits(detail.cnpj).length===14)setTarget({cnpj:digits(detail.cnpj),year:detail.year});};
    window.addEventListener("amendments-open-cnpj",open);return()=>window.removeEventListener("amendments-open-cnpj",open);
  },[]);
  useEffect(()=>{if(!target)return;let live=true;
    const scope=profileScope(tenantId,target.year,target.cnpj);
    setProfile(peekAmendmentsCache<BeneficiaryProfile>("beneficiary-profile",scope)||null);setError("");
    void readBeneficiaryProfile(tenantId,target.year,target.cnpj).then(value=>{if(live)setProfile(value);}).catch(()=>{if(live)setError("Não foi possível consultar este perfil agora.");});
    return()=>{live=false;};
  },[tenantId,target]);
  const profileReady=!!profile&&!!target&&profile.cnpj===target.cnpj&&profile.year===target.year;
  const company=profileReady?profile.company:null;
  const published=profileReady?profile.amendments.flatMap(item=>item.records).find(record=>record.name&&!/^Nome não publicado/i.test(record.name)):null;
  const fullProfileUrl=target?`/emendas/beneficiarios?${new URLSearchParams({cnpj:target.cnpj,exercicio:String(target.year)})}`:"";
  return <PresentationScope><Dialog open={!!target} onOpenChange={open=>{if(!open)setTarget(null);}}><DialogContent className="amendments-beneficiary-modal amendments-neural">
    <DialogHeader><DialogTitle>Perfil do CNPJ {target&&formatCnpj(target.cnpj)}</DialogTitle><DialogDescription>Dados básicos do cadastro empresarial.</DialogDescription></DialogHeader>
    {profileReady?<div className="amendments-beneficiary-modal-content">
      <h3>{company?.legalName||published?.name||"Nome não disponível"}</h3>
      {!company&&published&&<p className="amendments-beneficiary-modal-source">Nome publicado em {reportSources[published.source]||published.source}; cadastro empresarial indisponível.</p>}
      {company?<>
        <dl className="amendments-beneficiary-modal-facts">
          {company.tradeName&&<div><dt>Nome fantasia</dt><dd>{company.tradeName}</dd></div>}
          {company.registrationStatus&&<div><dt>Situação cadastral</dt><dd>{company.registrationStatus}</dd></div>}
          {company.primaryActivity&&<div><dt>Atividade principal</dt><dd>{company.primaryActivity}</dd></div>}
          {(company.municipality||company.state)&&<div><dt>Localidade</dt><dd>{[company.municipality,company.state].filter(Boolean).join(" · ")}</dd></div>}
        </dl>
        <p className="amendments-beneficiary-modal-source">Fonte: {company.sourceName}{company.stale?" · cadastro anterior; atualização indisponível":""}</p>
      </>:<p className="amendments-beneficiary-modal-source">{profile.companyMessage||"Cadastro empresarial indisponível neste momento."}</p>}
    </div>:<p role="status" className="amendments-beneficiary-modal-source">{error||"Consultando cadastro…"}</p>}
    {target&&<a className="amendments-beneficiary-modal-full-link" href={fullProfileUrl} target="_blank" rel="noopener noreferrer">Ver dados completos em nova aba ↗</a>}
  </DialogContent></Dialog></PresentationScope>;
}
