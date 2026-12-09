import { projectReportHierarchy, reportMoney, reportSources, type ReportObservation } from '../../app/amendment-report-projection';

/** Documents already present in an amendment's authorized snapshot; this does not fetch a transversal list. */
export function StitchExecutionDocuments({ amendment, year, rows }: { amendment: string; year: number; rows: readonly ReportObservation[] }) {
  const { documents } = projectReportHierarchy(amendment, year, rows);
  return <details className="rounded-lg bg-light-surface dark:bg-dark-surface atomic-border shadow-soft-premium">
    <summary className="cursor-pointer px-gutter-md py-3 font-headline text-title-md">Empenhos &amp; ordens · emenda {amendment}</summary>
    <div className="border-t border-light-outline-variant dark:border-dark-outline-variant p-gutter-md">
      <p className="text-body-sm mb-3">Documentos individualizados no retrato desta emenda. Empenho, pagamento e anulação são movimentos distintos; pagamento publicado não confirma crédito em conta.</p>
      {documents.length ? <div className="overflow-x-auto"><table className="w-full text-left text-body-sm"><thead><tr className="border-b border-light-outline-variant dark:border-dark-outline-variant"><th className="p-2">Documento</th><th className="p-2">Fase / espécie</th><th className="p-2">Beneficiário / favorecido</th><th className="p-2">Data</th><th className="p-2">Fonte</th><th className="p-2 text-right">Valor</th></tr></thead><tbody>{documents.map((record,index)=><tr key={JSON.stringify([record.id,record.source,record.documentCode,index])} className="border-b border-light-outline-variant dark:border-dark-outline-variant"><td className="p-2 font-mono">{record.documentCode}</td><td className="p-2">{record.status || 'Não informado'}</td><td className="p-2">{record.beneficiary || 'Não informado'}</td><td className="p-2">{record.date || 'Não informada'}</td><td className="p-2">{reportSources[record.source] || record.source}</td><td className="p-2 text-right tabular-nums">{reportMoney(record.amount)}</td></tr>)}</tbody></table></div> : <p role="status" className="text-body-sm">Nenhum documento individualizado neste retrato. Isso não confirma ausência de empenho ou pagamento na fonte.</p>}
    </div>
  </details>;
}
