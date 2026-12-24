"use client";
import { SpatialButton } from "@/design-system";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { Bookmark } from "lucide-react";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { legislative } from "./legislative-client";
import { useLegislativePage } from "./use-legislative-page";
import { ServerPagination } from "./ServerPagination";
import type { PropositionTarget } from "./legislative-tracking-panels";

export function InterestButton({ target }: { target: PropositionTarget }) {
  const { user, accessContext, navigationContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const client = useQueryClient();
  const canWrite = navigationContext?.effectivePermissionIds.includes(
    "legislativo.monitores.manage",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [command, setCommand] = useState<Record<string, unknown> | null>(null);
  const state = useQuery({
    queryKey: ["legislative", user?.uid, tenantId, "interest", target.house, target.id],
    queryFn: () =>
      legislative<{ interested: boolean; revision: number }>("getInterest", {
        house: target.house,
        propositionId: target.id,
      }),
    enabled: Boolean(tenantId),
    staleTime: 30_000,
  });
  async function toggle() {
    if (!state.data) return;
    const next = command ?? {
      house: target.house,
      propositionId: target.id,
      interested: !state.data.interested,
      expectedRevision: state.data.revision,
      operationId: generateOperationId(),
    };
    setCommand(next);
    setBusy(true);
    setError("");
    try {
      const receipt = await legislative<{ status: string }>("saveInterest", next);
      if (receipt.status !== "completed") throw Error("Gravação ainda não confirmada.");
      setCommand(null);
      await client.invalidateQueries({ queryKey: ["legislative", user?.uid, tenantId] });
    } catch (cause) {
      const normalized = normalizeCallableError(cause);
      if (!normalized.isUncertain) setCommand(null);
      setError(
        normalized.isUncertain
          ? "Resultado ainda não confirmado. Confirme a mesma gravação."
          : normalized.message,
      );
      if (normalized.code === "aborted") void state.refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="legislative-notice space-y-3">
      {state.isPending ? (
        <p role="status">Consultando vínculo de interesse…</p>
      ) : state.isError ? (
        <div>
          <p role="alert">Não foi possível conferir o interesse do gabinete.</p>
          <SpatialButton variant="outline" className="legislative-button" type="button" onClick={() => void state.refetch()}>
            Tentar novamente
          </SpatialButton>
        </div>
      ) : (
        <>
          <p>
            {state.data?.interested
              ? "Projeto salvo como interesse do gabinete."
              : "Projeto sem vínculo de interesse salvo."}{" "}
            A seleção é independente da autoria.
          </p>
          {canWrite && (
            <SpatialButton variant="outline"
              type="button"
              disabled={busy}
              className="legislative-button"
              onClick={() => void toggle()}
            >
              {busy
                ? "Salvando…"
                : command
                  ? "Confirmar gravação"
                  : state.data?.interested
                    ? "Remover dos interesses"
                    : "Salvar como interesse"}
            </SpatialButton>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-light-error dark:text-dark-error">
          {error}
        </p>
      )}
    </div>
  );
}

type Interest = {
  id: string;
  house: "camara" | "senado";
  propositionId: string;
  interested: boolean;
};
export function LegislativeInterests() {
  const list = useLegislativePage<Interest>("listInterests");
  return (
    <section className="legislative-interests" aria-label="Interesses do gabinete">
      <h2><Bookmark size={16} aria-hidden="true" />Interesses do gabinete</h2>
      {list.isPending ? (
        <p role="status">Carregando interesses…</p>
      ) : list.isError ? (
        <div>
          <p role="alert">Não foi possível carregar os interesses.</p>
          <SpatialButton variant="outline" className="legislative-button" type="button" onClick={() => void list.refetch()}>
            Tentar novamente
          </SpatialButton>
        </div>
      ) : (
        <>
          <ul>
            {list.data?.items
              .filter((item) => item.interested)
              .map((item) => (
                <li key={item.id}>
                  <Link
                    className="legislative-interest-chip"
                    href={
                      "/pesquisa-legislativa?" +
                      new URLSearchParams({ house: item.house, id: item.propositionId })
                    }
                  >
                    {item.house === "camara" ? "Câmara" : "Senado"} · ID oficial{" "}
                    <span className="font-mono">{item.propositionId}</span>
                    <span className="sr-only">Consultar tramitação</span>
                  </Link>
                </li>
              ))}
          </ul>
          {!list.data?.items.length && <p className="text-label-sm">Nenhum interesse registrado.</p>}
          {!!list.data?.items.length && !list.data.items.some((item) => item.interested) && (
            <p>Nenhum interesse ativo nesta página.</p>
          )}
        </>
      )}
      <ServerPagination
        label="Páginas de interesses"
        page={list.page}
        hasMore={Boolean(list.data?.nextAfterId)}
        busy={list.isFetching}
        previous={list.previous}
        next={list.next}
      />
    </section>
  );
}
