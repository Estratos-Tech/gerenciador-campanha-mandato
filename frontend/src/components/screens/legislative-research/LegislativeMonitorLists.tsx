"use client";
import { SpatialButton } from "@/design-system";


import { useEffect, useState } from "react";
import Link from "next/link";
import { alertLink, useAlertFeeds, useAlertPages } from "@/lib/backend/alerts";
import { useIntentPrefetch } from "@/components/useIntentPrefetch";
import { useLegislativePage } from "./use-legislative-page";
import { legislativeAccessDenied } from "./legislative-query-options";
import { ServerPagination } from "./ServerPagination";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import styles from "./monitor.module.css";

type MonitorSummary = {
  id: string;
  topic: string;
  enabled: boolean;
  revision: number;
  lastRunAt?: string | null;
};

export function LegislativeMonitorList({ selectedId, disabled, open, prepare, onAccessDenied }: {
  selectedId: string | null;
  disabled: boolean;
  open: (id: string, revision: number) => Promise<void>;
  prepare: (id: string, revision: number) => void;
  onAccessDenied: () => void;
}) {
  const intent = useIntentPrefetch(!disabled);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const monitors = useLegislativePage<MonitorSummary>("listMonitors", filter === "active" ? { enabled: true } : {});
  useEffect(() => {
    if (legislativeAccessDenied(monitors.error)) onAccessDenied();
  }, [monitors.error, onAccessDenied]);
  return (
    <section className={styles.listPanel} aria-labelledby="legislative-monitors-title">
      <div className={styles.listHeading}>
        <h2 id="legislative-monitors-title">Monitores acompanhados</h2>
        <label className={styles.listFilter}>
          Exibir
          <select value={filter} onChange={event => {
            setFilter(event.target.value as "active" | "all");
            monitors.resetPage();
          }}>
            <option value="active">Ativos</option>
            <option value="all">Todos</option>
          </select>
        </label>
      </div>
      {monitors.isPending ? <p role="status">Carregando monitores…</p> : monitors.isError ? (
        <div><p role="alert">{monitors.error.message}</p><SpatialButton variant="outline" type="button" onClick={() => void monitors.refetch()}>Tentar novamente</SpatialButton></div>
      ) : !monitors.data?.items.length ? (
        <p>{filter === "active" ? "Nenhum monitor ativo neste gabinete." : "Nenhum monitor configurado neste gabinete."}</p>
      ) : (
        <ul className={styles.listRows}>
          {monitors.data.items.map(item => (
            <li key={item.id}>
              <SpatialButton variant="outline" type="button" aria-pressed={selectedId === item.id} disabled={disabled} onMouseEnter={() => intent.prepare(() => prepare(item.id, item.revision))} onMouseLeave={intent.cancel} onFocus={() => intent.prepare(() => prepare(item.id, item.revision))} onBlur={intent.cancel} onClick={() => { intent.cancel(); void open(item.id, item.revision); }}>
                <strong>{item.topic}</strong>
                <span>{item.enabled ? "Ativo" : "Desativado"} · Versão {item.revision}</span>
                {item.lastRunAt && <small>Última consulta em {new Date(item.lastRunAt).toLocaleString("pt-BR")}</small>}
              </SpatialButton>
            </li>
          ))}
        </ul>
      )}
      <ServerPagination label="Páginas de monitores" page={monitors.page}
        hasMore={Boolean(monitors.data?.nextAfterId)} busy={monitors.isFetching}
        previous={monitors.previous} next={monitors.next} />
    </section>
  );
}

export function LegislativeAlertList() {
  const data = useAlertFeeds(["legislative"]);
  const pages = useAlertPages(data, ["legislative"]);
  const feed = data.feeds.legislative;
  return (
    <section className={styles.listPanel} aria-labelledby="legislative-alerts-title">
      <div className={styles.listHeading}>
        <h2 id="legislative-alerts-title">Alertas gerados</h2>
        <Link href="/alertas?tipo=legislative">Central de Alertas</Link>
      </div>
      {feed.isError ? (
        <div><p role="alert">{feed.error.message}</p><SpatialButton variant="outline" type="button" onClick={() => void feed.refetch()}>Tentar novamente</SpatialButton></div>
      ) : pages.pending ? <p role="status">Carregando alertas…</p> : !pages.events.length ? (
        <p>Nenhum alerta gerado. Novidades identificadas nas próximas consultas aparecerão aqui.</p>
      ) : (
        <ul className={styles.listRows}>
          {pages.events.map(event => (
            <li key={event.id} className={styles.alertRow}>
              <div><strong>{event.title}</strong><span>{event.read ? "Lido" : "Não lido"}</span></div>
              {event.description && <p>{event.description}</p>}
              {event.at && <time dateTime={event.at}>{new Date(event.at).toLocaleString("pt-BR")}</time>}
              <Link href={alertLink(event)}>Abrir alerta</Link>
            </li>
          ))}
        </ul>
      )}
      {!feed.isError && <SpatialPagination
        label="Páginas de alertas legislativos"
        page={pages.page}
        onPageChange={pages.change}
        previousDisabled={pages.page <= 1}
        nextDisabled={!pages.hasNext}
        pending={pages.pending}
        className={styles.listPagination}
      />}
    </section>
  );
}
