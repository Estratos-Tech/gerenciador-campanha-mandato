'use client';
import { SpatialButton } from '@/design-system';
import type { ReactNode } from 'react';
import { PaginatedList } from './PaginatedList';
import { ExternalLink, LoaderCircle } from 'lucide-react';
import type { LegislativeHouse, LegislativeProposition, LegislativeTrackingResult } from './legislative-tracking-types';
import { sourceDateLabel } from './legislative-tracking-contract.js';

export type PropositionTarget = { house: LegislativeHouse; id: string };
export const legislativeHouseLabel = (house: LegislativeHouse) => house === 'camara' ? 'Câmara dos Deputados' : 'Senado / Congresso';

export function LegislativePropositionList({ rows, selected, onSelect, busy }: {
  rows: LegislativeProposition[]; selected: PropositionTarget | null; onSelect: (target: PropositionTarget) => void; busy: boolean;
}) {
  return <ol aria-label="Proposições oficiais consultadas" className="space-y-3">{rows.map(row => {
    const current = selected?.house === row.house && selected?.id === row.id;
    return <li key={`${row.house}:${row.id}`}>
      <SpatialButton variant="outline" type="button" disabled={busy} aria-pressed={current} onClick={() => onSelect({ house: row.house, id: row.id })}
        className={`legislative-proposition ${current ? 'is-selected' : ''}`}>
        <span className="flex flex-wrap items-center gap-2"><strong className="text-sm">{row.title}</strong><span className="legislative-tag">Fonte oficial</span></span>
        <span className="mt-2 block text-sm leading-relaxed">{row.summary || 'Ementa não informada pela fonte.'}</span>
        <span className="mt-3 block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{legislativeHouseLabel(row.house)}{row.organ ? ` · ${row.organ}` : ''}{row.status ? ` · ${row.status}` : ''}</span>
      </SpatialButton>
    </li>;
  })}</ol>;
}

export function LegislativeTrackingPanel({ result, busy, error, onRefresh, interested, onToggleInterest, children }: {
  result: LegislativeTrackingResult | null; busy: boolean; error?: string; onRefresh?: () => void;
  children?: ReactNode; interested?: boolean; onToggleInterest?: () => void;
}) {
  const item = result?.proposition;
  return <aside aria-label="Detalhes e tramitação da proposição" aria-busy={busy} className="legislative-surface legislative-detail">
    {busy && <p role="status" className="mt-5 flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={18} aria-hidden="true" />Lendo registros oficiais da proposição…</p>}
    {error && <p role="alert" className="mt-4 rounded-xl border border-destructive p-3 text-sm text-light-error dark:text-dark-error">{error}</p>}
    {!item && !busy && !error && <p className="mt-5 text-sm leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">Selecione uma proposição da lista para consultar sua identificação e as movimentações disponibilizadas pela casa legislativa.</p>}
    {item && <>
      <div className="legislative-detail-intro"><p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{legislativeHouseLabel(item.house)} · ID oficial {item.id}</p>
        <h2 className="mt-2 font-headline text-headline-md">{item.title}</h2><p className="mt-3 text-sm leading-relaxed">{item.summary || 'Ementa não informada pela fonte.'}</p>
        <div className="legislative-detail-actions">        <a className="legislative-button" href={item.url} target="_blank" rel="noreferrer">Abrir proposição oficial<ExternalLink size={15} aria-hidden="true" /></a>
{onRefresh && <SpatialButton variant="outline" type="button" disabled={busy} className="legislative-button legislative-action" onClick={onRefresh}>Atualizar tramitação</SpatialButton>}</div>
        <dl className="legislative-metadata"><div><dt className="font-semibold">Situação publicada</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.status || 'Situação não informada pela fonte.'}</dd></div>
          <div><dt className="font-semibold">Última etapa publicada</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.lastMovement || 'Etapa não informada separadamente pela fonte. Confira a situação e os movimentos abaixo.'}</dd></div>
          <div><dt className="font-semibold">Autoria publicada</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.authors.length ? item.authors.join(' · ') : 'Autoria não informada pela fonte.'}</dd></div>
          <div><dt className="font-semibold">Órgão informado</dt><dd className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.organ || 'Órgão não informado pela fonte.'}</dd></div>
          {item.presentedOn && <div><dt className="font-semibold">Apresentação</dt><dd><time dateTime={item.presentedOn} title={item.presentedOn}>{sourceDateLabel(item.presentedOn)}</time></dd></div>}
        </dl>
        {onToggleInterest && <div className="mt-2"><SpatialButton variant="outline" type="button" className="legislative-button" aria-pressed={!!interested} onClick={onToggleInterest}>{interested ? 'Remover do interesse desta sessão' : 'Selecionar como interesse nesta sessão'}</SpatialButton></div>}
      </div>
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-2"><span className="legislative-tag">{result.status === 'partial' ? 'Cobertura parcial' : 'Registros publicados consultados'}</span><span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{result.movements.length} movimentações recuperadas</span></div>
      {!!result.warnings.length && <div role="note" className="legislative-notice mt-4"><ul className="list-disc space-y-1 pl-4">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></div>}
      <h3 className="mt-4 font-headline text-title-md">Linha do tempo da tramitação</h3>
      {result.movements.length ? <PaginatedList key={item.id + result.checkedAt} items={result.movements} label="Páginas de movimentações">{moves => <ol aria-label="Movimentações oficiais da proposição" className="legislative-timeline mt-5">{moves.map(move => <li key={move.id}>
        <p className="text-xs font-semibold text-light-primary dark:text-dark-primary">{move.date ? <time dateTime={move.date} title={move.date}>{sourceDateLabel(move.date)}</time> : 'Data não informada'}</p>
        <p className="mt-1 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{move.kind === 'transfer' ? 'Tramitação entre órgãos' : 'Informe legislativo'}{move.organ ? ` · ${move.organ}` : ''}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{move.description}</p>
        {move.situation && <p className="mt-2 text-xs">Situação informada: {move.situation}</p>}
        {move.receivedAt && <p className="mt-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Recebimento informado: <time dateTime={move.receivedAt} title={move.receivedAt}>{sourceDateLabel(move.receivedAt)}</time></p>}
        <a className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-light-primary dark:text-dark-primary underline" href={move.sourceUrl} target="_blank" rel="noreferrer">Fonte oficial · registro {move.officialId}</a>
      </li>)}</ol>}</PaginatedList> : <p className="mt-5 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Não foram recuperadas movimentações nesta resposta. Isso não comprova ausência de tramitação; confira a cobertura e a fonte oficial.</p>}
      <details className="legislative-evidence mt-5"><summary className="min-h-11 cursor-pointer text-sm font-semibold">Fontes e evidências da consulta</summary>
        <PaginatedList key={item.id + result.checkedAt} items={result.evidence} label="Páginas de evidências">{sources => <ul className="space-y-4 text-xs">{sources.map(source => <li key={source.sourceUrl}><a className="break-all font-semibold text-light-primary dark:text-dark-primary underline" href={source.sourceUrl} target="_blank" rel="noreferrer">{source.sourceUrl}</a><p className="mt-1">Capturado em {new Date(source.capturedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p><p className="mt-1 break-all">Hash SHA-256: {source.contentSha256}</p></li>)}</ul>}</PaginatedList>
      </details>
    </>}
  </aside>;
}
