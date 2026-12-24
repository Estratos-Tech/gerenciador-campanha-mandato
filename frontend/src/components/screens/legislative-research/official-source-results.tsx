'use client';
import { SpatialButton } from '@/design-system';
import { propositionFromOfficialRow } from './legislative-tracking-contract.js';
import type { PropositionTarget } from './legislative-tracking-panels';

export type OfficialSourceRow = { id: string; sourceId: string; issuerConfirmation?: 'unconfirmed'; matchingRepresentation?: 'previous'; kind: 'proposal' | 'movement' | 'publication' | 'document-excerpt'; pages?: number[]; pageKind?: 'printed' | 'physical'; observedAt?: string; capturedAt?: string; officialStatus?: string; officialOrgan?: string; title: string; date: string; url: string; summary: string; text: string; textTruncated: boolean; matchedTerms: string[]; contentSha256: string; coverageWarnings: string[]; previousTexts?: Array<{ text: string; bodySha256: string; truncated: boolean }> };

const pageLabel = (pages: number[] = []) => pages.length > 2 && pages.every((page, index) => page === pages[0] + index) ? `${pages[0]}–${pages.at(-1)}` : pages.join(', ');

export type OfficialReadReport = { retryAfterMs?: number; readProgress?: { enumerated: number; pending: number; unavailable: number } };
export function OfficialReadProgress({ report, busy }: { report: OfficialReadReport; busy: boolean }) {
  const progress = report.readProgress;
  return <>{progress && <p className="mt-2">{`${progress.enumerated} proposições enumeradas · ${progress.pending} tarefas pendentes · ${progress.unavailable} registro(s) não recuperado(s) nesta consulta.`}</p>}
    {busy && !!report.retryAfterMs && <p role="status" className="mt-2">{`Aguardando ${Math.ceil(report.retryAfterMs / 1000)} segundos antes de tentar novamente. Você pode cancelar a consulta.`}</p>}</>;
}

export function OfficialPublicationGroups({ rows, label, onInspect, inspectionDisabled = false }: { rows: OfficialSourceRow[]; label: (id: string) => string; onInspect?: (target: PropositionTarget) => void; inspectionDisabled?: boolean }) {
  const groups = [
    { id: 'confirmed', title: 'Publicações das fontes selecionadas', list: 'Publicações oficiais encontradas', note: '' },
    { id: 'unconfirmed', title: 'Órgão ainda não confirmado', list: 'Publicações com órgão não confirmado', note: 'Estes textos foram recuperados do diário oficial. O órgão emissor e seu vínculo com o Executivo ainda não estão confirmados. Confira a publicação original antes de atribuir o ato a um órgão.' },
    { id: 'document', title: 'Trechos de documentos oficiais', list: 'Trechos documentais encontrados', note: 'A publicação e as páginas estão confirmadas. A data do ato ou sua separação dos atos vizinhos não foi comprovada. Estes trechos não são atos individuais validados.' },
  ];
  return <>{groups.map(group => {
    const items = rows.filter(row => (row.kind === 'document-excerpt' ? 'document' : row.issuerConfirmation === 'unconfirmed' ? 'unconfirmed' : 'confirmed') === group.id);
    return items.length > 0 && <section key={group.id} aria-label={group.title} className="space-y-3">
      <h2 className="text-xl font-bold">{group.title}</h2>
      {group.note && <p className="rounded-xl border p-3 text-sm">{group.note}</p>}
      <ol className="space-y-4" aria-label={group.list}>{items.map(row => <li key={row.sourceId + ':' + row.id} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/75 dark:bg-dark-surface/75 shadow-soft-premium p-5">
        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{group.id !== 'confirmed' && row.sourceId.startsWith('executivo-') ? `Diário oficial — ${row.sourceId.slice(-2).toUpperCase()}` : label(row.sourceId)} · {row.kind === 'document-excerpt' ? `Data da publicação: ${row.date} · Trecho de documento oficial · ${row.pageKind === 'physical' ? 'Páginas físicas do PDF' : 'Páginas impressas'}: ${pageLabel(row.pages)}` : `${row.date} · ${{ proposal: 'Proposição', movement: 'Movimentação', publication: 'Publicação' }[row.kind]}`} · {row.matchedTerms.join(', ')}</p>
        <h3 className="mt-2 text-lg font-bold">{row.title}</h3>
        <p className="mt-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Temas encontrados: {row.matchedTerms.join(' · ')}</p>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <div><dt className="font-semibold">Situação publicada</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{row.officialStatus || 'Não informada neste resultado.'}</dd></div>
          <div><dt className="font-semibold">Órgão informado</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{row.issuerConfirmation === 'unconfirmed' ? 'Órgão ainda não confirmado.' : row.officialOrgan || 'Não informado neste resultado.'}</dd></div>
          <div><dt className="font-semibold">Prioridade oficial</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">Não informada neste resultado.</dd></div>
          <div><dt className="font-semibold">Consulta desta informação</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{row.observedAt ? <>Consultado em <time dateTime={row.observedAt}>{new Date(row.observedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</time></> : 'Instante não informado neste resultado.'}</dd></div>
        </dl>
        {row.kind === 'document-excerpt' && row.issuerConfirmation === 'unconfirmed' && <p className="mt-2 text-sm font-semibold">Órgão ainda não confirmado.</p>}
        {row.matchingRepresentation === 'previous' && <p className="mt-2 text-sm font-semibold">Correspondência encontrada em uma representação anterior. A leitura mais recente desta publicação não repetiu os termos; o trecho exibido abaixo é o anterior.</p>}
        {row.summary && <p className="mt-2 text-sm">{row.summary}</p>}
        <a className="mt-3 inline-block font-semibold text-light-primary dark:text-dark-primary underline" href={row.url} target="_blank" rel="noreferrer">Abrir publicação oficial ↗</a>
        {onInspect && propositionFromOfficialRow(row) && <SpatialButton variant="outline" type="button" disabled={inspectionDisabled} className="legislative-button ml-3 mt-3" onClick={() => onInspect(propositionFromOfficialRow(row) as PropositionTarget)}>Ver tramitação</SpatialButton>}
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold">Texto recuperado e evidência</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{row.text}</p>
          {row.textTruncated && <p className="mt-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Exibição limitada a 4.000 caracteres. Consulte a fonte para a íntegra.</p>}
          {row.capturedAt && <p className="mt-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Capturado em {new Date(row.capturedAt).toLocaleString('pt-BR')}</p>}
          <p className="mt-2 break-all text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Hash da evidência: {row.contentSha256}</p>
          {row.previousTexts?.map(item => <div key={item.bodySha256} className="mt-3 border-t pt-3"><p className="text-xs font-semibold">Trecho de representação anterior na consulta</p><p className="mt-2 whitespace-pre-wrap text-sm">{item.text}</p><p className="mt-1 break-all text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">SHA-256 do texto anterior: {item.bodySha256}{item.truncated ? ' · trecho limitado' : ''}</p></div>)}
        </details>
        {row.coverageWarnings?.length > 0 && <p className="mt-3 text-xs text-amber-900 dark:text-amber-200" style={{ overflowWrap: 'anywhere' }}>{row.coverageWarnings.join(' ')}</p>}
      </li>)}</ol>
    </section>;
  })}</>;
}
