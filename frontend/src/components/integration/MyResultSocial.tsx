"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import React, { useEffect, useRef, useState } from "react";
import { ExternalLink, Instagram, RefreshCw, Sparkles } from "lucide-react";
import { BackendCallableError, callCallable, generateOperationId } from "@/lib/backend/callables";
import { Badge, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { useMandato } from "@/components/MandatoProvider";

export type MyResultInstagram = {
  state: string;
  username?: string;
  followers?: number;
  followersGained?: number | null;
  posts?: number;
  reels?: number;
  likes?: number;
  comments?: number;
  period?: { start: string; end: string };
  notes?: string[];
  byType?: { type: string; count: number; totalInteractions: number }[];
  topContent?: {
    id: string;
    type: string;
    caption: string;
    permalink: string | null;
    timestamp: string;
    likes: number;
    comments: number;
  }[];
};
type Operation = { status: string; answer?: string };
const count = (value?: number | null) => (value == null ? "—" : value.toLocaleString("pt-BR"));
const field =
  "w-full min-w-0 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 px-3 py-2 text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:opacity-50";
const button =
  "inline-flex items-center justify-center gap-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 text-label-sm transition-colors hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} prime-gradient text-light-on-primary border-transparent`;
const formatLabel = (value: string) =>
  value === "Reel" ? "Reels" : value === "Carrossel" ? "Carrossel" : "Imagem única";

export function MyResultSocial({ year, initial }: { year: number; initial?: MyResultInstagram }) {
  const { hasPermission } = useMandato();
  const canReadInstagram = hasPermission("politica.instagram.read");
  const canManage = hasPermission("politica.resultados.meu.manage");
  const canConnect =
    hasPermission("gabinete.integracoes.read") && hasPermission("gabinete.integracoes.manage");
  const today = new Date().toISOString().slice(0, 10);
  const first = new Date(`${today}T00:00:00Z`);
  first.setUTCDate(first.getUTCDate() - 29);
  const [selectedMetrics, setMetrics] = useState<MyResultInstagram>();
  const metrics = selectedMetrics ?? initial;
  const [start, setStart] = useState(initial?.period?.start ?? first.toISOString().slice(0, 10));
  const [end, setEnd] = useState(initial?.period?.end ?? today);
  const [applied, setApplied] = useState({ start, end });
  const [metricsBusy, setMetricsBusy] = useState(false);
  const [metricsError, setMetricsError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const connectionOperation = useRef<string | null>(null);
  const pending = useRef<Record<string, unknown> | null>(null);
  const alive = useRef(true);
  const call = <T,>(payload: Record<string, unknown>) =>
    callCallable<Record<string, unknown>, T>("mandatoMyResult", {
      version: 1,
      ...(["beginInstagram", "completeInstagram"].includes(String(payload.action)) ? {} : { year }),
      ...payload,
    });
  useEffect(() => {
    alive.current = true;
    const query = new URLSearchParams(window.location.search);
    const code = query.get("code"),
      state = query.get("state");
    if (code || state || query.has("error")) {
      const url = new URL(window.location.href);
      for (const param of ["code", "state", "error", "error_reason", "error_description"]) {
        url.searchParams.delete(param);
      }
      window.history.replaceState(null, "", url);
      if (!code || !state || query.has("error"))
        setConnectionError("A autorização não foi concluída na Meta. Inicie uma nova conexão.");
      else {
        setConnectionBusy(true);
        void call<{ connected: boolean }>({
          action: "completeInstagram",
          code,
          state,
          returnUrl: `${window.location.origin}/meu-resultado`,
        })
          .then(async () => {
            const result = await call<{ instagram: MyResultInstagram }>({
              action: "instagram",
              ...applied,
            });
            if (alive.current) setMetrics(result.instagram);
          })
          .catch(() => {
            if (alive.current)
              setConnectionError(
                "Não foi possível concluir a autorização. Confira a conta profissional e o endereço de retorno cadastrado na Meta antes de iniciar uma nova conexão.",
              );
          })
          .finally(() => {
            if (alive.current) setConnectionBusy(false);
          });
      }
    }
    return () => {
      alive.current = false;
    };
  }, []);
  async function connect() {
    setConnectionBusy(true);
    setConnectionError("");
    connectionOperation.current ??= generateOperationId();
    try {
      const result = await call<{ url: string }>({
        action: "beginInstagram",
        operationId: connectionOperation.current,
        returnUrl: `${window.location.origin}/meu-resultado`,
      });
      const url = new URL(result.url);
      if (url.origin !== "https://www.instagram.com" || url.pathname !== "/oauth/authorize")
        throw Error();
      window.location.assign(url.toString());
    } catch {
      if (alive.current) {
        setConnectionError(
          "Não foi possível iniciar a conexão com a Meta. Tente novamente ou confira a configuração do aplicativo.",
        );
        setConnectionBusy(false);
      }
    }
  }
  async function refreshMetrics(event: React.FormEvent) {
    event.preventDefault();
    setMetricsBusy(true);
    setMetricsError("");
    try {
      const result = await call<{ instagram: MyResultInstagram }>({
        action: "instagram",
        start,
        end,
      });
      if (!result.instagram) throw Error();
      if (alive.current) {
        setMetrics(result.instagram);
        setApplied({ start, end });
        setAnalysis("");
      }
    } catch {
      if (alive.current)
        setMetricsError(
          "Não foi possível consultar esse período. Confira as datas e tente novamente.",
        );
    } finally {
      if (alive.current) setMetricsBusy(false);
    }
  }
  function applyResult(result: Operation) {
    if (result.status !== "completed") {
      setUncertain(true);
      setError(
        result.status === "processing"
          ? "A análise ainda está em processamento. Consulte novamente em alguns instantes."
          : "O resultado continua incerto. Nenhuma nova solicitação foi enviada à IA.",
      );
      return;
    }
    setAnalysis(result.answer ?? "");
    pending.current = null;
    setUncertain(false);
    setError("");
  }
  async function perform() {
    if (busy || pending.current) return;
    setBusy(true);
    setError("");
    pending.current = {
      action: "analyzeInstagram",
      operationId: generateOperationId(),
      ...applied,
    };
    try {
      const result = await call<Operation>(pending.current);
      if (alive.current) applyResult(result);
    } catch (err) {
      if (!alive.current) return;
      if (!(err instanceof BackendCallableError) || err.isUncertain) {
        setUncertain(true);
        setError(
          "Não foi possível confirmar a análise. Consulte o resultado antes de solicitar novamente.",
        );
      } else {
        pending.current = null;
        setUncertain(false);
        setError(err.message || "Não foi possível concluir a análise.");
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function recover() {
    if (!pending.current || busy) return;
    setBusy(true);
    setError("");
    try {
      let result = await call<Operation>({
        action: "inspectOperation",
        operationId: pending.current.operationId,
      });
      if (result.status === "unknown") result = await call<Operation>(pending.current);
      if (alive.current) applyResult(result);
    } catch {
      if (alive.current)
        setError(
          "A consulta da análise está indisponível. Nenhuma nova solicitação foi enviada à IA.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const connected = metrics?.state === "available";
  const summary =
    !canReadInstagram || metrics?.state === "forbidden"
      ? "Seu perfil não possui acesso às métricas do Instagram."
      : metrics?.state === "not_connected"
        ? "Conecte a conta profissional do gabinete para carregar as métricas reais."
        : "As métricas do Instagram estão temporariamente indisponíveis.";
  return (
    <>
      <GlassPanel className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-light-primary-container dark:bg-dark-primary-container p-3 text-light-primary dark:text-dark-primary">
              <Instagram className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg">Desempenho no Instagram</h2>
              <p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Curtidas e comentários dos conteúdos publicados no período.
              </p>
              {connected && (
                <Badge tone="secondary" className="mt-2">
                  @{metrics.username} · Conectado
                </Badge>
              )}
            </div>
          </div>
          <form
            onSubmit={(event) => void refreshMetrics(event)}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="text-label-sm">
              Data inicial
              <input
                type="date"
                aria-label="Data inicial do Instagram"
                value={start}
                max={end}
                onChange={(event) => setStart(event.target.value)}
                className={field}
                required
                disabled={metricsBusy || busy || uncertain || !canReadInstagram}
              />
            </label>
            <label className="text-label-sm">
              Data final
              <input
                type="date"
                aria-label="Data final do Instagram"
                value={end}
                min={start}
                max={today}
                onChange={(event) => setEnd(event.target.value)}
                className={field}
                required
                disabled={metricsBusy || busy || uncertain || !canReadInstagram}
              />
            </label>
            <SpatialButton variant="outline"
              type="submit"
              className={button}
              disabled={metricsBusy || busy || uncertain || !canReadInstagram}
            >
              <RefreshCw className={`h-4 w-4 ${metricsBusy ? "animate-spin" : ""}`} />
              {metricsBusy ? "Consultando..." : "Aplicar período"}
            </SpatialButton>
          </form>
        </div>
        {metricsError && (
          <p role="alert" className="mt-4 text-body-sm text-light-error dark:text-dark-error">
            {metricsError}
          </p>
        )}
        {!connected && (
          <div className="mt-4 rounded-lg border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-4">
            <p role="status" className="text-body-sm">
              {summary}
            </p>
            {canConnect && (
              <SpatialButton variant="outline"
                type="button"
                className={`${button} mt-3`}
                disabled={connectionBusy}
                onClick={() => void connect()}
              >
                {connectionBusy ? "Conectando..." : "Conectar Instagram"}
              </SpatialButton>
            )}
          </div>
        )}
        {connectionError && (
          <p role="alert" className="mt-3 text-body-sm text-light-error dark:text-dark-error">
            {connectionError}
          </p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["Seguidores", metrics?.followers],
            ["Ganhos no período", metrics?.followersGained],
            ["Posts", metrics?.posts],
            ["Reels", metrics?.reels],
            ["Curtidas", metrics?.likes],
            ["Comentários", metrics?.comments],
          ].map(([label, value]) => (
            <article
              key={String(label)}
              className="min-w-0 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 p-3"
            >
              <h3 className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {label}
              </h3>
              <p
                className={`mt-2 font-headline text-title-lg tabular-nums ${label === "Ganhos no período" ? "text-light-secondary dark:text-dark-secondary" : ""}`}
              >
                {connected
                  ? `${label === "Ganhos no período" && typeof value === "number" && value > 0 ? "+" : ""}${count(value as number | null)}`
                  : "—"}
              </p>
            </article>
          ))}
        </div>
        <div className="mt-5 grid gap-5 border-t border-light-outline-variant dark:border-dark-outline-variant pt-5 lg:grid-cols-[1fr_2fr]">
          <section>
            <h3 className="font-headline text-title-md">Conteúdo por formato</h3>
            <div className="mt-3 flex flex-col gap-2">
              {connected &&
                metrics.byType?.map((row) => (
                  <div
                    key={row.type}
                    className="flex items-center justify-between gap-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 px-3 py-2 text-body-sm"
                  >
                    <span>
                      {formatLabel(row.type)} ({count(row.count)})
                    </span>
                    <strong className="tabular-nums">
                      {count(row.totalInteractions)} interações
                    </strong>
                  </div>
                ))}
              {(!connected || !metrics.byType?.length) && (
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Sem distribuição confirmada por formato.
                </p>
              )}
            </div>
          </section>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-headline text-title-md">Publicações com maior resultado</h3>
              <SpatialButton variant="primary"
                type="button"
                className={primary}
                disabled={!connected || !canManage || busy || metricsBusy || uncertain}
                onClick={() => void perform()}
              >
                <Sparkles className="h-4 w-4" />
                Analisar resultados
              </SpatialButton>
            </div>
            <ol className="mt-3 flex flex-col gap-2">
              {connected &&
                metrics.topContent?.map((row, index) => (
                  <li
                    key={row.id}
                    className="flex flex-col items-start justify-between gap-2 rounded-md sm:flex-row sm:flex-wrap border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 px-3 py-2 text-body-sm"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {index + 1}. {row.type} · {row.caption || "Publicação sem legenda"}{" "}
                      {row.permalink && (
                        <a
                          href={row.permalink}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Abrir publicação ${index + 1} no Instagram`}
                        >
                          <ExternalLink className="inline h-3 w-3" />
                        </a>
                      )}
                    </span>
                    <strong className="tabular-nums text-light-primary dark:text-dark-primary">
                      {count(row.likes)} curtidas · {count(row.comments)} comentários
                    </strong>
                  </li>
                ))}
            </ol>
            {(!connected || !metrics.topContent?.length) && (
              <p className="mt-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nenhuma publicação confirmada neste período.
              </p>
            )}
            {analysis && (
              <div
                role="status"
                className="mt-4 whitespace-pre-wrap rounded-lg bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-4 text-body-sm leading-relaxed"
              >
                {analysis}
              </div>
            )}
          </section>
        </div>
        {connected && (
          <div className="mt-4 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <p>
              Período consultado: {applied.start} a {applied.end}. Seguidores: posição atual da
              conta.
            </p>
            {metrics.notes?.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-4 text-body-sm text-light-error dark:text-dark-error">
            {error}
          </p>
        )}
        {busy && (
          <LoadingIndicator>Analisando os indicadores do Instagram…</LoadingIndicator>
        )}
        {uncertain && (
          <div className="mt-3 flex flex-wrap gap-2">
            <SpatialButton variant="outline" type="button" className={button} disabled={busy} onClick={() => void recover()}>
              Consultar resultado da análise
            </SpatialButton>
            <SpatialButton variant="outline"
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                pending.current = null;
                setUncertain(false);
                setError("");
              }}
            >
              Encerrar consulta
            </SpatialButton>
          </div>
        )}
      </GlassPanel>
    </>
  );
}
