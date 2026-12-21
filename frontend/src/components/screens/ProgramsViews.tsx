"use client";


import { ProgramDetailsDialog, programDetailKey, useProgramDetailOptions } from "./ProgramDetailsDialog";
import {repairProgramPayload} from "@/lib/backend/programs";
import { AlertCard } from "../AlertCenter";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Download, ExternalLink, RefreshCw, Search, X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, CursorCard, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import {
  amendmentsCall,
  amendmentErrorMessage,
  AmendmentCallError,
} from "@/lib/backend/amendments";
import {
  officialProgramUrl,
  programCsv,
  programStatuses,
  type ProgramAlerts,
  type ProgramCatalog,
  type ProgramNotification,
  type TransferProgram,
} from "@/lib/backend/programs";

const control =
  "w-full min-w-0 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-variant p-2 text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary";
const button =
  "inline-flex items-center justify-center gap-2 rounded px-3 py-2 text-label-sm bg-light-surface-variant dark:bg-dark-surface-variant disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary";
const date = (value: string) =>
  value ? value.slice(0, 10).split("-").reverse().join("/") : "Não informada";
const denied = (error: unknown) =>
  error instanceof AmendmentCallError &&
  ["permission-denied", "unauthenticated"].includes(error.code);
const empty = {
  search: "",
  status: "",
  rp: "",
  ministry: "",
  instrument: "",
  eligibility: "",
  geographicScope: "own",
  state: "",
  window: "",
  reading: "",
  start: "",
  end: "",
};
type Filters = typeof empty;
type Selection = { program: TransferProgram; notificationId?: string };

function ErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <GlassPanel className="p-gutter-lg">
      <p role="alert">{amendmentErrorMessage(error)}</p>
      <button className={`${button} mt-3`} onClick={retry}>
        Tentar novamente
      </button>
    </GlassPanel>
  );
}
function Loading() {
  return (
    <GlassPanel className="p-gutter-lg">
      <LoadingIndicator>Consultando programas na fonte oficial…</LoadingIndicator>
    </GlassPanel>
  );
}
function SourceLink({ url, children = "Fonte oficial" }: { url: string; children?: ReactNode }) {
  const href = officialProgramUrl(url);
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 underline text-light-primary dark:text-dark-primary"
    >
      {children}
      <ExternalLink size={14} />
    </a>
  ) : null;
}
function ProgramCard({
  program: original,
  open,
  notice,
  read,
  busy,
}: {
  program: TransferProgram;
  open: () => void;
  notice?: ProgramNotification;
  read?: () => void;
  busy?: boolean;
}) {
  const p=repairProgramPayload(original);
  const client = useQueryClient();
  const { allowed, options, snapshotTimestamp } = useProgramDetailOptions(p);
  const timer = useRef<number | undefined>(undefined);
  function cancelPrefetch() {
    window.clearTimeout(timer.current);
  }
  useEffect(() => cancelPrefetch, [client, allowed, p.sourceId, p.code, p.year, snapshotTimestamp]);
  function prepareDetail() {
    cancelPrefetch();
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (!allowed || !p.sourceId || connection?.saveData ||
        ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")) return;
    timer.current = window.setTimeout(() => {
      if (!document.hidden && !client.isFetching({ queryKey: programDetailKey })) {
        void client.prefetchQuery(options);
      }
    }, 150);
  }
  if (notice) return <AlertCard event={{id:notice.id,origin:"programs",title:repairProgramPayload(notice.title),description:repairProgramPayload(notice.note)+"\n"+p.name,at:notice.createdAt,read:notice.read,program:p}} read={read} busy={busy} open={open}><SourceLink url={p.sourceUrl}/></AlertCard>;
  return (
    <CursorCard className="p-gutter-md min-w-0 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-mono-sm break-all">{p.code}</span>
        <Badge
          tone={p.status === "closing" ? "tertiary" : p.status === "open" ? "secondary" : "neutral"}
        >
          {programStatuses[p.status]}
        </Badge>
      </div>

      <div>
        <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {p.ministry || "Órgão não informado"}
        </p>
        <h3 className="font-headline text-title-md mt-1">{p.name}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge>{p.instrument || "Instrumento não informado"}</Badge>
        <Badge>
          {p.rps.length
            ? `${p.rps.join(" / ")}${/inferid/i.test(p.rpEvidence) ? " · inferido" : ""}`
            : "RP não informado"}
        </Badge>
      </div>
      <p className="text-body-sm">{p.rpEvidence || "Evidência de RP não informada."}</p>
      <dl className="grid grid-cols-2 gap-3 text-body-sm">
        <div>
          <dt>Janela</dt>
          <dd className="font-semibold">{p.windowLabel || "Não informada"}</dd>
        </div>
        <div>
          <dt>Prazo</dt>
          <dd className="font-semibold tabular-nums">
            {p.daysToDeadline === null ? "Não informado" : `${p.daysToDeadline} dia(s)`}
          </dd>
        </div>
        <div>
          <dt>Início</dt>
          <dd className="tabular-nums">{date(p.startDate)}</dd>
        </div>
        <div>
          <dt>Encerramento</dt>
          <dd className="tabular-nums">{date(p.endDate)}</dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-light-outline-variant dark:border-dark-outline-variant pt-3">
        <button className={button} onMouseEnter={prepareDetail} onMouseLeave={cancelPrefetch} onFocus={prepareDetail} onBlur={cancelPrefetch} onClick={() => { cancelPrefetch(); open(); }}>
          Ver detalhes
        </button>
        <SourceLink url={p.sourceUrl} />

      </div>
    </CursorCard>
  );
}

function DetailDialog({selection,close}:{selection:Selection;tenantId:string;close:()=>void}){
 return <ProgramDetailsDialog program={selection.program} notificationId={selection.notificationId} close={close}/>;
}

export function ConsultaProgramasView() {
  return <ProgramsEntry mode="catalog" />;
}
export function AlertasProgramasView() {
  return <ProgramsEntry mode="alerts" />;
}
function ProgramsEntry({ mode }: { mode: "catalog" | "alerts" }) {
  const { user, accessContext, navigationContext, fiscalYear, sessionRevoked } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  if (
    !user ||
    !tenantId ||
    sessionRevoked ||
    !navigationContext?.effectivePermissionIds.includes("orcamento.emendas.read")
  )
    return (
      <GlassPanel className="p-gutter-lg">
        <p role="alert">Acesso a Programas não autorizado.</p>
      </GlassPanel>
    );
  return (
    <ProgramsWorkspace
      key={`${user.uid}:${tenantId}:${fiscalYear}:${mode}`}
      mode={mode}
      tenantId={tenantId}
      year={Number(fiscalYear)}
    />
  );
}
function ProgramsWorkspace({
  mode,
  tenantId,
  year,
}: {
  mode: "catalog" | "alerts";
  tenantId: string;
  year: number;
}) {
  const { navigationContext, snapshotTimestamp } = useMandato();
  const client = useQueryClient();
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [page, setPage] = useState(1);
  const [baselinePage, setBaselinePage] = useState(1);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [rules, setRules] = useState(false);
  const [blocked, setBlocked] = useState<unknown>(null);
  const alertsMode = mode === "alerts";
  const currentYear = new Date().getFullYear();
  const historyUnavailable = alertsMode && year !== currentYear;
  const canRead = navigationContext?.effectivePermissionIds.includes("orcamento.alertas.mark_read");
  const scope = ["programs", mode, year, filters, page, snapshotTimestamp];
  const catalog = useQuery({
    queryKey: scope,
    enabled: !alertsMode && !blocked,
    staleTime: 5 * 60_000,
    queryFn: () =>
      amendmentsCall<ProgramCatalog>(tenantId, "programs", {
        filter: {
          year,
          page,
          search: filters.search,
          statuses: filters.status ? [filters.status] : [],
          rps: filters.rp ? [filters.rp] : [],
          ministries: filters.ministry ? [filters.ministry] : [],
          instruments: filters.instrument ? [filters.instrument] : [],
          eligibilities: filters.eligibility ? [filters.eligibility] : [],
          geographicScope: filters.geographicScope,
          ...(filters.geographicScope === "selected" ? { states: [filters.state] } : {}),
        },
      }),
  });
  const alerts = useQuery({
    queryKey: ["programs", "alerts", year, filters.start, filters.end, snapshotTimestamp],
    enabled: alertsMode && !historyUnavailable && !blocked,
    staleTime: 60_000,
    queryFn: () =>
      amendmentsCall<ProgramAlerts>(tenantId, "programAlerts", {
        periodStart: filters.start,
        periodEnd: filters.end,
      }),
  });
  const mark = useMutation({
    mutationFn: (id: string) =>
      amendmentsCall(tenantId, "markNotificationRead", { kind: "programs", id }),
    onSuccess: (_, id) => {
      void client.invalidateQueries({queryKey:["alerts"]});
      client.setQueriesData<ProgramAlerts>({ queryKey: ["programs", "alerts"] }, (old) =>
        old
          ? {
              ...old,
              programNotifications: old.programNotifications.map((n) =>
                n.id === id ? { ...n, read: true } : n,
              ),
            }
          : old,
      );
    },
    onError: (error) => {
      if (denied(error)) {
        setBlocked(error);
        client.removeQueries({ queryKey: ["programs"] });
      }
    },
  });
  const query = alertsMode ? alerts : catalog;
  useEffect(() => {
    if (!denied(query.error)) return;
    setBlocked(query.error);
    void client.cancelQueries({ queryKey: ["programs"] });
    client.removeQueries({ queryKey: ["programs"] });
  }, [query.error, client]);
  const error = blocked || query.error;
  const sourceRows =
    query.isError || blocked
      ? []
      : alertsMode
        ? alerts.data?.programs || []
        : catalog.data?.rows || [];
  const matches = (p: TransferProgram) =>
    (!filters.window || p.windowKind === filters.window) &&
    (!filters.search ||
      `${p.code} ${p.name} ${p.ministry}`
        .toLocaleLowerCase("pt-BR")
        .includes(filters.search.toLocaleLowerCase("pt-BR"))) &&
    (!filters.status || p.status === filters.status) &&
    (!filters.rp || p.rps.includes(filters.rp)) &&
    (!filters.ministry || p.ministry === filters.ministry) &&
    (!filters.instrument || p.instrument === filters.instrument) &&
    (!filters.eligibility || p.eligibilities.includes(filters.eligibility));
  const rows = sourceRows.filter((p) =>
    alertsMode ? matches(p) : !filters.window || p.windowKind === filters.window,
  );
  const notices = (alerts.data?.programNotifications || [])
    .filter(
      (n) =>
        matches(n.program) && (!filters.reading || (filters.reading === "read" ? n.read : !n.read)),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const facets = alertsMode || query.isError || blocked ? null : catalog.data?.facets;
  const options = (field: "ministries" | "instruments" | "eligibilities" | "rps") =>
    facets?.[field] ||
    [
      ...new Set(
        sourceRows.flatMap((p) =>
          field === "ministries"
            ? [p.ministry]
            : field === "instruments"
              ? [p.instrument]
              : p[field],
        ),
      ),
    ]
      .filter(Boolean)
      .sort();
  function select(
    label: string,
    field: keyof Filters,
    values: string[],
    labels?: Record<string, string>,
  ) {
    return (
      <label className="min-w-0 text-label-sm">
        {label}
        <select
          aria-label={label}
          className={`${control} mt-1`}
          value={draft[field]}
          onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
        >
          <option value="">Todos</option>
          {values.map((v) => (
            <option key={v} value={v}>
              {labels?.[v] || v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function download() {
    const blob = new Blob(
      [programCsv(alertsMode ? rows.slice((baselinePage - 1) * 20, baselinePage * 20) : rows)],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `programas-${year}-pagina-${alertsMode ? baselinePage : page}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const metricRows = alertsMode ? rows.slice((baselinePage - 1) * 20, baselinePage * 20) : rows;
  const contentAvailable = !error && !historyUnavailable && query.isSuccess;
  return (
    <div className="flex min-w-0 flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Programas e convênios · Transferegov"
        title={alertsMode ? "Alertas de Programas" : "Consulta de Programas"}
        description={
          alertsMode
            ? "Novas janelas e alterações publicadas, com leitura individual dos eventos do gabinete."
            : "Consulte programas ministeriais, instrumentos e janelas de propostas publicadas."
        }
        actions={
          <>
            <Link
              className={button}
              href={alertsMode ? "/consulta-programas" : "/alertas-programas"}
            >
              {alertsMode ? (
                "Consultar catálogo"
              ) : (
                <>
                  <Bell size={16} />
                  Alertas de programas
                </>
              )}
            </Link>
            <button
              className={button}
              disabled={historyUnavailable || query.isFetching}
              onClick={() => {
                setBlocked(null);
                client.removeQueries({ queryKey: programDetailKey });
                void query.refetch();
              }}
            >
              <RefreshCw size={16} />
              Atualizar
            </button>
            <button className={button} onClick={() => setRules(!rules)} aria-expanded={rules}>
              Regras de alerta
            </button>
          </>
        }
      />
      {rules && (
        <GlassPanel className="p-gutter-md text-body-sm">
          <p>
            A primeira coleta forma a baseline do exercício corrente e da UF do gabinete, sem
            notificações retroativas. Abrir Alertas pode atualizar essa coleta. O período filtra a
            sobreposição das janelas e não altera o monitoramento.
          </p>
          <p className="mt-2">
            Abrir detalhes não marca leitura. A entrega por e-mail ou WhatsApp depende das
            preferências e dos serviços de envio; esta tela não ativa assinaturas nem confirma
            recebimento.
          </p>
        </GlassPanel>
      )}
      {!historyUnavailable && (
        <GlassPanel className="p-gutter-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFilters({ ...draft });
              setPage(1);
              setBaselinePage(1);
              setSelection(null);
            }}
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <label className="text-label-sm sm:col-span-2">
              Buscar programa
              <div className="relative mt-1">
                <Search size={16} className="absolute top-3 left-3" />
                <input
                  className={`${control} pl-9`}
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  placeholder="Código, programa ou órgão"
                />
              </div>
            </label>
            {select("Situação", "status", Object.keys(programStatuses), programStatuses)}
            {select("RP", "rp", options("rps"))}
            <details className="sm:col-span-2 xl:col-span-4">
              <summary className="cursor-pointer text-label-sm py-2">Filtros avançados</summary>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 pt-2">
                {select("Órgão", "ministry", options("ministries"))}
                {select("Instrumento", "instrument", options("instruments"))}
                {select("Natureza jurídica elegível", "eligibility", options("eligibilities"))}
                {select(
                  "Janela (página carregada)",
                  "window",
                  ["voluntary", "amendment", "specific", "unspecified"],
                  {
                    voluntary: "Voluntária",
                    amendment: "Emenda",
                    specific: "Beneficiário específico",
                    unspecified: "Não informada",
                  },
                )}
                {!alertsMode && (
                  <>
                    <label className="text-label-sm">
                      Abrangência
                      <select
                        className={`${control} mt-1`}
                        value={draft.geographicScope}
                        onChange={(e) => setDraft({ ...draft, geographicScope: e.target.value })}
                      >
                        <option value="own">UF do gabinete</option>
                        <option value="all">Brasil</option>
                        <option value="selected">Selecionar UF</option>
                      </select>
                    </label>
                    {draft.geographicScope === "selected" && (
                      <label className="text-label-sm">
                        UF
                        <select
                          required
                          className={`${control} mt-1`}
                          value={draft.state}
                          onChange={(e) => setDraft({ ...draft, state: e.target.value })}
                        >
                          <option value="">Selecione</option>
                          {"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO"
                            .split(" ")
                            .map((uf) => (
                              <option key={uf}>{uf}</option>
                            ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {alertsMode && (
                  <>
                    {select("Leitura", "reading", ["unread", "read"], {
                      unread: "Não lidos",
                      read: "Lidos",
                    })}
                    <label className="text-label-sm">
                      Início do período
                      <input
                        className={`${control} mt-1`}
                        type="date"
                        max={draft.end || undefined}
                        value={draft.start}
                        onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                      />
                    </label>
                    <label className="text-label-sm">
                      Fim do período
                      <input
                        className={`${control} mt-1`}
                        type="date"
                        min={draft.start || undefined}
                        value={draft.end}
                        onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                      />
                    </label>
                  </>
                )}
              </div>
            </details>
            <div className="flex flex-wrap items-end gap-2">
              <button
                type="submit"
                className={`${button} prime-gradient text-light-on-primary dark:text-dark-on-primary`}
              >
                Aplicar filtros
              </button>
              <button
                type="button"
                className={button}
                onClick={() => {
                  setDraft(empty);
                  setFilters(empty);
                  setPage(1);
                  setBaselinePage(1);
                }}
              >
                Limpar
              </button>
            </div>
          </form>
        </GlassPanel>
      )}
      {historyUnavailable ? (
        <GlassPanel className="p-gutter-lg">
          <p role="status">
            Histórico de alertas indisponível para {year}. O monitor acompanha somente {currentYear}
            .
          </p>
        </GlassPanel>
      ) : error ? (
        <ErrorPanel
          error={error}
          retry={() => {
            setBlocked(null);
            void query.refetch();
          }}
        />
      ) : query.isPending ? (
        <Loading />
      ) : null}
      {contentAvailable && (
        <>
          <div className="grid gap-gutter-md sm:grid-cols-3">
            {[
              [
                "Programas distintos nesta página",
                new Set(metricRows.map((p) => `${p.sourceId}:${p.code}`)).size,
              ],
              [
                "Janelas abertas nesta página",
                metricRows.filter((p) => ["open", "closing"].includes(p.status)).length,
              ],
              [
                "Prazo crítico · até 7 dias",
                metricRows.filter(
                  (p) =>
                    ["open", "closing"].includes(p.status) &&
                    p.daysToDeadline !== null &&
                    p.daysToDeadline >= 0 &&
                    p.daysToDeadline <= 7,
                ).length,
              ],
            ].map(([label, value]) => (
              <GlassPanel key={label} className="p-gutter-md">
                <p className="text-label-sm">{label}</p>
                <p className="font-headline text-headline-lg tabular-nums mt-2">{value}</p>
              </GlassPanel>
            ))}
          </div>
          <GlassPanel className="p-gutter-md text-body-sm">
            <p>
              {alertsMode
                ? `Baseline monitorada · ${alerts.data?.programsUf || "UF não informada"}. Até 500 notificações; a baseline não conta como evento novo.`
                : catalog.data?.coverage}
            </p>
            {!alertsMode && (
              <p className="mt-2">
                Consultado em{" "}
                {catalog.data?.checkedAt
                  ? new Date(catalog.data.checkedAt).toLocaleString("pt-BR")
                  : "instante não informado"}{" "}
                · {catalog.data?.scopeLabel} · {catalog.data?.total} janelas no recorte remoto.{" "}
                <SourceLink url={catalog.data?.sourceUrl || ""} />
              </p>
            )}
            <p className="mt-2">
              Teto disponível e municípios aptos: indisponíveis. Elegibilidade publicada não
              confirma regularidade ou aptidão municipal.
            </p>
            {alertsMode && (
              <p className="mt-2">
                O retorno do monitor não informa cobertura ou instante de atualização. Uma baseline
                vazia não confirma ausência de programas.
              </p>
            )}
          </GlassPanel>
          {mark.isError && !blocked && <p role="alert">{amendmentErrorMessage(mark.error)}</p>}
          {alertsMode && (
            <section className="space-y-4">
              <h2 className="font-headline text-headline-sm">Notificações · {notices.length}</h2>
              {!canRead && (
                <p className="text-body-sm">
                  Seu perfil permite consultar alertas; registrar leitura exige permissão adicional.
                </p>
              )}
              {!notices.length && (
                <GlassPanel className="p-gutter-md">
                  Nenhuma notificação no recorte carregado.
                </GlassPanel>
              )}
              <div className="flex flex-col gap-gutter-md">
                {notices.slice((page - 1) * 20, page * 20).map((n) => (
                  <ProgramCard
                    key={n.id}
                    program={n.program}
                    notice={n}
                    busy={mark.isPending}
                    read={canRead ? () => mark.mutate(n.id) : undefined}
                    open={() => setSelection({ program: n.program, notificationId: n.id })}
                  />
                ))}
              </div>
              <LocalPages
                page={page}
                count={notices.length}
                change={setPage}
                label="Notificações"
              />
            </section>
          )}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-headline text-headline-sm">
                {alertsMode ? "Baseline monitorada" : "Programas e janelas"}
              </h2>
              <button className={button} disabled={!rows.length} onClick={download}>
                <Download size={16} />
                Exportar página CSV
              </button>
            </div>
            {!rows.length && (
              <GlassPanel className="p-gutter-lg">
                <p role="status">
                  Nenhuma janela no recorte carregado. Revise os filtros e a cobertura da fonte.
                </p>
              </GlassPanel>
            )}
            <div className="grid gap-gutter-md lg:grid-cols-2">
              {(alertsMode ? rows.slice((baselinePage - 1) * 20, baselinePage * 20) : rows).map(
                (p) => (
                  <ProgramCard key={p.id} program={p} open={() => setSelection({ program: p })} />
                ),
              )}
            </div>
            {alertsMode && (
              <LocalPages
                page={baselinePage}
                count={rows.length}
                change={setBaselinePage}
                label="Baseline"
              />
            )}
          </section>
          {!alertsMode && (
            <nav
              aria-label="Paginação de programas"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-body-sm tabular-nums">
                Página {page} · {rows.length} de até 20 janelas carregadas
                {filters.window ? " · filtro de janela aplicado nesta página" : ""}
              </p>
              <div className="flex gap-2">
                <button
                  className={button}
                  disabled={page <= 1 || query.isFetching}
                  onClick={() => {
                    setPage(page - 1);
                    setSelection(null);
                  }}
                >
                  Anterior
                </button>
                <button
                  className={button}
                  disabled={!catalog.data?.hasMore || page >= 10000 || query.isFetching}
                  onClick={() => {
                    setPage(page + 1);
                    setSelection(null);
                  }}
                >
                  Próxima
                </button>
              </div>
            </nav>
          )}
          {selection && (
            <DetailDialog
              key={`${selection.program.id}:${selection.notificationId}`}
              selection={selection}
              tenantId={tenantId}
              close={() => setSelection(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

function LocalPages({
  page,
  count,
  change,
  label,
}: {
  page: number;
  count: number;
  change: (page: number) => void;
  label: string;
}) {
  if (count <= 20) return null;
  return (
    <nav
      aria-label={`Paginação de ${label}`}
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-body-sm tabular-nums">
        Página {page} de {Math.ceil(count / 20)} · {count} janelas carregadas
      </p>
      <div className="flex gap-2">
        <button className={button} disabled={page <= 1} onClick={() => change(page - 1)}>
          Anterior
        </button>
        <button className={button} disabled={page * 20 >= count} onClick={() => change(page + 1)}>
          Próxima
        </button>
      </div>
    </nav>
  );
}
