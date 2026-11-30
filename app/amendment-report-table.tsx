import {Fragment,useEffect,useState} from 'react';
import {CnpjProfileLink,CompanyNameFallback} from './amendments-beneficiary-profile';
import {buildAmendmentReportLines,amendmentReportHeadings,type ReportTableView} from './amendment-report-table-model';
const rowsPerPage=12;
export function AmendmentReportTable({view,amendment,tenantId}:{view:ReportTableView;amendment:string;tenantId?:string}){
 const [requestedPage,setRequestedPage]=useState(1);
 useEffect(()=>setRequestedPage(1),[amendment]);
 const content=buildAmendmentReportLines(view,amendment,tenantId,{
  document:(document,year)=><CnpjProfileLink cnpj={document} year={year}/>,
  party:(name,municipality,document,tenantId,year)=>{
   const label=municipality&&!name.toLocaleLowerCase('pt-BR').includes(municipality.toLocaleLowerCase('pt-BR'))?name+' · '+municipality:name;
   return tenantId&&document&&/^Nome não publicado pela fonte$/i.test(name)?<><CompanyNameFallback name={name} cnpj={document} tenantId={tenantId} year={year}/>{municipality&&<> · {municipality}</>}</>:label;
  },
 });
  if (!content.length) return null;
  const pageCount=Math.ceil(content.length/rowsPerPage),page=Math.min(requestedPage,pageCount);
  const firstIndex=(page-1)*rowsPerPage,visible=content.slice(firstIndex,firstIndex+rowsPerPage);
  return <div className="rt-listing">
    <div className="rt-scroll" role="region" aria-label={"Tabela de operações da emenda "+amendment} tabIndex={0}>
      <table className="rt-table"><thead><tr>{amendmentReportHeadings.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>
        {visible.map((entry,index)=><Fragment key={`${page}:${index}`}>
          {entry.groupCaption && (index===0 || visible[index-1].groupKey!==entry.groupKey) && entry.groupCaption}
          {entry.node}
        </Fragment>)}
      </tbody></table>
    </div>
    {pageCount>1 && <nav className="rt-pagination" aria-label={`Paginação dos registros da emenda ${amendment}`}>
      <span>{firstIndex+1}–{Math.min(firstIndex+rowsPerPage,content.length)} de {content.length} registros</span>
      <div>
        <button type="button" disabled={page===1} onClick={()=>setRequestedPage(page-1)}>Anterior</button>
        <span aria-live="polite">Página {page} de {pageCount}</span>
        <button type="button" disabled={page===pageCount} onClick={()=>setRequestedPage(page+1)}>Próxima</button>
      </div>
    </nav>}
  </div>;
}
