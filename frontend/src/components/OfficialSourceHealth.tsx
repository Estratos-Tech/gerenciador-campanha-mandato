"use client";

import { RefreshCw } from "lucide-react";
import { isDisplayedAmendmentSource, sourceName } from "@/lib/amendment-consultation";

type SourceHealthSnapshot = {
  year: number;
  generatedAt?: number | null;
  stale?: boolean;
  sources: {
    source: string;
    status: string;
    message?: string;
    checkedAt?: string | null;
  }[];
};
export type SourceHealthData = {
  snapshots: SourceHealthSnapshot[];
  loading: boolean;
  refreshing: boolean;
  error: boolean;
};

const states: Record<string, { label: string; tone: string }> = {
  ok: {
    label: "Consulta concluída",
    tone: "bg-light-secondary dark:bg-dark-secondary",
  },
  empty: {
    label: "Sem registros",
    tone: "bg-light-secondary dark:bg-dark-secondary",
  },
  partial: {
    label: "Cobertura parcial",
    tone: "bg-light-tertiary dark:bg-dark-tertiary",
  },
  error: {
    label: "Falha na consulta",
    tone: "bg-light-error dark:bg-dark-error",
  },
  unavailable: {
    label: "Indisponível",
    tone: "bg-light-error dark:bg-dark-error",
  },
  not_configured: {
    label: "Não configurada",
    tone: "bg-light-outline dark:bg-dark-outline",
  },
  not_applicable: {
    label: "Não se aplica",
    tone: "bg-light-outline dark:bg-dark-outline",
  },
  never_checked: {
    label: "Não consultada",
    tone: "bg-light-outline dark:bg-dark-outline",
  },
  not_linked: {
    label: "Sem vínculo confirmado",
    tone: "bg-light-tertiary dark:bg-dark-tertiary",
  },
};
const unknown = {
  label: "Estado indisponível",
  tone: "bg-light-outline dark:bg-dark-outline",
};
const stale = {
  label: "Retrato desatualizado",
  tone: "bg-light-tertiary dark:bg-dark-tertiary",
};
const names: Record<string, string> = {
  siop: "SIOP (Orçamento)",
  "investsus-fns": "FNS (Saúde)",
  "impedimentos-publicos": "Planejamento · Impedimentos",
  coletivas: "Emendas coletivas",
};

export function OfficialSourceHealth({
  snapshots,
  loading,
  refreshing,
  error,
}: SourceHealthData) {
  return (
    <section
      aria-label="Saúde das fontes oficiais"
      className="flex min-w-0 flex-col items-start justify-between gap-4 xl:flex-row"
    >
      <div className="shrink-0 space-y-1">
        <h2 className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
          Saúde das fontes oficiais
        </h2>
        <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Último retrato salvo
        </p>
        {refreshing && (
          <p
            role="status"
            className="inline-flex items-center gap-1 text-label-sm text-light-primary dark:text-dark-primary"
          >
            <RefreshCw
              aria-hidden="true"
              size={12}
              className="motion-safe:animate-spin"
            />
            Atualizando fontes…
          </p>
        )}
      </div>
      {loading ? (
        <p role="status">Carregando estados das fontes…</p>
      ) : error ? (
        <p role="alert">Não foi possível ler a saúde das fontes.</p>
      ) : (
        <ul className="flex w-full min-w-0 flex-1 flex-wrap justify-start gap-x-6 gap-y-3">
          {snapshots.flatMap((snapshot) =>
            snapshot.sources.filter(source => isDisplayedAmendmentSource(source.source)).map((source) => {
              const state =
                snapshot.stale && ["ok", "empty"].includes(source.status)
                  ? stale
                  : (states[source.status] ?? unknown);
              const timestamp = source.checkedAt
                ? new Date(source.checkedAt)
                : snapshot.generatedAt
                  ? new Date(snapshot.generatedAt)
                  : null;
              const date =
                timestamp && Number.isFinite(timestamp.getTime())
                  ? timestamp
                  : null;
              return (
                <li
                  key={snapshot.year + ":" + source.source}
                  title={source.message}
                  className="flex min-w-0 flex-1 basis-72 flex-col gap-1"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={"h-2 w-2 shrink-0 rounded-full " + state.tone}
                    />
                    <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {names[source.source] || sourceName(source.source)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-4">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {state.label}
                    </span>
                    <span className="text-label-sm tabular-nums text-light-outline dark:text-dark-outline">
                      {snapshot.year}
                    </span>
                    {date && (
                      <time
                        dateTime={date.toISOString()}
                        className="font-mono text-mono-sm tabular-nums text-light-outline dark:text-dark-outline"
                      >
                        {date.toLocaleString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    )}
                  </div>
                </li>
              );
            }),
          )}
          {!snapshots.some((snapshot) => snapshot.sources.some(source => isDisplayedAmendmentSource(source.source))) && (
            <li>Sem informações de fontes para o recorte selecionado.</li>
          )}
        </ul>
      )}
    </section>
  );
}
