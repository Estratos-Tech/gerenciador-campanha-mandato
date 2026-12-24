"use client";
import { TrackingButton } from "./TrackingDialog";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel } from "@/components/ui/SpatialPrimitives";
import { legislative } from "./legislative-client";

type Production = {
  nextPage?: number;
  source: "camara" | "senado";
  checkedAt: string;
  stale: boolean;
  notice: string;
  hasMore: boolean;
  rows: Array<{
    id: string;
    title: string;
    summary: string;
    url: string;
    phaseLabel: string | null;
    commissionLabel: string | null;
  }>;
};
export function OwnProduction() {
  const { user, accessContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const [year, setYear] = useState(new Date().getFullYear());
  const [page, setPage] = useState(1);
  const [previousPages, setPreviousPages] = useState<number[]>([]);
  const [relation, setRelation] = useState("author");
  const [scope, setScope] = useState('self');
  const production = useQuery({
    queryKey: ["legislative", user?.uid, tenantId, "ownProduction", year, relation, scope, page],
    queryFn: () => legislative<Production>("getProduction", { year, relation, scope, page }),
    enabled: Boolean(tenantId),
    staleTime: 15 * 60_000,
  });
  return (
    <GlassPanel className="p-5 sm:p-6 space-y-4">
      <h2 className="font-headline text-headline-md">Produção oficial do gabinete</h2>
      <p className="text-body-sm">
        A identidade parlamentar é obtida do cadastro autorizado do gabinete.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-2 text-label-sm">Autoria
          <select className="legislative-field" value={scope} onChange={event => { setScope(event.target.value); setRelation('author'); setPage(1); setPreviousPages([]); }}>
            <option value="self">Parlamentar atual</option><option value="party">Bancada do partido</option><option value="state">Bancada da UF</option>
          </select>
        </label>
        <label className="grid gap-2 text-label-sm">
          Exercício
          <input
            type="number"
            className="legislative-field"
            min={1990}
            max={new Date().getFullYear()}
            value={year}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (next >= 1990 && next <= new Date().getFullYear()) {
                setYear(next);
                setPage(1);
                setPreviousPages([]);
              }
            }}
          />
        </label>
        <label className="grid gap-2 text-label-sm">
          Vínculo
          <select
            className="legislative-field"
            value={relation}
            onChange={(event) => {
              setRelation(event.target.value);
              setPage(1);
              setPreviousPages([]);
            }}
          >
            <option value="author">Autoria</option>
            {scope === 'self' && <option value="rapporteur">Relatoria</option>}
          </select>
        </label>
      </div>
      {production.isPending ? (
        <p role="status">Consultando produção oficial…</p>
      ) : production.isError ? (
        <div>
          <p role="alert">{production.error.message}</p>
          <button
            type="button"
            className="legislative-button"
            onClick={() => void production.refetch()}
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        production.data && (
          <>
            <p role="status" className="legislative-notice">
              {production.data.notice}
            </p>
            {production.data.stale && (
              <p role="alert">Última consulta preservada. A fonte está indisponível.</p>
            )}
            <ul className="legislative-own-list">
              {production.data.rows.map((row) => {
                const id = /^\w+-(\d+)/.exec(row.id)?.[1];
                return (
                  <li key={row.id} className="legislative-surface p-4">
                    <h3 className="font-headline text-title-md">{row.title}</h3>
                    <p className="mt-2 text-body-sm">{row.summary}</p>
                    <p className="mt-2 text-body-sm">
                      {row.phaseLabel || "Fase não informada"} ·{" "}
                      {row.commissionLabel || "Órgão não informado"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <a
                        className="legislative-button"
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir fonte oficial
                      </a>
                      {id && (
                        <TrackingButton className="legislative-button" target={{ house: production.data!.source, id }} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {!production.data.rows.length && (
              <p>Nenhuma proposição neste recorte. Confira o aviso de cobertura.</p>
            )}
            <nav
              aria-label="Páginas de produção do gabinete"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <button
                className="legislative-button"
                type="button"
                disabled={page === 1 || production.isFetching}
                onClick={() => { setPage(previousPages.at(-1) ?? 1); setPreviousPages(previousPages.slice(0,-1)); }}
              >
                Anterior
              </button>
              <span className="tabular-nums text-label-sm">Página {previousPages.length + 1}</span>
              <button
                className="legislative-button"
                type="button"
                disabled={!production.data.hasMore || production.isFetching}
                onClick={() => { setPreviousPages([...previousPages,page]); setPage(production.data!.nextPage ?? page+1); }}
              >
                Próxima
              </button>
            </nav>
          </>
        )
      )}
    </GlassPanel>
  );
}
