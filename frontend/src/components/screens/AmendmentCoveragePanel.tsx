"use client";
import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { Badge } from "@/components/ui/SpatialPrimitives";
import { amendmentErrorMessage } from "@/lib/backend/amendments";
import {
  coverageLabels,
  coverageSourceLabel,
  readCoveragePage,
  exportCoveragePdf,
  type CoverageFilter,
} from "@/lib/backend/amendment-coverage";
import { isDisplayedAmendmentSource, sourceName } from "@/lib/amendment-consultation";
import { money } from "@/lib/budgetDashboardData";
import { useIntentPrefetch } from "@/components/useIntentPrefetch";
const control =
  "min-w-0 rounded-md atomic-border bg-light-surface px-3 py-2 text-body-sm text-light-on-surface focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50 dark:bg-dark-surface dark:text-dark-on-surface dark:focus-visible:outline-dark-primary";
const labelSource = (source: string) => coverageSourceLabel(source) || sourceName(source);
const date = (value: string | null) => {
  if (!value) return "Não informada";
  if (!/[Zz]|[+-]\d\d:\d\d$/.test(value)) return value.replace("T", " ");
  const time = new Date(value);
  return Number.isFinite(time.getTime())
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(time)
    : "Não informada";
};
const denied = (error: unknown) =>
  ["permission-denied", "unauthenticated"].includes((error as { code?: string })?.code ?? "");
