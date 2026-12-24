"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel, Badge } from "@/components/ui/SpatialPrimitives";
import { SpatialButton, SpatialField, SpatialInput, SpatialSelect, SpatialSwitch, SpatialTextarea } from "@/design-system";
import { generateOperationId, mapReasonToPtBr, normalizeCallableError } from "@/lib/backend/callables";
import { legislative } from "./legislative-client";
import { useLegislativePage } from "./use-legislative-page";
import { legislativeAccessDenied, legislativePageOptions, monitorDetailOptions, monitorSourcesOptions, type Monitor } from "./legislative-query-options";
import { ServerPagination } from "./ServerPagination";
import { PaginatedList } from "./PaginatedList";
import { LegislativeMonitorList, LegislativeAlertList } from "./LegislativeMonitorLists";
import { OfficialSourceMultiselect } from "./OfficialSourceMultiselect";
import styles from "./monitor.module.css";

type Recipient = { id: string; name: string; phoneHint: string };
type MonitorEvent = {
  id: string;
  kind: string;
  topic: string;
  createdAt: string;
  record: { id?: string; source?: string; title: string; summary: string; status: string; url: string };
  deliveries?: Array<{ recipientHint: string; status: string; message?: string }>;
};
type Command = { action: string; payload: Record<string, unknown> };
const deliveryLabels: Record<string, string> = {
  not_queued: "Não enfileirado",
  queued: "Na fila",
  processing: "Processando",
  sending: "Enviando",
  accepted: "Aceito pelo provedor",
  sent: "Enviado",
  delivered: "Entregue",
  read: "Lido",
  failed: "Falhou",
  cancelled: "Cancelado",
  blocked_configuration: "Configuração pendente",
  delivery_unknown: "Resultado de entrega incerto",
};
const empty = (): Monitor => ({
  id: "",
  topic: "",
  enabled: false,
  revision: 0,
  whatsappContactIds: [],
  sourceIds: ["camara", "senado"],
  terms: [],
  lookbackDays: 7,
});
function MonitorEvents({ monitorId, onNews }: { monitorId: string; onNews: (topic: string) => void }) {
  const events = useLegislativePage<MonitorEvent>("listMonitorEvents", { monitorId });
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  return (
    <div className={styles.events}>
      {events.isPending ? (
        <p role="status">Carregando novidades…</p>
      ) : events.isError ? (
        <div>
          <p role="alert">{events.error.message}</p>
          <SpatialButton variant="outline"
            className="legislative-button"
            type="button"
            onClick={() => void events.refetch()}
          >
            Tentar novamente
          </SpatialButton>
        </div>
      ) : !events.data?.items.length ? (
        <p className="mt-4">
          Nenhuma novidade registrada. A primeira consulta completa estabelece a linha de base.
        </p>
      ) : (
        <ul className={styles.eventList}>
          {events.data.items.map((item) => {
            let url: string | null = null;
            try {
              const parsed = new URL(item.record.url);
              if (
                parsed.protocol === "https:" &&
                /(?:^|\.)(?:gov|leg)\.br$/i.test(parsed.hostname) &&
                !parsed.username &&
                !parsed.password &&
                !parsed.port
              )
                url = parsed.href;
            } catch {
              /* An invalid historical URL remains plain text. */
            }
            const camaraUrlId = url?.match(/^https:\/\/www\.camara\.leg\.br\/propostas-legislativas\/(\d{1,18})\/?$/)?.[1];
            const officialId = item.record.id?.match(/^(?:camara|senado)-(\d{1,18})$/)?.[1] ?? camaraUrlId;
            const officialHouse = item.record.source === "camara" || item.record.source === "senado" ? item.record.source : camaraUrlId ? "camara" : null;
            const productionRoute = officialId && officialHouse
              ? `/pesquisa-legislativa?${new URLSearchParams({ house: officialHouse, id: officialId })}` : null;
            return (
              <li key={item.id} className={styles.eventCard}>
                <div className={styles.eventMeta}>
                <Badge tone="primary">
                  {item.kind === "new" ? "Novo registro" : "Registro alterado"}
                </Badge>
                {item.record.id && item.record.id.length < 30 ? <code>{item.record.id}</code> : camaraUrlId && <code>Câmara · {camaraUrlId}</code>}
                <time className="text-label-sm tabular-nums" dateTime={item.createdAt}>
                  Identificado em {new Date(item.createdAt).toLocaleString("pt-BR")}
                </time>
                </div>
                <h3 className="font-headline text-title-md">{item.record.title}</h3>
                <div className={styles.eventDetails} data-expanded={expandedEventId === item.id}>
                <p className="text-body-sm">{item.record.summary}</p>
                <p className="text-body-sm">{item.record.status}</p>
                {!!item.deliveries?.length && (
                  <div>
                    <h4 className="text-label-sm font-semibold">Entrega por WhatsApp</h4>
                    <PaginatedList items={item.deliveries} label={"Páginas de entregas de " + item.record.title}>
                      {(rows) => <ul className="mt-2 space-y-2">{rows.map((delivery, index) => <li key={index} className="text-body-sm">{delivery.recipientHint} · {deliveryLabels[delivery.status] || "Estado indisponível"}</li>)}</ul>}
                    </PaginatedList>
                  </div>
                )}
                </div>
                <SpatialButton variant="outline" type="button" className={styles.mobileDetailsToggle} aria-expanded={expandedEventId === item.id} onClick={() => setExpandedEventId(expandedEventId === item.id ? null : item.id)}>Detalhes e entregas</SpatialButton>
                <div className={styles.eventActions}>
                  <SpatialButton variant="outline" type="button" onClick={() => onNews(item.topic)}>Ver notícias deste tema</SpatialButton>
                  <div>{url && <a className={styles.sourceLink} href={url} target="_blank" rel="noreferrer">Link oficial ↗</a>}{productionRoute && <Link href={productionRoute}>Abrir em Produção</Link>}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ServerPagination
        label="Páginas de novidades legislativas"
        page={events.page}
        hasMore={Boolean(events.data?.nextAfterId)}
        busy={events.isFetching}
        previous={events.previous}
        next={events.next}
      />
    </div>
  );
}

export function LegislativeMonitors({initialTopic = "", onNews}: {initialTopic?: string; onNews: (topic: string) => void}) {
  const params = useSearchParams();
  const house = params.get('house'), propositionId = params.get('id');
  const initialProposition: Monitor['proposition'] = (house === 'camara' || house === 'senado') && /^[1-9]\d{0,17}$/.test(propositionId || '') ? { house, id: propositionId! } : null;
  const { user, accessContext, refreshSessionContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const client = useQueryClient();
  const [blocked, setBlocked] = useState(false);
  const recipients = useLegislativePage<Recipient>("listMonitorRecipients", {}, !blocked);
  const sources = useQuery({ ...monitorSourcesOptions(user?.uid, tenantId), enabled: !blocked && Boolean(tenantId) });
  const blockAccess = useCallback(() => {
    setBlocked(true);
    const queryKey = ["legislative", user?.uid, tenantId];
    void client.cancelQueries({ queryKey });
    client.removeQueries({ queryKey });
    void refreshSessionContext();
  }, [client, user?.uid, tenantId, refreshSessionContext]);
  const accessDenied = legislativeAccessDenied(sources.error) || legislativeAccessDenied(recipients.error);
  useEffect(() => {
    if (accessDenied && !blocked) blockAccess();
  }, [accessDenied, blocked, blockAccess]);
  const [monitor, setMonitor] = useState<Monitor>(() => ({
    ...empty(),
    topic: initialTopic,
    terms: initialTopic ? [initialTopic] : [],
    proposition: initialProposition,
  }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Command | null>(null);
  const [error, setError] = useState("");
  const [refreshId, setRefreshId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [mobileEditing, setMobileEditing] = useState(true);
  function prepareMonitor(id: string, revision: number) {
    if (blocked || busy || pending || !tenantId) return;
    const options = monitorDetailOptions(user?.uid, tenantId, id);
    const cached = client.getQueryData<Monitor>(options.queryKey);
    void client.fetchQuery({ ...options, staleTime: cached && cached.revision !== revision ? 0 : options.staleTime })
      .catch(cause => { if (legislativeAccessDenied(cause)) blockAccess(); });
  }

  const open = useCallback(async (id: string, revision?: number, force = false) => {
    if (blocked || !tenantId) return;
    setBusy(true);
    setError("");
    setRefreshId(null);
    setNotice("");
    const options = monitorDetailOptions(user?.uid, tenantId, id);
    const cached = client.getQueryData<Monitor>(options.queryKey);
    // Events are authorized separately and start only after the user selects a monitor.
    void client.prefetchQuery(legislativePageOptions<MonitorEvent>(user?.uid, tenantId, "listMonitorEvents", { monitorId: id }));
    try {
      const refresh = force || (cached && revision !== undefined && cached.revision !== revision);
      setMonitor(await client.fetchQuery({ ...options, staleTime: refresh ? 0 : options.staleTime }));
      setSelectedId(id);
      setMobileEditing(false);
    } catch (cause) {
      if (legislativeAccessDenied(cause)) blockAccess();
      else {
        setRefreshId(id);
        setError(normalizeCallableError(cause).message);
      }
    } finally {
      setBusy(false);
    }
  }, [blocked, client, user?.uid, tenantId, blockAccess]);
  const requestedMonitor = params.get("monitor");
  useEffect(() => {
    if (tenantId && requestedMonitor && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestedMonitor)) {
      void open(requestedMonitor);
    }
  }, [tenantId, requestedMonitor, open]);
  async function perform(action: "saveMonitor" | "runMonitor") {
    if (busy) return;
    if (!pending && action === "saveMonitor") {
      const terms = (monitor.terms ?? []).map(term => term.trim()).filter(Boolean);
      if (monitor.topic.trim().length < 3 || monitor.topic.trim().length > 150) {
        setError("Informe um tema entre 3 e 150 caracteres.");
        return;
      }
      if (!monitor.proposition && (!(monitor.sourceIds ?? ["camara", "senado"]).length ||
        terms.length > 50 || (terms.length ? terms : [monitor.topic.trim()]).some(term => term.length > 100 || /[\u0000-\u001f\u007f]/u.test(term)))) {
        setError("Selecione ao menos uma fonte e informe até 50 expressões de até 100 caracteres. Para temas maiores, informe palavras-chave.");
        return;
      }
      if (monitor.proposition && !/^[1-9]\d{0,17}$/.test(monitor.proposition.id)) {
        setError("Informe um ID oficial de proposição válido.");
        return;
      }
    }
    const next = pending ?? {
      action,
      payload: {
        monitorId: monitor.id || generateOperationId(),
        operationId: generateOperationId(),
        expectedRevision: monitor.revision,
        ...(action === "saveMonitor"
          ? {
              topic: monitor.topic.trim(),
              proposition: monitor.proposition ?? null,
              enabled: monitor.enabled,
              whatsappContactIds: monitor.whatsappContactIds,
              ...(!monitor.proposition ? {sourceIds: monitor.sourceIds ?? ["camara", "senado"],
              terms: monitor.terms?.filter((term) => term.trim()).length
                ? monitor.terms.map((term) => term.trim()).filter(Boolean)
                : [monitor.topic.trim()],
              lookbackDays: monitor.lookbackDays ?? 7} : {}),
            }
          : {}),
      },
    };
    setPending(next);
    setBusy(true);
    setError("");
    setRefreshId(null);
    setNotice("");
    try {
      const receipt = await legislative<{
        status: string;
        resourceId: string;
        revision: number;
        events?: number;
      }>(next.action, next.payload);
      if (receipt.status === "failed") {
        setPending(null);
        setError("A consulta anterior falhou. Confira as fontes e inicie uma nova consulta.");
        return;
      }
      if (!["completed", "partial"].includes(receipt.status))
        throw Error("A operação ainda não foi concluída.");
      // A completed receipt confirms the write even if the subsequent read fails.
      if (next.action === "saveMonitor") {
        setMonitor(current => ({ ...current, id: receipt.resourceId, revision: receipt.revision, schedule: undefined }));
      }
      setSelectedId(receipt.resourceId);
      setMobileEditing(false);
      setPending(null);
      setNotice(
        next.action === "saveMonitor"
          ? "Configuração do monitor salva."
          : receipt.status === "partial"
            ? "Consulta encerrada com cobertura parcial. Confira as fontes."
            : "Consulta concluída. " + (receipt.events ?? 0) + " novidade(s) registrada(s).",
      );
      const detailOptions = monitorDetailOptions(user?.uid, tenantId, receipt.resourceId);
      await client.cancelQueries({ queryKey: detailOptions.queryKey });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["legislative", user?.uid, tenantId] }),
        client.invalidateQueries({ queryKey: ["alerts", user?.uid] }),
      ]);
      try {
        const saved = await client.fetchQuery({ ...detailOptions, staleTime: 0 });
        setMonitor(saved);
      } catch (cause) {
        if (legislativeAccessDenied(cause)) { blockAccess(); return; }
        setRefreshId(receipt.resourceId);
        setError("A operação foi confirmada, mas não foi possível atualizar os detalhes. Abra o tema salvo para recarregá-los.");
      }
    } catch (cause) {
      const normalized = normalizeCallableError(cause);
      const collecting = next.action === "runMonitor" && normalized.code === "aborted" && !normalized.reason;
      if (!normalized.isUncertain && !collecting) setPending(null);
      setError(
        normalized.isUncertain
          ? "Resultado ainda não confirmado. Use Confirmar operação para conciliar a mesma solicitação."
          : mapReasonToPtBr(normalized.reason, normalized.message),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.page} data-saved={Boolean(monitor.id)} data-mobile-editing={mobileEditing}>
      <div className={styles.toolbar}>
        <SpatialButton variant="outline" size="sm" disabled={busy} onClick={() => { void client.invalidateQueries({ queryKey: ["legislative", user?.uid, tenantId] }); void client.invalidateQueries({ queryKey: ["alerts", user?.uid] }); }}>Atualizar avisos</SpatialButton>
        <SpatialButton variant="outline" size="sm" disabled={busy || Boolean(pending) || !monitor.id || !monitor.enabled} onClick={() => void perform("runMonitor")}>Consultar novidades agora</SpatialButton>
        <SpatialButton size="sm" disabled={busy || Boolean(pending)} onClick={() => { setMonitor(empty()); setSelectedId(null); setMobileEditing(true); setError(""); setNotice(""); }}>Novo tema</SpatialButton>
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {error && <div role="alert" className={styles.error}><p>{error}</p>{refreshId && <SpatialButton variant="outline" size="sm" disabled={busy} onClick={() => void open(refreshId)}>Recarregar detalhes</SpatialButton>}</div>}
      </div>
      {monitor.id && (
        <section className={styles.mobileSummary} aria-label="Resumo do tema acompanhado">
          <div>
            <SpatialButton variant="outline" type="button" className={styles.topicEdit} title="Editar configuração" aria-label="Editar configuração do tema" onClick={() => setMobileEditing(true)}>{monitor.topic}</SpatialButton>
            <span>{(monitor.sourceIds ?? ["camara", "senado"]).length}/{sources.data?.details.length ?? "…"} fontes</span>
          </div>
          <p>
            {monitor.schedule?.nextRunAt
              ? `Próx. execução: ${new Date(monitor.schedule.nextRunAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
              : monitor.enabled ? "Agenda aguardando configuração" : "Agenda desativada"}
            {" · WhatsApp: "}{monitor.whatsappContactIds.length} destinatário(s)
          </p>
          <SpatialButton disabled={busy || Boolean(pending) || !monitor.enabled} onClick={() => void perform("runMonitor")}>Consultar novidades agora</SpatialButton>
        </section>
      )}
      <div className={styles.columns}>
      <GlassPanel className={`${styles.editor} legislative-monitor-editor space-y-4`}>
        <div className={styles.editorHeading}>
        <h2 className="font-headline text-headline-md">
          {monitor.id ? "Configurar tema acompanhado" : "Novo tema acompanhado"}
        </h2>
        </div>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void perform("saveMonitor");
          }}
        >
          <fieldset disabled={busy || Boolean(pending)}>
            <label className="grid gap-2 text-label-sm">Tipo de acompanhamento
              <SpatialSelect value={monitor.proposition ? 'proposition' : 'topic'} onChange={event => setMonitor({ ...monitor, proposition: event.target.value === 'proposition' ? { house: 'camara', id: '' } : null })}>
                <option value="topic">Tema e palavras-chave</option><option value="proposition">Tramitação de uma proposição</option>
              </SpatialSelect>
            </label>
            {monitor.proposition && <div className={styles.scheduleControls}>
              <label>Casa legislativa<SpatialSelect value={monitor.proposition.house} onChange={event => setMonitor({ ...monitor, proposition: { ...monitor.proposition!, house: event.target.value as 'camara' | 'senado' } })}><option value="camara">Câmara</option><option value="senado">Senado</option></SpatialSelect></label>
              <label className="grid gap-1 text-label-sm text-light-on-surface-variant">ID oficial da proposição<SpatialInput required pattern="[1-9][0-9]{0,17}" value={monitor.proposition.id} onChange={event => setMonitor({ ...monitor, proposition: { ...monitor.proposition!, id: event.target.value } })} /></label>
            </div>}
            <SpatialField label="Tema do monitor" help={undefined}>
              {({ id, describedBy }) => <SpatialInput
                id={id} aria-describedby={describedBy}
                value={monitor.topic}
                required
                minLength={3}
                maxLength={150}
                onChange={(event) => setMonitor({ ...monitor, topic: event.target.value })}
              />}
            </SpatialField>
            {!monitor.proposition && <label className="grid gap-2 text-label-sm">
              Palavras-chave e expressões
              <SpatialTextarea
                value={monitor.terms?.join(";") ?? ""}
                placeholder="Use ponto e vírgula para separar. Em branco, usa o tema."
                onChange={(event) =>
                  setMonitor({ ...monitor, terms: event.target.value.split(";") })
                }
              />
            </label>}
            {!monitor.proposition && <div className={`${styles.sources} space-y-3 rounded-md border border-light-outline-variant p-4 dark:border-dark-outline-variant`}>
              <h3 className="text-title-md">Fontes ({(monitor.sourceIds ?? ["camara", "senado"]).length} de {sources.data?.details.length ?? "…"} selecionadas)</h3>
              <p className="text-body-sm">
                A disponibilidade e a cobertura por fonte são informadas a cada execução.
              </p>
              {sources.isPending ? (
                <p role="status">Carregando fontes…</p>
              ) : sources.isError ? (
                <div>
                  <p role="alert">Não foi possível conferir as fontes.</p>
                  <SpatialButton variant="outline"
                    className="legislative-button"
                    type="button"
                    onClick={() => void sources.refetch()}
                  >
                    Recarregar fontes
                  </SpatialButton>
                </div>
              ) : (
                <OfficialSourceMultiselect
                  options={sources.data?.details ?? []}
                  value={monitor.sourceIds ?? ["camara", "senado"]}
                  onChange={(sourceIds) => setMonitor({ ...monitor, sourceIds })}
                  disabled={busy || Boolean(pending) || sources.isPending || sources.isError}
                />
              )}
              <div className="flex flex-wrap items-center gap-3 text-label-sm">
                <span>{(monitor.sourceIds ?? ["camara", "senado"]).length} selecionada(s)</span>
                <SpatialButton variant="ghost"
                  type="button"
                  className="underline"
                  disabled={!sources.data}
                  onClick={() =>
                    setMonitor({
                      ...monitor,
                      sourceIds: sources.data!.details.map((source) => source.id),
                    })
                  }
                >
                  Selecionar todas
                </SpatialButton>
                <SpatialButton variant="ghost"
                  type="button"
                  className="underline"
                  onClick={() => setMonitor({ ...monitor, sourceIds: [] })}
                >
                  Limpar fontes
                </SpatialButton>
              </div>
            </div>}
            <div className={styles.scheduleControls}>
            {!monitor.proposition && <label className="grid gap-2 text-label-sm">
              Período de cada coleta
              <SpatialSelect
                value={monitor.lookbackDays ?? 7}
                onChange={(event) =>
                  setMonitor({ ...monitor, lookbackDays: Number(event.target.value) })
                }
              >
                {[1, 3, 7, 15, 32].map((days) => (
                  <option key={days} value={days}>
                    Últimos {days} dia(s)
                  </option>
                ))}
              </SpatialSelect>
            </label>}
            <SpatialSwitch label="Recorrência ativa"
                checked={monitor.enabled}
                onChange={(event) => setMonitor({ ...monitor, enabled: event.target.checked })}
              />
            </div>
            <div className={`${styles.recipients} space-y-3 rounded-md border border-light-outline-variant p-4 dark:border-dark-outline-variant`}>
              <h3 className="text-title-md">Destinatários WhatsApp</h3>
              <p className="text-body-sm">
                Selecione contatos com consentimento e acesso à produção legislativa. O envio usa o
                template de Comunicação configurado na integração WhatsApp.
              </p>
              {recipients.isPending ? (
                <p role="status">Carregando destinatários…</p>
              ) : recipients.isError ? (
                <div>
                  <p role="alert">Não foi possível conferir os destinatários.</p>
                  <SpatialButton variant="outline"
                    className="legislative-button"
                    type="button"
                    onClick={() => void recipients.refetch()}
                  >
                    Tentar novamente
                  </SpatialButton>
                </div>
              ) : (
                <ul className="space-y-2">
                  {recipients.data?.items.map((item) => (
                    <li key={item.id}>
                      <label className="flex min-h-11 items-center gap-2 text-body-sm">
                        <input
                          type="checkbox"
                          checked={monitor.whatsappContactIds.includes(item.id)}
                          disabled={
                            monitor.whatsappContactIds.length >= 20 &&
                            !monitor.whatsappContactIds.includes(item.id)
                          }
                          onChange={(event) =>
                            setMonitor({
                              ...monitor,
                              whatsappContactIds: event.target.checked
                                ? [...monitor.whatsappContactIds, item.id]
                                : monitor.whatsappContactIds.filter((id) => id !== item.id),
                            })
                          }
                        />
                        {item.name} · {item.phoneHint}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {!recipients.isPending && !recipients.isError && !recipients.data?.items.length && (
                <p className="text-body-sm">
                  Nenhum contato elegível nesta página. Confira o cadastro e o consentimento na
                  integração WhatsApp.
                </p>
              )}
              <ServerPagination
                label="Páginas de destinatários WhatsApp"
                page={recipients.page}
                hasMore={Boolean(recipients.data?.nextAfterId)}
                busy={recipients.isFetching}
                previous={recipients.previous}
                next={recipients.next}
              />
              <div className="flex flex-wrap gap-3 text-label-sm">
                <span>{monitor.whatsappContactIds.length} selecionado(s)</span>
                <SpatialButton variant="ghost"
                  className="underline"
                  type="button"
                  onClick={() => setMonitor({ ...monitor, whatsappContactIds: [] })}
                >
                  Limpar destinatários
                </SpatialButton>
              </div>
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <SpatialButton className={styles.save} disabled={busy} type="submit">
              {busy ? "Processando…" : pending ? "Confirmar operação" : "Salvar configuração"}
            </SpatialButton>
          </div>
        </form>
      </GlassPanel>
      <div className={styles.right}>
        <LegislativeMonitorList selectedId={selectedId} disabled={busy || Boolean(pending)} open={open} prepare={prepareMonitor} onAccessDenied={blockAccess} />
        <LegislativeAlertList />
        <div className={styles.agenda}>
          <strong>SITUAÇÃO DA AGENDA</strong>
          <p>{monitor.schedule?.state === "scheduled" ? "Ativa" : monitor.enabled ? "Aguardando configuração" : "Desativada"}{monitor.schedule?.nextRunAt ? ` · Próxima execução: ${new Date(monitor.schedule.nextRunAt).toLocaleString("pt-BR")}` : ""}</p>
          {monitor.schedule?.jobStatus && <p>Última execução: {({ queued: "na fila", processing: "em processamento", completed: "concluída", partial: "parcial", failed: "com falha", cancelled: "cancelada" } as Record<string, string>)[monitor.schedule.jobStatus] || "estado indisponível"}</p>}
          <div className={styles.coverage}>{monitor.lastSources?.map(source => <span key={source.source} data-status={source.status} title={source.message}>{sources.data?.details.find(item => item.id === source.source)?.label ?? source.source}: {source.status === "ok" ? "OK" : source.status === "error" ? "Indisponível" : "Parcial"}</span>)}</div>
        </div>
        {selectedId ? <MonitorEvents key={selectedId} monitorId={selectedId} onNews={onNews} /> : <div className={styles.events}><h2>Novidades do acompanhamento</h2><p>Selecione um acompanhamento salvo para conferir seus avisos e o estado das entregas.</p></div>}
      </div>
      </div>
      <div className={styles.sourceHealth}><strong>SAÚDE DAS FONTES OFICIAIS</strong><div>{monitor.lastSources?.length ? monitor.lastSources.map(source => <span key={source.source} data-status={source.status}><i aria-hidden="true" />{sources.data?.details.find(item => item.id === source.source)?.label ?? source.source}</span>) : <span>Sem coleta confirmada</span>}</div></div>
    </div>
  );
}
