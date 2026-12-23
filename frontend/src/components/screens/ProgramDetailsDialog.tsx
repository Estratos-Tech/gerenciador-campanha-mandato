"use client";
import { SpatialButton } from "@/design-system";
import { amendmentErrorMessage } from "@/lib/backend/amendments";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useMandato } from "../MandatoProvider";
import { ConsultationDialog } from "../ui/ConsultationDialog";
import { LoadingIndicator } from "../ui/LoadingIndicator";
import {
  programDetails,
  programStatuses,
  officialProgramUrl,
  repairProgramPayload,
  type TransferProgram,
} from "@/lib/backend/programs";

const box =
  "space-y-3 rounded-md atomic-border translucent-surface bg-light-surface-variant/40 p-3";
const action =
  "text-label-lg text-light-primary underline underline-offset-2 dark:text-dark-primary";
const date = (value?: string) =>
  value ? value.slice(0, 10).split("-").reverse().join("/") : "Não informada";
type Program = Pick<TransferProgram, "sourceId" | "code" | "year"> &
  Partial<TransferProgram>;
export const programDetailKey = ["programs", "detail"] as const;

export function useProgramDetailOptions(p: Program, notificationId?: string) {
  const {
    user,
    accessContext,
    navigationContext,
    snapshotTimestamp,
    hasPermission,
    sessionRevoked,
    refreshSessionContext,
  } = useMandato();
  const tenant = accessContext?.workspace?.tenantId;
  const allowed =
    !!tenant &&
    !!user &&
    !sessionRevoked &&
    hasPermission("orcamento.emendas.read");
  const options = queryOptions({
    queryKey: [
      ...programDetailKey,
      user?.uid,
      tenant,
      navigationContext?.policyRevision,
      navigationContext?.memberRevision,
      p.year,
      p.sourceId,
      p.code,
      notificationId ?? null,
      snapshotTimestamp,
    ],
    staleTime: 300_000,
    retry: false,
    queryFn: async () => {
      try {
        return await programDetails(tenant!, p, notificationId);
      } catch (error) {
        if (
          ["permission-denied", "unauthenticated"].includes(
            (error as any)?.code,
          )
        )
          void refreshSessionContext();
        throw error;
      }
    },
  });
  return { allowed, options, snapshotTimestamp };
}

