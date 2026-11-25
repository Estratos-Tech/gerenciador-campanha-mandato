import type {ReactNode} from 'react';

export type DashboardSection='panorama'|'analyses'|'alerts'|'consultation'|'programs'|'limits'|'sources';

export const dashboardSections:{key:DashboardSection;title:string}[]=[
  {key:'panorama',title:'Panorama'},
  {key:'analyses',title:'Análises'},
  {key:'alerts',title:'Alertas'},
  {key:'consultation',title:'Consulta de emendas'},
  {key:'programs',title:'Consulta de programas'},
  {key:'limits',title:'Limites da consulta'},
  {key:'sources',title:'Saúde das fontes'},
];

export function DashboardDisclosure({section,title,subtitle,open,onToggle,children}:{section:DashboardSection;title:string;subtitle?:string;open:boolean;onToggle:()=>void;children:ReactNode}){
  return <section className="dashboard-disclosure" data-section={section} id={`amendments-section-${section}`}>
    <button type="button" className="dashboard-disclosure-header" aria-expanded={open} aria-controls={`amendments-section-${section}-content`} onClick={onToggle}>
      <span><strong>{title}</strong>{subtitle&&<small>{subtitle}</small>}</span><span className="dashboard-disclosure-chevron" aria-hidden="true">⌄</span>
    </button>
    <div id={`amendments-section-${section}-content`} hidden={!open}>{children}</div>
  </section>;
}
