"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel, PageHeader, AvatarInitials } from "@/components/ui/SpatialPrimitives";
import { callCallable } from "@/lib/backend/callables";
import { directoryError, getLeader, offices } from "@/lib/backend/political-directory";
import { DiretorioLiderancasView } from "./LeaderDirectoryViews";
import type { AmendmentRow } from "@/lib/backend/amendments";
import { money } from "@/lib/budgetDashboardData";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import type { ListedAmendment } from "./AmendmentConsultationResults";
import { LegacyAmendmentTable } from "./LegacyAmendmentTable";
import "./AmendmentLegacyCard.css";

export { DiretorioLiderancasView };

type Page<T> = { items: T[]; nextAfterId: string | null };
type Relation = { relationId: string; summary: ListedAmendment | null };
const button = "rounded-md px-3 py-2 atomic-border text-label-sm text-light-primary dark:text-dark-primary";
const political = <T,>(action: string, params: Record<string, unknown> = {}) =>
  callCallable<Record<string, unknown>, T>("mandatoPoliticalRelations", { version: 1, action, ...params });

export function PerfilLiderancaView({ leaderId }: { leaderId?: string }) {
  return leaderId ? <Profile id={leaderId} /> : <DiretorioLiderancasView />;
}
function Profile({ id }: { id: string }) {
  const router = useRouter();
  const { hasPermission, sessionRevoked, leaderDirectoryReturn } = useMandato(),
    client = useQueryClient();
  const [tab, setTab] = useState(false);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [id]);
  const allowed = !sessionRevoked && hasPermission("politica.liderancas.read");
  const leader = useQuery({
    queryKey: ["leaders", id],
    enabled: allowed,
    queryFn: () => getLeader(id),
  });
  const budget =
    allowed && hasPermission("orcamento.emendas.read") && leader.isSuccess;
  const options = {
    queryKey: ["amendments", "leadership", id],
    initialPageParam: "",
    staleTime: 60_000,
    queryFn: ({ pageParam }: { pageParam: string }) =>
      political<Page<Relation>>(
        "listAmendmentSummaries",
        { leaderId: id, ...(pageParam ? { afterId: pageParam } : {}) },
      ),
    getNextPageParam: (last: Page<Relation>) => last.nextAfterId ?? undefined,
  };
  const list = useInfiniteQuery({ ...options, enabled: budget && tab });
  const prefetch = () => {
    if (budget) void client.prefetchInfiniteQuery(options);
  };
  if (!allowed) return <p role="alert">Acesso indisponível.</p>;
  if (leader.isError) {
    const failure = directoryError(leader.error, true);
    return <GlassPanel className="p-4">
      <p role="alert">{failure.message}</p>
      {failure.retry && <SpatialButton variant="outline" type="button" className={button} onClick={() => void leader.refetch()}>Tentar novamente</SpatialButton>}
    </GlassPanel>;
  }
  if (!leader.data) return <LoadingIndicator>Carregando perfil…</LoadingIndicator>;
  return (
    <section className="space-y-4">
      <SpatialButton variant="outline" type="button" className={button} onClick={() => {
        if (leaderDirectoryReturn.current?.leaderId === id) router.back();
        else router.push("/diretorio-liderancas");
      }}>Voltar ao diretório</SpatialButton>
      <PageHeader
        title={leader.data.name}
        description={[leader.data.municipalityNameDeclared, leader.data.uf]
          .filter(Boolean)
          .join(" · ")}
      />
      <GlassPanel className="p-4">
        <div className="mb-4 flex items-center gap-3">
          <AvatarInitials name={leader.data.name} size="lg" />
          <p>{leader.data.officeDeclared ? offices[leader.data.officeDeclared] : "Cargo não declarado"}</p>
        </div>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div><dt>Localidade declarada</dt><dd>{[leader.data.municipalityNameDeclared, leader.data.uf].filter(Boolean).join(" / ") || "Não informada"}</dd></div>
          <div><dt>Partido declarado</dt><dd>{leader.data.partyDeclared || "Não informado"}</dd></div>
          <div><dt>Situação</dt><dd>{leader.data.active ? "Ativa" : "Inativa"}</dd></div>
        </dl>
      </GlassPanel>
      {budget && (
        <div>
          <SpatialButton variant="outline"
            className={button}
            aria-expanded={tab}
            onClick={() => setTab(!tab)}
            onMouseEnter={prefetch}
            onFocus={prefetch}
          >
            Emendas
          </SpatialButton>
        </div>
      )}
      {budget &&
        tab &&
        (list.isError ? (
          <p role="alert">
            {list.error.message}{" "}
            <SpatialButton variant="outline" onClick={() => void list.refetch()}>
              Tentar novamente
            </SpatialButton>
          </p>
        ) : list.isPending ? (
          <LoadingIndicator>Carregando vínculos de emendas…</LoadingIndicator>
        ) : (
          <>
            {list.data.pages
              .flatMap((p) => p.items)
              .map((link) =>
                link.summary ? (
                  <LinkedCard key={link.relationId} leaderId={id} link={link} />
                ) : (
                  <p key={link.relationId}>
                    Referência de emenda indisponível.
                  </p>
                ),
              )}
            {!list.data.pages[0].items.length && (
              <p>Nenhuma emenda vinculada pelo gabinete.</p>
            )}
            {list.hasNextPage && (
              <SpatialButton variant="outline"
                className={button}
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Carregar mais vínculos
              </SpatialButton>
            )}
          </>
        ))}
    </section>
  );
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
