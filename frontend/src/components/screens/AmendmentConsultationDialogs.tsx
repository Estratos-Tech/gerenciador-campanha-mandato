"use client";
import { SpatialButton } from "@/design-system";

import {ConsultationDialog} from "../ui/ConsultationDialog";
import {ProgramContent} from "./ProgramDetailsDialog";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { amendmentsCall, type AmendmentRow } from "@/lib/backend/amendments";
import { officialProgramUrl, programDetails } from "@/lib/backend/programs";
import {
  validBeneficiaryProfile,
  maskBeneficiaryCnpj,
  type BeneficiaryProfile,
} from "@/lib/beneficiaries";
import {
  dateKey,
  displayDate,
  evidenceId,
  sourceName,
  type Observation,
  type Party,
} from "@/lib/amendment-consultation";
import { Badge } from "@/components/ui/SpatialPrimitives";
import { readableAmendmentText } from "@/lib/legacy-amendments/amendment-display-text";

const box =
  "space-y-1 rounded-md atomic-border translucent-surface bg-light-surface-variant/40 p-3";
const category =
  "mb-2 font-semibold text-label-sm uppercase text-light-outline dark:text-dark-outline";
const action =
  "text-label-lg text-light-primary underline underline-offset-2 dark:text-dark-primary";
export const beneficiaryUrl = (document: string, year: number) =>
  `/beneficiarios-entidades?cnpj=${document}&exercicio=${year}`;

export {ConsultationDialog} from "../ui/ConsultationDialog";
export function DescriptionDialog({
  code,
  year,
  programs,
  parties,
  detailStatus,
  close,
}: {
  code: string;
  year: number;
  programs: AmendmentRow["programIdentities"];
  parties: Party[];
  detailStatus?: React.ReactNode;
  close: () => void;
}) {
  const objects = parties.flatMap((party) =>
    party.operations.flatMap((op) => {
      const texts = new Map<string, Set<string>>();
      for (const r of op.records) {
        const text = r.object?.trim();
        if (!text) continue;
        if (!texts.has(text)) texts.set(text, new Set());
        texts.get(text)!.add(sourceName(r.source));
      }
      return [...texts].map(([text, sources]) => ({
        key: JSON.stringify([party.key, op.key, text]),
        text,
        sources: [...sources],
        name: party.name,
        label: op.kind + " " + (op.number || "sem número publicado"),
      }));
    }),
  );
  return (
    <ConsultationDialog
      title={`Descrições · emenda ${code}`}
      subtitle="Textos publicados pelas fontes vinculadas a esta emenda."
      close={close}
    >
      <section>
        <h3 className={category}>Programas publicados</h3>
        <div className="space-y-2">
          {programs?.length ? (
            programs.map((p) => (
              <ProgramContent key={p.key || p.code} program={{...p,sourceId:p.sourceId||"",year}} linked={p.source==="transferegov"&&!!p.sourceId} />
            ))
          ) : (
            <p>Programa sem vínculo identificado.</p>
          )}
        </div>
      </section>
      <section>
        <h3 className={category}>Objetos das propostas</h3>
        <div className="space-y-2">
          {detailStatus ||
            (objects.length ? (
              objects.map((o) => (
                <article className={box} key={o.key}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-mono text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {o.label}
                    </h4>
                    <Badge tone="secondary">{o.sources.join(" · ")}</Badge>
                  </div>
                  <p>{o.name}</p>
                  <p className="whitespace-pre-line">{o.text}</p>
                </article>
              ))
            ) : (
              <p>Nenhum objeto de proposta publicado no retrato.</p>
            ))}
        </div>
      </section>
    </ConsultationDialog>
  );
}

