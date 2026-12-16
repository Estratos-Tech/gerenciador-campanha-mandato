"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { amendmentsCall, type AmendmentRow } from "@/lib/backend/amendments";
import { officialProgramUrl, programDetails } from "@/lib/backend/programs";
import { validBeneficiaryProfile, maskBeneficiaryCnpj, type BeneficiaryProfile } from "@/lib/beneficiaries";
import {
  dateKey,
  displayDate,
  evidenceId,
  sourceName,
  type Observation,
  type Party,
} from "@/lib/amendment-consultation";
import { Badge } from "@/components/ui/SpatialPrimitives";

const box = "space-y-1.5 rounded-md atomic-border bg-light-surface-variant/35 p-3 dark:bg-dark-surface-variant/35";
const category = "mb-2 font-semibold text-label-sm uppercase text-light-outline dark:text-dark-outline";
const action = "text-label-lg text-light-primary underline underline-offset-2 dark:text-dark-primary";
export const beneficiaryUrl = (document: string, year: number) =>
  `/beneficiarios-entidades?cnpj=${document}&exercicio=${year}`;

function Dialog({
  title,
  subtitle,
  close,
  children,
}: {
  title: string;
  subtitle: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      aria-describedby={id + "-sub"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 m-auto max-h-[88dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-hidden rounded-lg atomic-border bg-light-surface text-light-on-surface shadow-soft-premium backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:bg-dark-surface dark:text-dark-on-surface"
    >
      <div className="flex max-h-[87dvh] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-light-outline-variant px-5 py-4 dark:border-dark-outline-variant">
          <div>
            <h2 id={id} className="font-headline text-title-md">
              {title}
            </h2>
            <p id={id + "-sub"} className="mt-1 text-body-sm">
              {subtitle}
            </p>
          </div>
          <button type="button" aria-label="Fechar janela" onClick={close} className="rounded-md p-2">
            <X size={18} />
          </button>
        </header>
        <div className="space-y-5 overflow-y-auto p-5 text-body-sm">{children}</div>
        <footer className="flex justify-end border-t border-light-outline-variant px-5 py-3 dark:border-dark-outline-variant">
          <button className="prime-gradient rounded-md px-4 py-2 text-label-lg text-white" onClick={close}>
            Fechar
          </button>
        </footer>
      </div>
    </dialog>
  );
}

function Program({
  program,
  year,
}: {
  program: NonNullable<AmendmentRow["programIdentities"]>[number];
  year: number;
}) {
  const { accessContext, hasPermission, sessionRevoked } = useMandato();
  const tenant = accessContext?.workspace?.tenantId || "";
  const linked = program.source === "transferegov" && !!program.sourceId;
  const canRead = !!tenant && !sessionRevoked && hasPermission("orcamento.emendas.read");
  const details = useQuery({
    queryKey: ["amendments", "programDetails", tenant, year, program.sourceId, program.code],
    enabled: canRead && linked,
    staleTime: 300_000,
    retry: false,
    queryFn: () => programDetails(tenant, { code: program.code, sourceId: program.sourceId!, year }),
  });
  const data = canRead && !details.isError ? details.data : null;
  const url = data && officialProgramUrl(data.sourceUrl);
  return (
    <article className={box}>
      <h4 className="font-semibold">{data?.name || program.name || "Nome não publicado"}</h4>
      <p className="text-label-sm">
        <span className="font-mono">{program.code}</span> · {sourceName(program.source || "Fonte não informada")}
      </p>
      {canRead && linked && details.isPending ? (
        <p role="status">Buscando descrição oficial…</p>
      ) : details.isError ? (
        <p role="alert">
          Descrição indisponível.{" "}
          <button className={action} onClick={() => void details.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : (
        <p className="whitespace-pre-line">
          {data?.description || "Descrição não publicada no recorte disponível."}
        </p>
      )}
      {url && (
        <a className={action} href={url} target="_blank" rel="noreferrer">
          Consultar fonte oficial
        </a>
      )}
    </article>
  );
}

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
    <Dialog
      title={`Descrições · emenda ${code}`}
      subtitle="Textos publicados pelas fontes vinculadas a esta emenda."
      close={close}
    >
      <section>
        <h3 className={category}>Programas publicados</h3>
        <div className="space-y-2">
          {programs?.length ? (
            programs.map((p) => <Program key={p.key || p.code} program={p} year={year} />)
          ) : (
            <p>Programa sem vínculo identificado.</p>
          )}
        </div>
      </section>
      <section>
        <h3 className={category}>Objetos das propostas</h3>
        <div className="space-y-2">
          {detailStatus || (objects.length ? (
            objects.map((o) => (
              <article className={box} key={o.key}>
                <h4 className="font-semibold">{o.label}</h4>
                <p>{o.name}</p>
                <p className="whitespace-pre-line">{o.text}</p>
                <small>{o.sources.join(" · ")}</small>
              </article>
            ))
          ) : (
            <p>Nenhum objeto de proposta publicado no retrato.</p>
          ))}
        </div>
      </section>
    </Dialog>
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
    source === "siop" ? "SIOP" : source === "investsus-fns" ? "FNS" : "Execução";
  const events = records
    .flatMap((r) => [
      ...(r.date
        ? [
            {
              key: evidenceId(r),
              source: r.source,
              date: r.date,
              title: r.status || "Registro publicado",
              detail: r.detail,
            },
          ]
        : []),
      ...(r.proposalBankOrders || [])
        .filter((o) => o.date)
        .map((o) => ({
          key: evidenceId(r) + ":" + o.number,
          source: r.source,
          date: o.date,
          title: "OB da proposta " + o.number,
          detail: "Data de criação no SIAFI.",
        })),
    ])
    .filter((e) => track === "Todas" || tracks(e.source) === track)
    .sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)) || a.key.localeCompare(b.key));
  return (
    <Dialog
      title={`Linha do tempo · emenda ${code}`}
      subtitle="Eventos datados publicados pelas fontes, em ordem cronológica."
      close={close}
    >
      <div role="group" aria-label="Trilhas da linha do tempo" className="flex flex-wrap gap-2">
        {["Todas", "SIOP", "FNS", "Execução"].map((t) => (
          <button
            key={t}
            aria-pressed={t === track}
            onClick={() => setTrack(t)}
            className={`rounded-full px-3 py-1 text-label-sm ${t === track ? "prime-gradient text-white" : "atomic-border"}`}
          >
            {t}
          </button>
        ))}
      </div>
      <ol className="space-y-4">
        {events.map((e) => (
          <li key={e.key} className="border-l-2 border-light-primary/35 pl-4 dark:border-dark-primary/35">
            <div className="flex flex-wrap items-center gap-2">
              <time dateTime={dateKey(e.date)} className="font-mono">
                {displayDate(e.date)}
              </time>
              <strong>{e.title}</strong>
              <Badge>{sourceName(e.source)}</Badge>
            </div>
            <p className="mt-1">{e.detail}</p>
          </li>
        ))}
      </ol>
      {detailStatus || (!events.length && <p>Nenhuma data publicada nesta trilha.</p>)}
    </Dialog>
  );
}