export function AmendmentCoveragePanel({
  year,
  revision,
  amendment,
  type,
  compact = false,
  expanded,
  panelId,
}: {
  year: number;
  revision?: string;
  amendment?: string;
  type?: "individual" | "collective";
  compact?: boolean;
  expanded?: boolean;
  panelId?: string;
}) {
  const { user, accessContext, hasPermission, sessionRevoked, navigationContext } = useMandato();
  const tenant = accessContext?.workspace?.tenantId ?? "";
  const key = [
    user?.uid,
    tenant,
    navigationContext?.policyRevision,
    navigationContext?.memberRevision,
    year,
    revision,
    amendment,
    type,
  ].join(":");
  return (
    <CoverageContent
      key={key}
      year={year}
      tenant={tenant}
      revision={revision}
      amendment={amendment}
      type={type}
      compact={compact}
      expanded={expanded}
      panelId={panelId}
      allowed={!!tenant && !sessionRevoked && hasPermission("orcamento.emendas.read")}
      canExport={hasPermission("orcamento.relatorios.export")}
    />
  );
}
function CoverageContent({
  year,
  tenant,
  revision,
  amendment,
  type,
  compact,
  expanded,
  panelId,
  allowed,
  canExport,
}: {
  year: number;
  tenant: string;
  revision?: string;
  amendment?: string;
  type?: "individual" | "collective";
  compact: boolean;
  expanded?: boolean;
  panelId?: string;
  allowed: boolean;
  canExport: boolean;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(amendment ?? ""),
    [debounced, setDebounced] = useState(amendment ?? ""),
    [source, setSource] = useState("all"),
    [kind, setKind] = useState("all"),
    [selectedType, setType] = useState<"all" | "individual" | "collective">(type ?? "all"),
    [page, setPage] = useState(1),
    [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState(""),
    [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebounced(query);
      setPage(1);
    }, 250);
    return () => clearTimeout(timeout);
  }, [query]);
  const active = useRef(true),
    readRevision = useRef(revision);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const showing = expanded ?? open;
  const filter: CoverageFilter = { query: debounced, source, kind, type: selectedType };
  const client = useQueryClient();
  const intent = useIntentPrefetch(allowed && !blocked && !showing && expanded === undefined);
  const options = {
    queryKey: ["amendments", tenant, "coverage", year, revision ?? "latest", filter, page],
    staleTime: 60_000,
    queryFn: () => readCoveragePage(tenant, year, filter, page, readRevision.current),
  };
  const result = useQuery({ ...options, enabled: showing && allowed && !blocked });
  function prepareCoverage() {
    intent.prepare(() => {
      void client.fetchQuery(options).catch(() => undefined);
    });
  }
  if (result.data && !readRevision.current) readRevision.current = result.data.revision;
  const inaccessible = !allowed || blocked || denied(result.error);
  async function download() {
    if (!result.data || !canExport || inaccessible || exporting || result.isFetching) return;
    setExporting(true);
    setExportError("");
    try {
      const pdf = await exportCoveragePdf(tenant, year, filter, result.data.revision);
      if (!active.current) return;
      if (!atob(pdf.base64.slice(0, 12)).startsWith("%PDF-")) throw Error("Arquivo PDF inválido.");
      const binary = atob(pdf.base64),
        bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = pdf.filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!active.current) return;
      if (denied(error)) setBlocked(true);
      setExportError(amendmentErrorMessage(error));
    } finally {
      if (active.current) setExporting(false);
    }
  }
  if (inaccessible)
    return (
      <p role="alert" className="text-body-sm">
        Diagnóstico de cobertura indisponível para esta conta.
      </p>
    );
  return (
    <details
      id={panelId}
      open={expanded}
      className={`${expanded === false ? "hidden " : ""}my-3 min-w-0 rounded-md atomic-border bg-light-surface/50 p-3 text-light-on-surface dark:bg-dark-surface/50 dark:text-dark-on-surface`}
      onToggle={(event) => {
        if (expanded === undefined) setOpen(event.currentTarget.open);
      }}
    >
      <summary onMouseEnter={prepareCoverage} onMouseLeave={intent.cancel} onFocus={prepareCoverage} onBlur={intent.cancel} className={`${expanded !== undefined ? "hidden " : ""}cursor-pointer rounded text-body-sm font-semibold focus-visible:outline-2 focus-visible:outline-light-primary`}>
        {compact ? "Ver pendências" : "Cobertura por emenda"}
        {result.data ? ` · ${result.data.total} emenda(s) afetada(s)` : ""}
      </summary>
      {showing && (
        <div className="mt-3 flex min-w-0 flex-col gap-3">
          {!compact && (
            <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <label className="flex min-w-0 flex-col gap-1 text-label-sm">
                Código da emenda
                <input
                  className={control}
                  inputMode="numeric"
                  maxLength={12}
                  value={query}
                  onChange={(event) => setQuery(event.target.value.replace(/\D/g, ""))}
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-label-sm">
                Fonte
                <select
                  className={control}
                  value={source}
                  onChange={(event) => {
                    setSource(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">Todas as fontes</option>
                  {result.data?.options.sources.filter(isDisplayedAmendmentSource).map((value) => (
                    <option key={value} value={value}>
                      {labelSource(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-label-sm">
                Tipo de pendência
                <select
                  className={control}
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">Todas as pendências</option>
                  {Object.entries(coverageLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-label-sm">
                Tipo de emenda
                <select
                  className={control}
                  value={selectedType}
                  onChange={(event) => {
                    setType(event.target.value as typeof selectedType);
                    setPage(1);
                  }}
                >
                  <option value="all">Individuais e coletivas</option>
                  <option value="individual">Individuais</option>
                  <option value="collective">Coletivas</option>
                </select>
              </label>
            </div>
          )}
          {result.isPending && (
            <LoadingIndicator>Carregando cobertura do retrato salvo…</LoadingIndicator>
          )}
          {result.isError && (
            <div role="alert" className="text-body-sm">
              {amendmentErrorMessage(result.error)}{" "}
              <button
                type="button"
                className={control}
                onClick={() => {
                  if ((result.error as { reason?: string })?.reason === "COVERAGE_REVISION_CHANGED")
                    window.location.reload();
                  else void result.refetch();
                }}
              >
                {(result.error as { reason?: string })?.reason === "COVERAGE_REVISION_CHANGED"
                  ? "Recarregar retrato salvo"
                  : "Tentar novamente"}
              </button>
            </div>
          )}
          {exportError && (
            <p role="alert" className="text-body-sm">
              {exportError}
            </p>
          )}
          {result.data && !result.isError && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                <p>
                  {result.data.total} emenda(s) afetada(s) · {result.data.issueCount} pendência(s) ·{" "}
                  {result.data.totalAmendments} emenda(s) no retrato.
                </p>
                {!compact && canExport && (
                  <button
                    type="button"
                    className={`${control} inline-flex items-center gap-2`}
                    disabled={exporting || result.isFetching || query !== debounced}
                    onClick={() => void download()}
                  >
                    {exporting ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <Download size={15} />
                    )}{" "}
                    {exporting ? "Preparando PDF…" : "Exportar cobertura em PDF"}
                  </button>
                )}
              </div>
              {!compact && (
                <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Retrato consultado: {date(result.data.generatedAt)}. O diagnóstico inclui vínculos
                  coletivos institucionais, separados das emendas individuais.
                </p>
              )}
              {result.data.compatibility && (
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Retrato anterior: algumas pendências ainda não possuem identificação individual. A
                  próxima atualização aprimorará esse detalhe.
                </p>
              )}
              {result.data.items.map((item) => (
                <section
                  key={item.amendment}
                  className="min-w-0 space-y-3 rounded-md atomic-border bg-light-surface p-3 dark:bg-dark-surface"
                  aria-label={`Cobertura da emenda ${item.amendment}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-body-sm">
                      Emenda <span className="font-mono">{item.amendment}</span>
                    </h4>
                    <Badge tone="tertiary">
                      {item.type === "collective" ? "Vínculo coletivo institucional" : "Individual"}
                    </Badge>
                  </div>
                  <ul className="space-y-3">
                    {item.issues.map((issue) => (
                      <li key={issue.id} className="min-w-0 break-words text-body-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong>
                            {labelSource(issue.source)}
                            {issue.provider ? ` · ${issue.provider}` : ""}
                          </strong>
                          <Badge tone={issue.kind === "query_failed" ? "error" : "tertiary"}>
                            {coverageLabels[issue.kind]}
                          </Badge>
                        </div>
                        <p className="mt-1">
                          <strong className="block">{issue.area}:</strong>
                          <span className="block">{issue.reason}</span>
                        </p>
                        {issue.reference && (
                          <p>
                            Proposta/programação/documento:{" "}
                            <span className="font-mono">{issue.reference}</span>
                          </p>
                        )}
                        <p className="mt-1 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Tentativa: {date(issue.checkedAt)} · Posição publicada:{" "}
                          {date(issue.sourcePublishedAt)} · Último sucesso:{" "}
                          {date(issue.lastSuccessAt)}
                        </p>
                        {issue.preserved && (
                          <p className="text-label-sm">Registro anterior preservado.</p>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <strong>Continua confirmado no retrato:</strong>{" "}
                    {item.confirmed
                      .map((metric) => `${metric.label}: ${money(metric.amount)}`)
                      .join(" · ") || "Indicadores não individualizados neste diagnóstico."}
                  </p>
                </section>
              ))}
              {!result.data.items.length && (
                <p className="text-body-sm">
                  Nenhuma pendência individualizada encontrada neste recorte. Confira também as
                  limitações gerais.
                </p>
              )}
              {(page > 1 || result.data.hasMore) && (
                <nav
                  aria-label="Paginação da cobertura"
                  className="flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    className={control}
                    disabled={page === 1 || result.isFetching}
                    onClick={() => setPage(page - 1)}
                  >
                    Anterior
                  </button>
                  <span className="text-label-sm">
                    Página {page} de {Math.max(1, Math.ceil(result.data.total / 20))}
                  </span>
                  <button
                    type="button"
                    className={control}
                    disabled={!result.data.hasMore || result.isFetching}
                    onClick={() => setPage(page + 1)}
                  >
                    Próxima
                  </button>
                </nav>
              )}
              {result.data.general.some(notice => isDisplayedAmendmentSource(notice.source)) && (
                <section
                  className="space-y-2 text-body-sm"
                  aria-label="Limitações gerais da cobertura"
                >
                  <h4 className="font-semibold">
                    Limitações sem impacto individual confirmado e contexto histórico
                  </h4>
                  <ul className="space-y-2">
                    {result.data.general.filter(notice => isDisplayedAmendmentSource(notice.source)).map((notice, index) => (
                      <li key={index} className="break-words">
                        <strong>{labelSource(notice.source)}:</strong> {notice.reason}
                        <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Tentativa: {date(notice.checkedAt)} · Posição publicada:{" "}
                          {date(notice.sourcePublishedAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </details>
  );
}
