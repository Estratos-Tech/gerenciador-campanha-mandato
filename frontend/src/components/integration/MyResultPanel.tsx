"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { BackendCallableError, callCallable, generateOperationId } from "@/lib/backend/callables";
import { GlassPanel, Modal } from "@/components/ui/SpatialPrimitives";
import { MyResultOverview } from "./MyResultOverview";
import type { MyResultInstagram } from "./MyResultSocial";

type Binding = { year: number; office: number; uf: string; number: string; sequence: string };
type Candidate = {
  name: string;
  legalName: string;
  number: string;
  sequence: string;
  party: string;
  votes: number;
  percent: number | null;
  status: string;
};
type SourceState = "available" | "partial" | "unavailable" | "forbidden" | "not_connected";
export type Overview = {
  photoUrl?: string | null;
  version: 1;
  state: "not_linked" | "linked" | "identity_pending";
  parliamentarian?: { source: string; id: string; name: string; uf: string };
  year?: number;
  years?: number[];
  unavailableYears?: number[];
  revision: number;
  binding?: Binding;
  turn?: number;
  checkedAt?: string;
  election?: {
    state: SourceState;
    candidate?: Candidate;
    source?: string;
    sourceUpdatedAt?: string;
  };
  costs?: {
    state: SourceState;
    amountCents?: number;
    costPerVoteCents?: number | null;
    expenseCount?: number;
  };
  instagram?: MyResultInstagram;
};
export type Territory = {
  state: SourceState;
  total?: number;
  unmapped?: number;
  rows?: { name: string; votes: number }[];
  source?: string;
  sourceUpdatedAt?: string;
};
const offices = [
  ["1", "Presidente"],
  ["3", "Governador"],
  ["5", "Senador"],
  ["6", "Deputado Federal"],
  ["7", "Deputado Estadual"],
  ["8", "Deputado Distrital"],
];
const states = "ac al ap am ba ce df es go ma mt ms mg ms pa pb pr pe pi rj rn rs ro rr sc sp se to"
  .split(" ")
  .filter((state, index, all) => all.indexOf(state) === index);
const fieldClass =
  "w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 text-body-sm";
const queryRoot = ["my-result"] as const;
const overviewKey = [...queryRoot, "overview"] as const;
const territoryKey = [...queryRoot, "territory"] as const;

function setElectionFilters(year: number | undefined, turn: number) {
  const url = new URL(window.location.href);
  if (year === undefined) url.searchParams.delete("ano");
  else url.searchParams.set("ano", String(year));
  if (turn === 1) url.searchParams.delete("turno");
  else url.searchParams.set("turno", String(turn));
  if (url.href !== window.location.href) window.history.pushState(null, "", url);
}

function accessDenied(error: unknown) {
  return error instanceof BackendCallableError && (
    ["permission-denied", "unauthenticated"].includes(error.code) ||
    ["ACTION_FORBIDDEN", "AUTH_REQUIRED", "TENANT_UNAVAILABLE", "POLICY_UNAVAILABLE"].includes(error.reason ?? "")
  );
}

