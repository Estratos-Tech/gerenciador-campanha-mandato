"use client";
import Link from "next/link";
import { useState } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { callCallable } from "@/lib/backend/callables";
import type { AmendmentRow } from "@/lib/backend/amendments";
import { money } from "@/lib/budgetDashboardData";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import type { ListedAmendment } from "./AmendmentConsultationResults";
import { LegacyAmendmentTable } from "./LegacyAmendmentTable";
import "./AmendmentLegacyCard.css";

type Leader = {
  id: string;
  name: string;
  uf: string | null;
  municipalityNameDeclared: string | null;
};
type Page<T> = { items: T[]; nextAfterId: string | null };
type Relation = { relationId: string; summary: ListedAmendment | null };
const button =
  "rounded-md px-3 py-2 atomic-border text-label-sm text-light-primary dark:text-dark-primary";
const political = <T,>(
  action: string,
  params: Record<string, unknown> = {},
  relations = false,
) =>
  callCallable<Record<string, unknown>, T>(
    relations ? "mandatoPoliticalRelations" : "mandatoPolitical",
    { version: 1, action, ...params },
  );

export function DiretorioLiderancasView() {
  const { hasPermission, sessionRevoked } = useMandato();
  const [search, setSearch] = useState("");
  const list = useInfiniteQuery({
    queryKey: ["leaders", "directory"],
    initialPageParam: "",
    enabled: !sessionRevoked && hasPermission("politica.liderancas.read"),
    queryFn: ({ pageParam }) =>
      political<Page<Leader>>(
        "listLeaders",
        pageParam ? { afterId: pageParam } : {},
      ),
    getNextPageParam: (last) => last.nextAfterId ?? undefined,
  });
  if (sessionRevoked || !hasPermission("politica.liderancas.read"))
    return <p role="alert">Acesso indisponível.</p>;
  const items = list.data?.pages
    .flatMap((p) => p.items)
    .filter((l) =>
      [l.name, l.municipalityNameDeclared, l.uf]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
    );
  return (
    <section className="space-y-4">
      <PageHeader
        title="Diretório de Lideranças"
        description="Selecione uma liderança para consultar seu dossiê."
      />
      <input
        className={button}
        aria-label="Buscar nas lideranças carregadas"
        placeholder="Buscar nas lideranças carregadas"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {list.isPending && <p role="status">Carregando lideranças…</p>}
      {list.isError ? (
        <p role="alert">
          {list.error.message}{" "}
          <button onClick={() => void list.refetch()}>Tentar novamente</button>
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {items?.map((l) => (
              <GlassPanel key={l.id} className="p-4">
                <Link
                  className="font-semibold underline"
                  href={"/liderancas/" + encodeURIComponent(l.id)}
                >
                  {l.name}
                </Link>
                <p>
                  {[l.municipalityNameDeclared, l.uf]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </GlassPanel>
            ))}
          </div>
          {items?.length === 0 && <p>Nenhuma liderança nesta seleção.</p>}
          {list.hasNextPage && (
            <button
              className={button}
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Carregar mais lideranças
            </button>
          )}
        </>
      )}
    </section>
  );
}
export function PerfilLiderancaView({ leaderId }: { leaderId?: string }) {
  return leaderId ? <Profile id={leaderId} /> : <DiretorioLiderancasView />;
}
function Profile({ id }: { id: string }) {
  const { hasPermission, sessionRevoked } = useMandato(),
    client = useQueryClient();
  const [tab, setTab] = useState(false);
  const allowed = !sessionRevoked && hasPermission("politica.liderancas.read");
  const leader = useQuery({
    queryKey: ["leaders", id],
    enabled: allowed,
    queryFn: () => political<Leader>("getLeader", { leaderId: id }),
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
        true,
      ),
    getNextPageParam: (last: Page<Relation>) => last.nextAfterId ?? undefined,
  };
  const list = useInfiniteQuery({ ...options, enabled: budget && tab });
  const prefetch = () => {
    if (budget) void client.prefetchInfiniteQuery(options);
  };
  if (!allowed || leader.isError)
    return (
      <p role="alert">{leader.error?.message || "Acesso indisponível."}</p>
    );
  if (!leader.data) return <p role="status">Carregando perfil…</p>;
  return (
    <section className="space-y-4">
      <PageHeader
        title={leader.data.name}
        description={[leader.data.municipalityNameDeclared, leader.data.uf]
          .filter(Boolean)
          .join(" · ")}
      />
      <Link href="/diretorio-liderancas" className="underline">
        Voltar ao diretório
      </Link>
      {budget && (
        <div>
          <button
            className={button}
            aria-expanded={tab}
            onClick={() => setTab(!tab)}
            onMouseEnter={prefetch}
            onFocus={prefetch}
          >
            Emendas
          </button>
        </div>
      )}
      {budget &&
        tab &&
        (list.isError ? (
          <p role="alert">
            {list.error.message}{" "}
            <button onClick={() => void list.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : list.isPending ? (
          <p role="status">Carregando vínculos de emendas…</p>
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
              <button
                className={button}
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Carregar mais vínculos
              </button>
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
        true,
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
      <button
        className={button}
        aria-expanded={open}
        onFocus={() => void client.prefetchQuery(options)}
        onMouseEnter={() => void client.prefetchQuery(options)}
        onClick={() => setOpen(!open)}
      >
        Ver detalhes
      </button>
      {open &&
        (detail.isError ? (
          <p role="alert">
            {detail.error.message}{" "}
            <button onClick={() => void detail.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : detail.data ? (
          <div className="legacy-emendaments">
            <LegacyAmendmentTable
              amendment={row.code}
              view={prototypeAmendment(legacyAmendment(detail.data.row))}
            />
          </div>
        ) : (
          <p role="status">Carregando propostas e documentos…</p>
        ))}
    </GlassPanel>
  );
}
