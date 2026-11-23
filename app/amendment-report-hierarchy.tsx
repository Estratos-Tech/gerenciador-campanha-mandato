import {AmendmentDetailList} from './amendment-detail-pagination';
import {formatCnpjInText} from '@/lib/format-cnpj';
import {formatAmendmentMoneyText} from '@/lib/format-amendment-money';
import {Button} from '@/components/ui/button';
import {projectReportHierarchy,reportMoney,reportSources,type ReportObservation,type ReportOperation} from './amendment-report-projection';

export function AmendmentReportObservations({records}:{records:readonly ReportObservation[]}){
  return <div className="space-y-3" aria-label="Observações do registro">
    {records.length>1&&<p role="status">{records.length} observações da mesma fonte e identificador. Todas permanecem visíveis; nenhum valor é escolhido pela ordem de retorno.</p>}
    <AmendmentDetailList items={records} label="observações do registro" render={(record,index)=><article key={JSON.stringify(record)} className="rounded-lg border p-3 text-sm space-y-1">
      {records.length>1&&<h5 className="font-semibold">Observação {index+1}</h5>}
      <p>{record.status||'Situação não informada'}{record.date&&` · Data publicada: ${record.date}`}</p>
      <p>Beneficiário publicado: {formatCnpjInText(record.beneficiary||record.beneficiaryDocument||'Não informado')}</p>
      {record.beneficiaryDocument&&<p>CNPJ/documento publicado: {formatCnpjInText(record.beneficiaryDocument)}</p>}
      <p>{formatAmendmentMoneyText(record.detail)}</p>
      <p>Valor publicado neste registro: {reportMoney(record.amount)}</p>
      {record.beneficiaryAmount!==undefined&&<p>Indicação publicada: {reportMoney(record.beneficiaryAmount)}</p>}
      {record.budgetAmount!==undefined&&<p>Dotação publicada no item: {reportMoney(record.budgetAmount)}</p>}
      {record.committed!==undefined&&<p>Empenhado publicado: {reportMoney(record.committed)}</p>}
      {record.paid!==undefined&&<p>Pago publicado: {reportMoney(record.paid)}</p>}
    </article>}/>
  </div>;
}
function Operation({operation,onRecord}:{operation:ReportOperation;onRecord:(source:string,id:string)=>void}){
  const record=operation.observations[0];
  return <div className="amendment-report-operation">
    <div><p className="font-semibold">{operation.label} · <span className="font-mono break-all">{record.id}</span></p><p className="text-xs text-muted-foreground">{reportSources[record.source]||record.source}</p></div>
    {operation.conflict&&<p role="alert" className="text-destructive">A mesma operação publica beneficiários divergentes. Identidade e valor consolidado não foram escolhidos.</p>}
    <dl className="amendment-report-operation-fields">
      <div><dt>Situação publicada</dt><dd>{operation.observations.length>1?'Conferir cada observação':record.status||'Não informada'}</dd></div>
      <div><dt>Indicação</dt><dd>Ver registros do grupo; não repetir por proposta</dd></div>
      <div><dt>Valor no registro</dt><dd>{operation.observations.length===1?reportMoney(record.amount):'Observações distintas; ver evidências'}</dd></div>
      <div><dt>Empenhado</dt><dd>{operation.observations.length===1?reportMoney(record.committed):'Não consolidado'}</dd></div>
      <div><dt>Pago / ordem bancária</dt><dd>{operation.observations.length===1?reportMoney(record.paid):'Não consolidado'} · OB não individualizada neste registro</dd></div>
    </dl>
    <details><summary>Observações e origem · {operation.observations.length}</summary><AmendmentReportObservations records={operation.observations}/></details>
    <Button type="button" variant="outline" size="sm" aria-label={`Ver detalhes do registro ${record.id} na fonte ${reportSources[record.source]||record.source}`} onClick={()=>onRecord(record.source,record.id)}>Ver detalhes</Button>
  </div>;
}
export function AmendmentReportHierarchy({amendment,year,rows,onRecord,onOpen}:{amendment:string;year:number;rows:readonly ReportObservation[];onRecord:(source:string,id:string)=>void;onOpen?:()=>void}){
  const model=projectReportHierarchy(amendment,year,rows);
  return <details className="amendment-report-hierarchy">
    <summary><span>{model.operationCount} {model.operationCount===1?'operação':'operações'} e {model.groups.length} {model.groups.length===1?'destinação':'destinações'} ·</span>{onOpen?<button type="button" className="amendment-report-card__details-label" aria-label={`Ver detalhes da emenda ${amendment}`} onClick={event=>{event.preventDefault();event.stopPropagation();onOpen();}}>ver detalhes</button>:<span className="amendment-report-card__details-label">ver detalhes</span>}<span className="amendment-report-count">{model.documents.length} {model.documents.length===1?'documento':'documentos'}</span></summary>
    <div className="space-y-4 pt-4">
      <p className="text-xs text-muted-foreground">Dados deste snapshot. Indicação, valor de proposta/plano e execução da emenda são etapas distintas; não são somados. As datas são as publicadas, sem presumir atraso.</p>
      <AmendmentDetailList items={model.groups} label="beneficiários e destinações" render={group=><section key={group.key} className="amendment-report-beneficiary">
        <header><p className="amendment-card-label">Beneficiário / destinação</p><h4 className="font-bold break-words">{formatCnpjInText(group.label)}</h4>{group.conflict&&<p role="alert" className="text-destructive">Identidade em conflito na fonte. Confira todas as observações.</p>}</header>
        {group.indications.length?<div className="amendment-report-indications"><p className="font-semibold">Indicações e itens orçamentários · sem repetição nas propostas</p><AmendmentDetailList items={group.indications} label="registros de indicação" render={operation=><div key={operation.key}><Operation operation={operation} onRecord={onRecord}/>{operation.observations.map(record=><p key={JSON.stringify(record)} className="text-sm">Valor indicado publicado: {reportMoney(record.beneficiaryAmount)} · {reportSources[record.source]||record.source}</p>)}</div>}/></div>:<p className="text-xs text-muted-foreground">Indicação não individualizada para este grupo nos registros retornados.</p>}
        <AmendmentDetailList items={group.operations} label="operações do beneficiário" render={operation=><Operation key={operation.key} operation={operation} onRecord={onRecord}/>}/>
        {!group.operations.length&&<p className="text-sm text-muted-foreground">Nenhuma proposta, plano ou instrumento individualizado neste snapshot; isso não comprova inexistência.</p>}
      </section>}/>
      {!model.groups.length&&<p>Destinações e operações não individualizadas nos dados retornados. Consulte a cobertura no dossiê.</p>}
      <section className="amendment-report-beneficiary"><h4 className="font-bold">Documentos e registros de execução</h4><p className="text-xs text-muted-foreground">O vínculo destes documentos com uma proposta específica não foi individualizado. Não adicionar seus valores ao total da emenda.</p><AmendmentDetailList items={model.documents} label="registros de documentos" render={record=><div key={JSON.stringify(record)} className="amendment-report-operation"><p className="font-mono break-all">{record.documentCode}</p><p className="text-sm">{record.status} · {reportSources[record.source]||record.source}</p><Button variant="outline" size="sm" aria-label={`Ver detalhes do documento ${record.documentCode}`} onClick={()=>onRecord(record.source,record.id)}>Ver detalhes</Button></div>}/>{!model.documents.length&&<p className="text-sm">Nenhum documento individualizado neste snapshot.</p>}</section>
      <details className="amendment-report-limits"><summary>Limites e demais evidências da emenda</summary><ul className="list-disc pl-5 text-sm"><li>Ausência de registro não é zero nem confirmação de ausência de execução.</li><li>Valores agregados de propostas FNS e situação “Paga” não comprovam pagamento desta emenda ou crédito em conta.</li><li>Não há prazo, aplicação direta ou parcela sem proposta inferida nesta apresentação.</li>{model.limits.map(message=><li key={message}>{message}</li>)}</ul><AmendmentDetailList items={model.other} label="demais evidências" render={record=><div key={JSON.stringify(record)} className="amendment-report-operation"><p>{record.status} · {reportSources[record.source]||record.source}</p><p className="text-sm">{formatAmendmentMoneyText(record.detail)}</p><Button variant="outline" size="sm" aria-label={`Ver detalhes da evidência ${record.id}`} onClick={()=>onRecord(record.source,record.id)}>Ver detalhes</Button></div>}/></details>
    </div>
  </details>;
}