export function MyResultPanel() {
  const { hasPermission, markSessionRevoked } = useMandato();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const requestedYear = params.get("ano");
  const year = requestedYear && /^(2026|2022|2018)$/.test(requestedYear) ? Number(requestedYear) : undefined;
  const turn = params.get("turno") === "2" ? 2 : 1;
  const generation = useRef(0);
  const [setup, setSetup] = useState(false);
  const [office, setOffice] = useState("6");
  const [uf, setUf] = useState("df");
  const [number, setNumber] = useState("");
  const [selection, setSelection] = useState<{
    binding: Binding;
    candidate: Candidate;
    revision: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const pending = useRef<{
    operationId: string;
    binding: Binding;
    expectedRevision: number;
  } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const canManage = hasPermission("politica.resultados.meu.manage");

  const overviewQuery = useQuery({
    queryKey: [...overviewKey, year ?? "latest", turn],
    queryFn: () => callCallable<Record<string, unknown>, Overview>("mandatoMyResult", {
      version: 1,
      action: "get",
      turn,
      ...(year === undefined ? {} : { year }),
    }),
  });
  const overviewDenied = accessDenied(overviewQuery.error);
  const binding = overviewDenied ? undefined : overviewQuery.data?.binding;
  const territoryQuery = useQuery({
    queryKey: [...territoryKey, binding, overviewQuery.data?.revision, turn],
    enabled: Boolean(binding && overviewQuery.data?.state === "linked"),
    queryFn: async () => {
      const response = await callCallable<Record<string, unknown>, { territory: Territory }>(
        "mandatoMyResult",
        { version: 1, action: "territory", turn, year: binding?.year },
      );
      if (!response.territory) throw new Error("Distribuição territorial indisponível.");
      return response.territory;
    },
  });
  const denied = overviewDenied || accessDenied(territoryQuery.error);
  useEffect(() => {
    if (denied) markSessionRevoked("ACTION_FORBIDDEN");
  }, [denied, markSessionRevoked]);
  const data = denied ? null : overviewQuery.data ?? null;
  const territory = denied ? null : territoryQuery.data ?? null;
  useEffect(() => {
    pending.current = null;
    setUncertain(false);
    setSetup(false);
    setSelection(null);
    return () => {
      generation.current++;
    };
  }, [turn, year]);
  async function search(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSetupError(null);
    setSelection(null);
    const current = generation.current;
    try {
      const result = await callCallable<Record<string, unknown>, NonNullable<typeof selection>>(
        "mandatoMyResult",
        {
          version: 1,
          action: "searchCandidate",
          office: Number(office),
          uf,
          number,
        },
      );
      if (current === generation.current) setSelection(result);
    } catch {
      if (current === generation.current)
        setSetupError(
          "Não foi possível confirmar essa candidatura no TSE. Confira os dados e tente novamente.",
        );
    } finally {
      if (current === generation.current) setSaving(false);
    }
  }
  async function save() {
    if (!selection && !pending.current) return;
    const current = generation.current;
    setSaving(true);
    setSetupError(null);
    try {
      let confirmed = false;
      if (pending.current) {
        const receipt = await callCallable<Record<string, unknown>, { status: string }>(
          "mandatoMyResult",
          { version: 1, action: "inspectOperation", operationId: pending.current.operationId },
        );
        confirmed = receipt.status === "completed";
      } else
        pending.current = {
          operationId: generateOperationId(),
          binding: selection!.binding,
          expectedRevision: selection!.revision,
        };
      if (!confirmed)
        await callCallable("mandatoMyResult", {
          version: 1,
          action: "saveBinding",
          ...pending.current,
        });
      if (current !== generation.current) {
        await queryClient.invalidateQueries({ queryKey: queryRoot });
        return;
      }
      pending.current = null;
      setUncertain(false);
      setSetup(false);
      setSelection(null);
      await queryClient.invalidateQueries({ queryKey: overviewKey });
      await queryClient.invalidateQueries({ queryKey: territoryKey });
    } catch (error) {
      if (current === generation.current) {
        const unknown = !(error instanceof BackendCallableError) || error.isUncertain;
        setUncertain(unknown);
        if (!unknown) {
          pending.current = null;
          setSelection(null);
        }
        setSetupError(
          unknown
            ? "O vínculo ainda não foi confirmado. Consulte o resultado antes de tentar alterar os dados."
            : "O vínculo não foi salvo. Consulte a candidatura novamente para obter a revisão atual.",
        );
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <MyResultOverview
        data={data}
        loading={overviewQuery.isPending}
        refreshing={Boolean(data && overviewQuery.isFetching)}
        error={overviewQuery.isError && !denied
          ? data ? "Não foi possível atualizar. Exibindo o último resultado." : "Não foi possível consultar Meu Resultado. Tente novamente."
          : null}
        year={year}
        turn={turn}
        canManage={canManage}
        busy={saving}
        territory={territory}
        territoryLoading={territoryQuery.isFetching}
        territoryError={!denied && territoryQuery.isError}
        onYear={(value) => setElectionFilters(value, 1)}
        onTurn={(value) => setElectionFilters(year, value)}
        onRefresh={() => void queryClient.invalidateQueries({ queryKey: queryRoot })}
        onConfigure={() => {
          setSetup(true);
          setSetupError(null);
        }}
        onTerritory={() => { if (binding) void territoryQuery.refetch(); }}
      />
      <Modal
        open={setup}
        onClose={() => !saving && !uncertain && setSetup(false)}
        title="Vincular candidatura · 2026"
      >
        {setupError && (
          <p role="alert" className="mb-3 text-body-sm text-light-error dark:text-dark-error">
            {setupError}
          </p>
        )}
        <form onSubmit={(event) => void search(event)} className="flex flex-col gap-3">
          <fieldset
            disabled={saving || uncertain}
            className="flex flex-col gap-3 disabled:opacity-50"
            onChange={() => setSelection(null)}
          >
            <label className="text-label-sm">
              Cargo
              <select
                aria-label="Cargo"
                className={fieldClass}
                value={office}
                onChange={(event) => setOffice(event.target.value)}
              >
                {offices.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-label-sm">
              UF
              <select
                aria-label="UF"
                className={fieldClass}
                value={uf}
                onChange={(event) => setUf(event.target.value)}
              >
                {states.map((state) => (
                  <option key={state} value={state}>
                    {state.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-label-sm">
              Número do candidato
              <input
                className={fieldClass}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
                required
                pattern="[0-9]{2,5}"
              />
            </label>
            <button
              type="submit"
              className="rounded prime-gradient px-4 py-2 text-label-sm text-light-on-primary"
            >
              {saving ? "Consultando..." : "Consultar candidatura no TSE"}
            </button>
          </fieldset>
          {selection && (
            <GlassPanel className="p-4">
              <strong>{selection.candidate.name}</strong>
              <p className="mt-2 text-body-sm">
                {selection.candidate.party} · {selection.binding.uf.toUpperCase()} ·{" "}
                {selection.binding.number}
              </p>
              <p className="mt-2 text-body-sm">
                Confira os dados antes de vincular esta candidatura ao gabinete.
              </p>
            </GlassPanel>
          )}
          {(selection || uncertain) && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded prime-gradient px-4 py-2 text-label-sm text-light-on-primary disabled:opacity-50"
            >
              {saving
                ? "Confirmando..."
                : uncertain
                  ? "Consultar resultado da operação"
                  : "Confirmar vínculo da candidatura"}
            </button>
          )}
        </form>
      </Modal>
    </>
  );
}
