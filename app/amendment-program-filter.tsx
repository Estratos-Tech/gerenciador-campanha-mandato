import {AmendmentReportAutocomplete} from './amendment-report-autocomplete';
import type {ReportFacetOption} from './amendment-report-filters';

export function AmendmentProgramFilter({value,options,disabled,onChange}:{value:string;options:readonly ReportFacetOption[];disabled:boolean;onChange:(key:string)=>void}){
  return <div className="max-w-xl space-y-1 text-sm">
    <AmendmentReportAutocomplete label="Programa" value={value} options={options} disabled={disabled} onChange={onChange} allLabel="Todos os programas" emptyLabel="Sem programa identificado"/>
  </div>;
}
