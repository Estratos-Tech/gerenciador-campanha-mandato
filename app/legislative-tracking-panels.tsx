'use client';
import { ExternalLink, History, LoaderCircle } from 'lucide-react';
import type { LegislativeHouse, LegislativeProposition, LegislativeTrackingResult } from '@/functions/src/legislative-tracking-types';
import { sourceDateLabel } from '@/lib/legislative-tracking-contract.js';

export type PropositionTarget = { house: LegislativeHouse; id: string };
export const legislativeHouseLabel = (house: LegislativeHouse) => house === 'camara' ? 'Câmara dos Deputados' : 'Senado / Congresso';

export function LegislativePropositionList({ rows, selected, onSelect, busy }: {
  rows: LegislativeProposition[]; selected: PropositionTarget | null; onSelect: (target: PropositionTarget) => void; busy: boolean;
}) {
  return <ol aria-label="Proposições oficiais consultadas" className="space-y-3">{rows.map(row => {
    const current = selected?.house === row.house && selected?.id === row.id;
    return <li key={`${row.house}:${row.id}`}>
      <button type="button" disabled={busy} aria-pressed={current} onClick={() => onSelect({ house: row.house, id: row.id })}
        className={`legislative-proposition ${current ? 'is-selected' : ''}`}>
        <span className="flex flex-wrap items-center gap-2"><strong className="text-sm">{row.title}</strong><span className="legislative-tag">Fonte oficial</span></span>
        <span className="mt-2 block text-sm leading-relaxed">{row.summary || 'Ementa não informada pela fonte.'}</span>
        <span className="mt-3 block text-xs text-muted-foreground">{legislativeHouseLabel(row.house)}{row.organ ? ` · ${row.organ}` : ''}{row.status ? ` · ${row.status}` : ''}</span>
      </button>
    </li>;
  })}</ol>;
}

export function LegislativeTrackingPanel({ result, busy, error, onRefresh, interested, onToggleInterest }: {
  result: LegislativeTrackingResult | null; busy: boolean; error?: string; onRefresh?: () => void;
  interested?: boolean; onToggleInterest?: () => void;
}) {
  const item = result?.proposition;
  return <aside aria-label="Detalhes e tramitação da proposição" aria-busy={busy} className="legislative-surface p-5 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-bold"><History size={19} aria-hidden="true" />Histórico de etapas</h2>
      {item && onRefresh && <button type="button" disabled={busy} className="legislative-button" onClick={onRefresh}>Atualizar tramitação</button>}
    </header>
    {busy && <p role="status" className="mt-5 flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={18} aria-hidden="true" />Lendo registros oficiais da proposição…</p>}
    {error && <p role="alert" className="mt-4 rounded-xl border border-destructive p-3 text-sm text-destructive">{error}</p>}
    {!item && !busy && !error && <p className="mt-5 text-sm leading-relaxed text-muted-foreground">Selecione uma proposição da lista para consultar sua identificação e as movimentações disponibilizadas pela casa legislativa.</p>}
    {item && <>
      <p className="legislative-notice mt-4">{result.checkedAt ? <>Consultado em <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</time>.</> : 'Instante de consulta não informado.'} Dados desta leitura, sem atualização automática. Use Atualizar tramitação para consultar a fonte novamente.</p>
      <div className="mt-5 border-b pb-5"><p className="text-xs text-muted-foreground">{legislativeHouseLabel(item.house)} · ID oficial {item.id}</p>
        <h3 className="mt-2 text-xl font-bold">{item.title}</h3><p className="mt-3 text-sm leading-relaxed">{item.summary || 'Ementa não informada pela fonte.'}</p>
        <dl className="mt-4 grid gap-3 text-sm"><div><dt className="font-semibold">Situação publicada</dt><dd className="mt-1 text-muted-foreground">{item.status || 'Situação não informada pela fonte.'}</dd></div>
          <div><dt className="font-semibold">Última etapa publicada</dt><dd className="mt-1 text-muted-foreground">{item.lastMovement || 'Etapa não informada separadamente pela fonte. Confira a situação e os movimentos abaixo.'}</dd></div>
          <div><dt className="font-semibold">Autoria publicada</dt><dd className="mt-1 text-muted-foreground">{item.authors.length ? item.authors.join(' · ') : 'Autoria não informada pela fonte.'}</dd></div>
          <div><dt className="font-semibold">Órgão informado</dt><dd className="mt-1 text-muted-foreground">{item.organ || 'Órgão não informado pela fonte.'}</dd></div>
          {item.presentedOn && <div><dt className="font-semibold">Apresentação</dt><dd><time dateTime={item.presentedOn} title={item.presentedOn}>{sourceDateLabel(item.presentedOn)}</time></dd></div>}
        </dl>
        <a className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline" href={item.url} target="_blank" rel="noreferrer">Abrir proposição oficial<ExternalLink size={15} aria-hidden="true" /></a>
        {onToggleInterest && <div className="mt-2"><button type="button" className="legislative-button" aria-pressed={!!interested} onClick={onToggleInterest}>{interested ? 'Remover do interesse desta sessão' : 'Selecionar como interesse nesta sessão'}</button></div>}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2"><span className="legislative-tag">{result.status === 'partial' ? 'Cobertura parcial' : 'Registros publicados consultados'}</span><span className="text-xs text-muted-foreground">{result.movements.length} movimentações recuperadas</span></div>
      {!!result.warnings.length && <div role="note" className="legislative-notice mt-4"><ul className="list-disc space-y-1 pl-4">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></div>}
      {result.movements.length ? <ol aria-label="Movimentações oficiais da proposição" className="legislative-timeline mt-5">{result.movements.map(move => <li key={move.id}>
        <p className="text-xs font-semibold text-primary">{move.date ? <time dateTime={move.date} title={move.date}>{sourceDateLabel(move.date)}</time> : 'Data não informada'}</p>
        <p className="mt-1 text-xs text-muted-foreground">{move.kind === 'transfer' ? 'Tramitação entre órgãos' : 'Informe legislativo'}{move.organ ? ` · ${move.organ}` : ''}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{move.description}</p>
        {move.situation && <p className="mt-2 text-xs">Situação informada: {move.situation}</p>}
        {move.receivedAt && <p className="mt-2 text-xs text-muted-foreground">Recebimento informado: <time dateTime={move.receivedAt} title={move.receivedAt}>{sourceDateLabel(move.receivedAt)}</time></p>}
        <a className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-primary underline" href={move.sourceUrl} target="_blank" rel="noreferrer">Fonte oficial · registro {move.officialId}</a>
      </li>)}</ol> : <p className="mt-5 text-sm text-muted-foreground">Não foram recuperadas movimentações nesta resposta. Isso não comprova ausência de tramitação; confira a cobertura e a fonte oficial.</p>}
      <details className="mt-5 border-t pt-4"><summary className="min-h-11 cursor-pointer text-sm font-semibold">Fontes e evidências da consulta</summary>
        <ul className="space-y-4 text-xs">{result.evidence.map(source => <li key={source.sourceUrl}><a className="break-all font-semibold text-primary underline" href={source.sourceUrl} target="_blank" rel="noreferrer">{source.sourceUrl}</a><p className="mt-1">Capturado em {new Date(source.capturedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p><p className="mt-1 break-all">Hash SHA-256: {source.contentSha256}</p></li>)}</ul>
      </details>
    </>}
  </aside>;
}
