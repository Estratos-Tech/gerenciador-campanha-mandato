import type {ReactNode} from 'react';
import { AmendmentsSectionContainer } from './amendments-dashboard-layout';
import './biblioteca-2.css';

export type DashboardSection='panorama'|'analyses'|'alerts'|'consultation'|'programs'|'limits'|'sources';

export const dashboardSections:{key:DashboardSection;title:string}[]=[
  {key:'panorama',title:'Panorama'},
  {key:'analyses',title:'Análises'},
  {key:'consultation',title:'Consulta de emendas'},
  {key:'programs',title:'Consulta de programas'},
  {key:'alerts',title:'Alertas'},
  {key:'limits',title:'Limites da consulta'},
  {key:'sources',title:'Saúde das fontes'},
];

export function DashboardDisclosure({section,title,subtitle,meta,open,onToggle,children}:{section:DashboardSection;title:string;subtitle?:string;meta?:ReactNode;open:boolean;onToggle:()=>void;children:ReactNode}){
  return <section className="b2 dashboard-disclosure b2-dashboard-disclosure" data-section={section} id={`amendments-section-${section}`}>
    <button type="button" className={`dashboard-disclosure-header${meta?' has-meta':''}`} aria-expanded={open} aria-controls={`amendments-section-${section}-content`} onClick={onToggle}>
      <span className="b2-disclosure-label"><span className="dashboard-disclosure-chevron" aria-hidden="true">⌄</span><span><strong>{title}</strong>{subtitle&&<small>{subtitle}</small>}</span></span><span className="dashboard-disclosure-end">{meta}</span>
    </button>
    <div
      id={`amendments-section-${section}-content`}
      className="dashboard-disclosure-content"
      data-open={open ? "true" : "false"}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="dashboard-disclosure-viewport">
        <AmendmentsSectionContainer className="dashboard-disclosure-body">{children}</AmendmentsSectionContainer>
      </div>
    </div>
  </section>;
}