export function CompanyDialog({ document, year, close }: { document: string; year: number; close: () => void }) {
  const { accessContext, sessionRevoked, hasPermission, hasDestination } = useMandato();
  const tenant = accessContext?.workspace?.tenantId || "";
  const enabled =
    !!tenant &&
    !sessionRevoked &&
    hasPermission("orcamento.emendas.read") &&
    hasDestination("budget.beneficiaries");
  const query = useQuery({
    queryKey: ["beneficiaries", "quick", tenant, document, year],
    enabled,
    staleTime: 300_000,
    retry: false,
    queryFn: async () => {
      const profile = await amendmentsCall<BeneficiaryProfile>(tenant, "beneficiaryProfile", {
        cnpj: document,
        year,
      });
      if (
        !validBeneficiaryProfile(profile, document, year) ||
        (profile.company && profile.company.cnpj !== document)
      )
        throw Error("Perfil divergente.");
      return profile;
    },
  });
  const profile = enabled && !query.isError ? query.data : null;
  const company = profile?.company;
  return (
    <Dialog
      title={`Perfil do CNPJ ${maskBeneficiaryCnpj(document)}`}
      subtitle="Dados básicos do cadastro empresarial."
      close={close}
    >
      {enabled && query.isPending && <p role="status">Consultando cadastro…</p>}
      {enabled && query.isError && (
        <p role="alert">
          Consulta cadastral indisponível.{" "}
          <button className={action} onClick={() => void query.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {company ? (
        <>
          <h3 className="font-headline text-title-md">{company.legalName}</h3>
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ["Nome fantasia", company.tradeName],
              ["Situação cadastral", company.registrationStatus],
              ["Atividade principal", company.primaryActivity],
              ["Localidade", [company.municipality, company.state].filter(Boolean).join(" · ")],
            ].map(([k, v]) => (
              <div key={k} className={box}>
                <dt className="text-label-sm">{k}</dt>
                <dd>{v || "Não informado"}</dd>
              </div>
            ))}
          </dl>
          <p>
            {company.sourceName} · {displayDate(company.checkedAt)}
          </p>
        </>
      ) : (
        profile && <p>{profile.companyMessage || "Cadastro indisponível para este CNPJ."}</p>
      )}
      {enabled && (
        <Link className={action} href={beneficiaryUrl(document, year)}>
          Abrir consulta completa do beneficiário
        </Link>
      )}
    </Dialog>
  );
}
