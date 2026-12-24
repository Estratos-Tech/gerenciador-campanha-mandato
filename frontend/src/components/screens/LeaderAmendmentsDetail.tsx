"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { GlassPanel } from "@/components/ui/SpatialPrimitives";
import { callCallable } from "@/lib/backend/callables";
import type { AmendmentRow } from "@/lib/backend/amendments";
import { money } from "@/lib/budgetDashboardData";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import type { ListedAmendment } from "./AmendmentConsultationResults";
import { LegacyAmendmentTable } from "./LegacyAmendmentTable";
import "./AmendmentLegacyCard.css";

type Page<T> = { items: T[]; nextAfterId: string | null };
type Relation = { relationId: string; summary: ListedAmendment | null };
const button = "rounded-md px-3 py-2 atomic-border text-label-sm text-light-primary dark:text-dark-primary";
const political = <T,>(action: string, params: Record<string, unknown> = {}) =>
  callCallable<Record<string, unknown>, T>("mandatoPoliticalRelations", { version: 1, action, ...params });

export function LeaderAmendmentsDetail({ leaderId }: { leaderId: string }) {
  const options = {
    queryKey: ["amendments", "leadership", leaderId],
    initialPageParam: "",
    staleTime: 60_000,
    queryFn: ({ pageParam }: { pageParam: string }) => political<Page<Relation>>(
      "listAmendmentSummaries", { leaderId, ...(pageParam ? { afterId: pageParam } : {}) },
    ),
    getNextPageParam: (last: Page<Relation>) => last.nextAfterId ?? undefined,
  };
  const list = useInfiniteQuery(options);
  if (list.isError) return <p role="alert">{list.error.message} <SpatialButton variant="outline" onClick={() => void list.refetch()}>Tentar novamente</SpatialButton></p>;
  if (list.isPending) return <LoadingIndicator>Carregando vínculos de emendas…</LoadingIndicator>;
  return <div className="grid gap-3">
    <p>Pagamentos publicados das emendas vinculadas, quando disponíveis. O vínculo é uma declaração do gabinete.</p>
    {list.data.pages.flatMap(page => page.items).map(link => link.summary
      ? <LinkedCard key={link.relationId} leaderId={leaderId} link={link} />
      : <p key={link.relationId}>Referência de emenda indisponível.</p>)}
    {!list.data.pages[0].items.length && <p>Nenhuma emenda vinculada pelo gabinete.</p>}
    {list.hasNextPage && <SpatialButton variant="outline" className={button} disabled={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}>Carregar mais vínculos</SpatialButton>}
  </div>;
}
function LinkedCard({ leaderId, link }: { leaderId: string; link: Relation }) {
  const row = link.summary!,
    client = useQueryClient(),
    [open, setOpen] = useState(false);
  const options = {
    queryKey: [
      "amendments",
      "leadership",
      leaderId,
      link.relationId,
      row.revision,
    ],
    staleTime: 60_000,
    queryFn: () =>
      political<{ row: AmendmentRow }>(
        "getAmendmentDetail",
        { leaderId, relationId: link.relationId, revision: row.revision },
      ),
  };
  const detail = useQuery({ ...options, enabled: open });
  if (detail.isError && ["permission-denied","unauthenticated","not-found"].includes((detail.error as {code?:string}).code ?? "")) {
    return <p role="alert">Referência de emenda indisponível.</p>;
  }
  return (
    <GlassPanel className="space-y-2 p-4">
      <h2 className="font-semibold">
        Emenda {row.code} · {row.year}
      </h2>
      <p>Vínculo declarado pelo gabinete</p>
      <p>{row.card?.summary}</p>
      <p>
        Pagamento publicado da emenda ·{" "}
        {row.paid == null ? "Sem total confirmado" : money(row.paid)}
      </p>
      <SpatialButton variant="outline"
        className={button}
        aria-expanded={open}
        onFocus={() => void client.prefetchQuery(options)}
        onMouseEnter={() => void client.prefetchQuery(options)}
        onClick={() => setOpen(!open)}
      >
        Ver detalhes
      </SpatialButton>
      {open &&
        (detail.isError ? (
          <p role="alert">
            {detail.error.message}{" "}
            <SpatialButton variant="outline" onClick={() => void detail.refetch()}>
              Tentar novamente
            </SpatialButton>
          </p>
        ) : detail.data ? (
          <div className="legacy-emendaments">
            <LegacyAmendmentTable
              amendment={row.code}
              view={prototypeAmendment(legacyAmendment(detail.data.row))}
            />
          </div>
        ) : (
          <LoadingIndicator>Carregando propostas e documentos…</LoadingIndicator>
        ))}
    </GlassPanel>
  );
}