export function ProgramContent({
  program: raw,
  notificationId,
  linked = true,
}: {
  program: Program;
  notificationId?: string;
  linked?: boolean;
}) {
  const p = repairProgramPayload(raw);
  const { allowed, options } = useProgramDetailOptions(p, notificationId);
  const enabled = allowed && linked && !!p.sourceId;
  const detail = useQuery({ ...options, enabled });
  const d = enabled && !detail.isError ? detail.data : undefined;
  const url = officialProgramUrl(d?.sourceUrl || p.sourceUrl || "");
  if (!allowed)
    return <p role="alert">Seu acesso a este programa está indisponível.</p>;
  return (
    <article className={box}>
      {enabled && detail.isPending ? (
        <LoadingIndicator>Carregando detalhes oficiais…</LoadingIndicator>
      ) : enabled && detail.isError ? (
        <div role="alert">
          <p>
            Detalhes do programa indisponíveis.{" "}
            {amendmentErrorMessage(detail.error)}
          </p>
          <SpatialButton variant="outline" className={action} onClick={() => void detail.refetch()}>
            Tentar novamente
          </SpatialButton>
        </div>
      ) : (
        <>
          <section>
            <h5 className="font-semibold">Descrição</h5>
            <p className="whitespace-pre-wrap break-words">
              {d?.description ||
                "Descrição não publicada no recorte disponível."}
            </p>
          </section>
          {d && (
            <>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[
                  [
                    "Órgão",
                    [d.ministryCode, d.ministry].filter(Boolean).join(" · "),
                  ],
                  ["Executor", d.executor],
                  [
                    "Ação orçamentária",
                    [d.actionCode, d.budgetAction].filter(Boolean).join(" · "),
                  ],
                  ["Situação publicada", d.situation],
                  ["Publicação", date(d.publicationDate)],
                  ["Disponibilização", date(d.availabilityDate)],
                  ["Ano de disponibilização", d.availabilityYear],
                  ["Instrumentos", d.instruments?.join(", ")],
                  [
                    "Naturezas jurídicas elegíveis",
                    d.eligibilities?.join(", "),
                  ],
                  ["UFs publicadas", d.states?.join(", ")],
                  ["Qualificação", d.qualification],
                  [
                    "Chamamento de projetos",
                    d.callForProjects === undefined
                      ? "Não informado"
                      : d.callForProjects
                        ? "Sim"
                        : "Não",
                  ],
                  [
                    "Programa de emendas",
                    d.amendmentProgram === undefined
                      ? "Não informado"
                      : d.amendmentProgram
                        ? "Sim"
                        : "Não",
                  ],
                  [
                    "Subtipo",
                    [d.subtypeId, d.subtypeName, d.subtypeModality]
                      .filter(Boolean)
                      .join(" · "),
                  ],
                  [
                    "Projeto estruturante de calamidade",
                    d.temporaryCalamityProject === undefined
                      ? "Não informado"
                      : d.temporaryCalamityProject
                        ? "Sim"
                        : "Não",
                  ],
                  ["Propostas publicadas", d.proposalCount],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {label}
                    </dt>
                    <dd className="whitespace-pre-wrap break-words font-medium">
                      {value === "" || value == null ? "Não informado" : value}
                    </dd>
                  </div>
                ))}
              </dl>
              {[
                ["Observações", d.observation],
                ["Critérios de seleção", d.selectionCriteria],
                ["Descrição do subtipo", d.subtypeDescription],
              ].map(([label, value]) => (
                <section key={label}>
                  <h5 className="font-semibold">{label}</h5>
                  <p className="whitespace-pre-wrap break-words">
                    {value || "Não informado"}
                  </p>
                </section>
              ))}
              <section>
                <h5 className="font-semibold">Janelas e prazos</h5>
                {d.windows?.length ? (
                  d.windows.map((w, i) => (
                    <p key={i} className="mt-2 whitespace-pre-wrap">
                      {w.label} · {date(w.startDate)} a {date(w.endDate)} ·{" "}
                      {programStatuses[w.status] || "Situação não informada"} ·{" "}
                      {w.daysToDeadline == null
                        ? "Prazo não informado"
                        : `${w.daysToDeadline} dia(s)`}
                      {w.sourceExpiration ? ` · ${w.sourceExpiration}` : ""}
                    </p>
                  ))
                ) : (
                  <p>Não informados.</p>
                )}
              </section>
            </>
          )}
        </>
      )}
      {p.matches?.length ? (
        <section>
          <h5 className="font-semibold">Vínculos com emendas</h5>
          <p>{p.rpEvidence}</p>
          {p.matches.map((m, i) => (
            <p key={i}>
              {m.amendment} ·{" "}
              {m.kind === "explicit"
                ? "Vínculo oficial publicado"
                : "Possível correspondência por ação orçamentária"}
              {m.proponentName ? ` · ${m.proponentName}` : ""}
            </p>
          ))}
        </section>
      ) : null}
      {url && (
        <a className={action} href={url} target="_blank" rel="noreferrer">
          Abrir registro oficial
        </a>
      )}
    </article>
  );
}
export function ProgramDetailsDialog({
  program,
  notificationId,
  close,
}: {
  program: Program;
  notificationId?: string;
  close: () => void;
}) {
  return (
    <ConsultationDialog
      title={repairProgramPayload(program.name || `Programa ${program.code}`)}
      subtitle={`Programa ${program.code} · ${program.year} · conteúdo publicado na fonte oficial`}
      close={close}
    >
      <ProgramContent program={program} notificationId={notificationId} />
    </ConsultationDialog>
  );
}