export function TimelineDialog({
  code,
  records,
  detailStatus,
  close,
}: {
  code: string;
  records: Observation[];
  detailStatus?: React.ReactNode;
  close: () => void;
}) {
  const [track, setTrack] = useState("Todas");
  const tracks = (source: string) =>
    source === "siop"
      ? "SIOP"
      : source === "investsus-fns"
        ? "FNS"
        : "Execução";
  const events = records
    .flatMap((r) => [
      ...(r.date
        ? [
            {
              key: evidenceId(r),
              source: r.source,
              date: r.date,
              title: readableAmendmentText(r.status || "Registro publicado"),
              record:
                r.documentCode || r.proposalNumber || r.proposalId || r.id,
              detail: readableAmendmentText(r.detail || ""),
            },
          ]
        : []),
      ...(r.proposalBankOrders || [])
        .filter((o) => o.date)
        .map((o) => ({
          key: evidenceId(r) + ":" + o.number,
          source: r.source,
          date: o.date,
          title: "Ordem bancária da proposta",
          record: o.number,
          detail: "Data de criação no SIAFI.",
        })),
    ])
    .filter((e) => track === "Todas" || tracks(e.source) === track)
    .sort(
      (a, b) =>
        dateKey(a.date).localeCompare(dateKey(b.date)) ||
        a.key.localeCompare(b.key),
    );
  return (
    <ConsultationDialog
      title={`Linha do tempo · emenda ${code}`}
      subtitle="Eventos datados publicados pelas fontes, em ordem cronológica. Cada evento conserva o vínculo publicado com a emenda ou a proposta."
      toolbar={
        <div
          role="group"
          aria-label="Trilhas da linha do tempo"
          className="flex flex-wrap gap-2"
        >
          {["Todas", "SIOP", "FNS", "Execução"].map((t) => (
            <SpatialButton variant="primary"
              key={t}
              aria-pressed={t === track}
              onClick={() => setTrack(t)}
              className={`rounded-full px-3 py-1 text-label-sm ${t === track ? "prime-gradient text-light-on-primary shadow-soft-btn" : "bg-light-surface-variant text-light-on-surface-variant hover:text-light-on-surface dark:bg-dark-surface-variant dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface"}`}
            >
              {t}
            </SpatialButton>
          ))}
        </div>
      }
      close={close}
    >
      <ol className="relative ml-2.5 flex flex-col gap-4 border-l-2 border-light-outline-variant dark:border-dark-outline-variant">
        {events.map((e) => (
          <li key={e.key} className="relative pl-5">
            <span
              aria-hidden="true"
              className={`absolute -left-[6px] top-1.5 h-2.5 w-2.5 rounded-full ${tracks(e.source) === "Execução" ? "prime-gradient" : "bg-light-outline dark:bg-dark-outline"}`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <time
                dateTime={dateKey(e.date)}
                className="font-mono text-mono-sm font-semibold text-light-primary dark:text-dark-primary"
              >
                {displayDate(e.date)}
              </time>
              <strong className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                {e.title}
              </strong>
              <Badge>{tracks(e.source)}</Badge>
            </div>
            {e.detail && <p className="mt-0.5">{e.detail}</p>}
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-label-sm text-light-outline dark:text-dark-outline">
              <span>Fonte · {sourceName(e.source)}</span>
              {e.record && (
                <span className="break-all">Registro · {e.record}</span>
              )}
            </div>
          </li>
        ))}
      </ol>
      {detailStatus ||
        (!events.length && <p>Nenhuma data publicada nesta trilha.</p>)}
    </ConsultationDialog>
  );
}

export function companyQuickQuery(tenant: string, document: string, year: number) {
  return {
    queryKey: ["amendments", "beneficiary-quick", tenant, document, year],
    staleTime: 300_000,
    retry: false,
    queryFn: async () => {
      const profile = await amendmentsCall<BeneficiaryProfile>(tenant, "beneficiaryProfile", {
        cnpj: document,
        year,
      });
      if (!validBeneficiaryProfile(profile, document, year) ||
          (profile.company && profile.company.cnpj !== document))
        throw Error("Perfil divergente.");
      return profile;
    },
  };
}

export function CompanyDialog({ document, year, close }: {
  document: string;
  year: number;
  close: () => void;
}) {
  const { accessContext, sessionRevoked, hasPermission, hasDestination } = useMandato();
  const tenant = accessContext?.workspace?.tenantId || "";
  const enabled = !!tenant && !sessionRevoked &&
    hasPermission("orcamento.emendas.read") && hasDestination("budget.beneficiaries");
  const query = useQuery({ ...companyQuickQuery(tenant, document, year), enabled });
  const profile = enabled && !query.isError ? query.data : null;
  const company = profile?.company;
  return (
    <ConsultationDialog
      title={`Perfil do CNPJ ${maskBeneficiaryCnpj(document)}`}
      subtitle="Dados básicos do cadastro empresarial."
      compact
      footer={
        enabled && (
          <Link className={action} href={beneficiaryUrl(document, year)}>
            Abrir consulta completa do beneficiário
          </Link>
        )
      }
      close={close}
    >
      {enabled && query.isPending && <LoadingIndicator>Consultando cadastro…</LoadingIndicator>}
      {enabled && query.isError && (
        <p role="alert">
          Consulta cadastral indisponível.{" "}
          <SpatialButton variant="outline" className={action} onClick={() => void query.refetch()}>
            Tentar novamente
          </SpatialButton>
        </p>
      )}
      {company ? (
        <>
          <h3 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
            {company.legalName}
          </h3>
          <dl className={box + " grid grid-cols-1 gap-3 sm:grid-cols-2"}>
            {[
              ["Nome fantasia", company.tradeName],
              ["Situação cadastral", company.registrationStatus],
              ["Atividade principal", company.primaryActivity],
              [
                "Localidade",
                [company.municipality, company.state]
                  .filter(Boolean)
                  .join(" · "),
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className={
                  ["Atividade principal", "Localidade"].includes(k)
                    ? "sm:col-span-2"
                    : ""
                }
              >
                <dt className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  {k}
                </dt>
                <dd className="mt-0.5 text-light-on-surface dark:text-dark-on-surface">
                  {v || "Não informado"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-label-sm text-light-outline dark:text-dark-outline">
            Fonte · {company.sourceName} · {displayDate(company.checkedAt)}
          </p>
        </>
      ) : (
        profile && (
          <p>
            {profile.companyMessage || "Cadastro indisponível para este CNPJ."}
          </p>
        )
      )}
    </ConsultationDialog>
  );
}
