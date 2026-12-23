"use client";
import { SpatialButton } from "@/design-system";

import Link from "next/link";
import { ArrowRight, FileText, Eye, X, Unlink } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { savedDetailQuery } from "@/lib/backend/amendments";
import type { LinkedProposal } from "@/lib/backend/leader-profile";
import { profileMuted } from "./LeaderProfileEditor";

async function currentProposal(tenant: string, proposal: LinkedProposal) {
  const { amendment, source, number } = proposal;
  const [{ row }, { legacyAmendment }, { prototypeAmendment }, report] = await Promise.all([
    savedDetailQuery(tenant, Number(amendment.slice(0, 4)), amendment).queryFn(),
    import("@/lib/legacy-amendments/adapter"),
    import("@/lib/legacy-amendments/amendment-prototype-model"),
    import("@/lib/legacy-amendments/amendment-report-table-model"),
  ]);
  const records = row.rows.filter(r => r.source === source && (r.proposalNumber || r.proposalId)?.trim() === number);
  if (!records.length) return null;
  const cells = report.linkedProposalCells(prototypeAmendment(legacyAmendment(row)), amendment, source, number);
  // Some sources publish only a reference. Never substitute amendment totals.
  const values = cells ?? report.proposalReferenceCells(records, number);
  return report.amendmentReportHeadings.map((label, i) => ({ label, value: values[i] || "—" }));
}

export function LeaderProposalCardActions({ proposal, unlink, versions }: { proposal: LinkedProposal; unlink?: () => void; versions: ReactNode }) {
  const { accessContext, sessionRevoked, hasPermission } = useMandato();
  const tenant = accessContext?.workspace?.tenantId;
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [open, setOpen] = useState(false);
  const { amendment, number, source } = proposal;
  const authorized = !!tenant && !sessionRevoked && hasPermission("orcamento.emendas.read");
  const detail = useQuery({
    queryKey: ["amendments", tenant, "linked-proposal", amendment, source, number],
    queryFn: () => currentProposal(tenant!, proposal),
    enabled: open && authorized,
    staleTime: 0, gcTime: 0, retry: false,
    refetchInterval: open ? 60_000 : false,
    refetchOnWindowFocus: "always",
  });
  if (!authorized) return null;
  const link = (prefix = "") => <Link href={`/detalhe-emenda?codigo=${amendment}`} prefetch={false}
    className="inline-flex items-center gap-1.5 font-mono text-label-sm font-semibold text-light-primary hover:underline dark:text-dark-primary">
    {prefix}Emenda #{amendment}<ArrowRight size={16} aria-hidden />
  </Link>;
  const accent = "rounded bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container";
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant/60 pt-2 dark:border-dark-outline-variant/60">
    {link()}
    <div className="flex flex-wrap items-center gap-2">
    {versions}
    {unlink && <SpatialButton variant="destructive" type="button" className="inline-flex items-center gap-1 rounded bg-light-error-container/70 px-2.5 py-1.5 text-label-sm text-light-on-error-container dark:bg-dark-error-container/60 dark:text-dark-on-error-container" onClick={unlink}><Unlink size={15}/>Desvincular</SpatialButton>}
    <SpatialButton variant="outline" type="button" aria-haspopup="dialog" className={accent + " inline-flex items-center gap-1.5 px-3 py-1.5 text-label-sm hover:shadow-soft-btn"}
      onClick={() => { dialog.current?.showModal(); setOpen(true); }}><Eye size={16} aria-hidden />Ver detalhes</SpatialButton>
    </div>
    <dialog ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}
      className="atomic-border fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-lg bg-light-surface p-0 text-light-on-surface shadow-soft-premium backdrop:bg-light-on-background/35 backdrop:backdrop-blur-sm dark:bg-dark-surface dark:text-dark-on-surface dark:backdrop:bg-dark-background/70">
      <header className="flex items-center gap-2.5 border-b border-light-outline-variant px-4 py-gutter-md sm:px-gutter-lg dark:border-dark-outline-variant">
        <span className={accent + " grid size-9 shrink-0 place-items-center"}><FileText size={20} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 id={title} className="font-headline text-title-md">Detalhes da Proposta Orçamentária</h2>
          <p className={profileMuted + " break-words text-label-sm"}>Proposta {number}</p>
        </div>
        <SpatialButton variant="outline" type="button" aria-label="Fechar modal" className="grid size-8 place-items-center rounded hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant" onClick={() => dialog.current?.close()}><X size={18} /></SpatialButton>
      </header>
      <div className="p-4 text-body-sm sm:p-gutter-lg">
        {open && (detail.isFetching || detail.isPending ? <p role="status">Consultando a emenda…</p>
          : detail.isError ? <p role="alert">Não foi possível consultar a emenda. <SpatialButton variant="ghost" type="button" className="underline" onClick={() => void detail.refetch()}>Tentar novamente</SpatialButton></p>
          : !detail.data ? <p role="status">Proposta indisponível na versão atual desta emenda.</p>
          : <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {detail.data.map(({ label, value }, i) => <div key={label} className="flex min-w-0 flex-col items-start gap-1 rounded border border-light-outline-variant/60 bg-light-surface-variant/50 p-3 sm:last:col-span-2 dark:border-dark-outline-variant/60 dark:bg-dark-surface-variant/50">
              <dt className={profileMuted + " text-label-sm uppercase"}>{label}</dt>
              <dd className={"max-w-full whitespace-pre-line break-words font-semibold tabular-nums " + (i === 4 && value !== "—" ? "rounded-full bg-light-secondary-container px-2.5 py-0.5 text-label-sm text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container" : i === 0 || i === 3 ? "font-mono" : "")}>{value}</dd>
            </div>)}
          </dl>)}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-light-outline-variant bg-light-surface-variant/50 px-4 py-gutter-md sm:px-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-variant/50">
        {link("Ir para ")}
        <SpatialButton variant="primary" type="button" className="rounded bg-light-primary px-4 py-2 text-label-sm font-semibold text-light-on-primary shadow-soft-btn dark:bg-dark-primary dark:text-dark-on-primary" onClick={() => dialog.current?.close()}>Fechar</SpatialButton>
      </footer>
    </dialog>
  </div>;
}
