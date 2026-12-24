'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, FilePenLine, GitBranch, RefreshCw, X } from 'lucide-react';
import { useMandato } from '@/components/MandatoProvider';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { InterestButton } from './LegislativeInterests';
import { PaginatedList } from './PaginatedList';
import { propositionDetailRequest, sourceDateLabel } from './legislative-tracking-contract.js';
import { requestResearch } from './research-api';
import type { LegislativeTrackingResult } from './legislative-tracking-types';
import styles from './tracking-dialog.module.css';

export type TrackingTarget = { house: 'camara' | 'senado'; id: string };

function officialUrl(value?: string) {
  try {
    const url = new URL(value || '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      /(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname) ? url.href : null;
  } catch { return null; }
}

/** Mounted only while open. Each request is scoped to the active cabinet. */
export function TrackingDialog({ target, onClose }: { target: TrackingTarget; onClose: () => void }) {
  const { accessContext, navigationContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const permissions = navigationContext?.effectivePermissionIds ?? [];
  const allowed = Boolean(tenantId && permissions.includes('legislativo.proposicoes.read'));
  const canMonitor = permissions.includes('legislativo.monitores.manage') && navigationContext?.destinationIds.includes('legislative.monitors');
  const canDraft = permissions.includes('legislativo.minutas.write') && navigationContext?.destinationIds.includes('legislative.drafts');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [result, setResult] = useState<LegislativeTrackingResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setResult(null); setError(''); setLoading(true);
    if (!allowed) {
      setError('Acesso à tramitação indisponível para este perfil.');
      setLoading(false);
      return;
    }
    requestResearch(propositionDetailRequest(tenantId, target)).then((data: LegislativeTrackingResult) => {
      if (!cancelled) {
        if (!data?.proposition || data.proposition.id !== target.id || data.proposition.house !== target.house ||
          !Array.isArray(data.movements) || !Array.isArray(data.evidence)) throw Error('Resposta de tramitação inválida.');
        setResult(data);
      }
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar a tramitação.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [allowed, tenantId, target.house, target.id, revision]);

  const item = result?.proposition;
  return <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="tracking-dialog-title"
    onCancel={event => { event.preventDefault(); closeRef.current(); }}
    onClick={event => { if (event.target === event.currentTarget) closeRef.current(); }}>
    <div className={styles.inner}>
      <header className={styles.header}>
        <div><p>Produção legislativa</p><h2 id="tracking-dialog-title">Tramitação da proposição</h2></div>
        <button type="button" aria-label="Fechar tramitação" onClick={onClose} autoFocus><X size={20} /></button>
      </header>
      <div className={styles.body} aria-busy={loading}>
        {loading && <LoadingIndicator compact>Lendo registros oficiais da proposição…</LoadingIndicator>}
        {error && <div role="alert" className={styles.notice}>{error} {allowed && <button type="button" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button>}</div>}
        {item && result && allowed && <>
          <div className={styles.intro}>
            <p className={styles.identifier}>{item.title} · ID oficial {item.id}</p>
            <h3>{item.summary || 'Ementa não informada pela fonte.'}</h3>
            <div className={styles.actions}>
              {officialUrl(item.url) && <a href={officialUrl(item.url)!} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={16} />Abrir proposição oficial</a>}
              <button type="button" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} />Atualizar tramitação</button>
              {canMonitor && <Link href={'/monitoramento-legislativo?' + new URLSearchParams({ tema: item.title.slice(0, 100), house: item.house, id: item.id })}><GitBranch size={16} />Monitorar tramitação</Link>}
              {canDraft && <Link href={'/cadastro-proposicao?' + new URLSearchParams({ house: item.house, id: item.id })}><FilePenLine size={16} />Vincular a uma minuta</Link>}
            </div>
          </div>
          <dl className={styles.metadata}>
            <div><dt>Autoria publicada</dt><dd>{item.authors?.join(' · ') || 'Não informada'}</dd></div>
            <div><dt>Situação atual publicada</dt><dd>{item.status || 'Não informada'}</dd></div>
            <div><dt>Última etapa publicada</dt><dd>{item.lastMovement || 'Não informada'}</dd></div>
            <div><dt>Órgão · Apresentação</dt><dd>{item.organ || 'Não informado'}{item.presentedOn ? ' · ' + sourceDateLabel(item.presentedOn) : ''}</dd></div>
          </dl>
          <InterestButton key={item.house + ':' + item.id} target={target} />
          <section className={styles.timeline}>
            <h3>Linha do tempo da tramitação</h3>
            {result.status === 'partial' && <p className={styles.notice}>Cobertura parcial da fonte. Confira os registros de origem.</p>}
            {result.warnings?.map(warning => <p key={warning} className={styles.notice}>{warning}</p>)}
            {result.movements.length ? <PaginatedList key={item.id + result.checkedAt} items={result.movements} label="Páginas de movimentações">{moves =>
              <ol>{moves.map(move => <li key={move.id}>
                <div><time dateTime={move.date}>{move.date ? sourceDateLabel(move.date) : 'Data não informada'}</time><strong>{move.organ || 'Órgão não informado'}</strong></div>
                <p>{move.description}</p>
                {move.situation && <p>Situação informada: {move.situation}</p>}
                {officialUrl(move.sourceUrl) && <a href={officialUrl(move.sourceUrl)!} target="_blank" rel="noopener noreferrer">Registro de origem</a>}
              </li>)}</ol>
            }</PaginatedList> : <p>Nenhuma movimentação recuperada nesta consulta. Isso não comprova ausência de tramitação.</p>}
          </section>
          <details className={styles.evidence}>
            <summary>Fontes e evidências da consulta</summary>
            <PaginatedList key={item.id + result.checkedAt} items={result.evidence} label="Páginas de evidências">{sources =>
              <ul>{sources.map(source => <li key={source.sourceUrl}>
                {officialUrl(source.sourceUrl) && <a href={officialUrl(source.sourceUrl)!} target="_blank" rel="noopener noreferrer">{source.sourceUrl}</a>}
                <span>Capturado em {new Date(source.capturedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · SHA-256: {source.contentSha256}</span>
              </li>)}</ul>
            }</PaginatedList>
          </details>
        </>}
      </div>
    </div>
  </dialog>;
}

export function TrackingButton({ target, className, children }: {
  target: TrackingTarget; className?: string; children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{children || 'Ver tramitação'}</button>
    {open && <TrackingDialog target={target} onClose={() => setOpen(false)} />}
  </>;
}
