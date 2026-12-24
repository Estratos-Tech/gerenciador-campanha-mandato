"use client";

import { SpatialButton, SpatialDialog, SpatialIconButton, SpatialSelect } from "@/design-system";
import { SpatialMultiSelect } from "@/components/ui/FormControls";
import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { proposalOptions, type ProposalOption } from "@/lib/backend/leader-profile";
import { profileButton, profileMuted, profilePrimary } from "./LeaderProfileEditor";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { Send } from "lucide-react";

export function LeaderProposalPicker({ leaderId, disabled, cancel, save, loadOptions, initialSelected = [], context = "leader" }: {
  leaderId: string; disabled: boolean; cancel: () => void; save: (items: ProposalOption[]) => void;
  loadOptions?: (year: number, afterCode?: string) => Promise<{ items: ProposalOption[]; next: string | null }>;
  initialSelected?: ProposalOption[];
  context?: "leader" | "event";
}) {
  const { fiscalYear } = useMandato();
  const [year, setYear] = useState(Number(fiscalYear));
  const [selected, setSelected] = useState<ProposalOption[]>(initialSelected);
  const current = new Date().getFullYear();
  const query = useInfiniteQuery({
    queryKey: [context, leaderId, "proposal-options", year],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => loadOptions ? loadOptions(year, pageParam) : proposalOptions(leaderId, year, pageParam),
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 15000,
    retry: false,
  });
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, fetchNextPage, query.data]);

  const options = query.data?.pages.flatMap(page => page.items) ?? [];
  const optionMap = new Map([...selected, ...options].map(item => [item.id, item]));
  const multiOptions = [...optionMap.values()].map(item => ({
    value: item.id,
    label: `${item.title} · ${item.source}`,
    description: `${item.object} · Beneficiário: ${item.beneficiary || "Não informado"} · Emenda ${item.amendment}`,
  }));
  const formId = "leader-proposal-picker-form";

  return <SpatialDialog open onClose={cancel} title="Vincular propostas"
    description={`${selected.length} de 20 selecionadas`} size="xl" closeOnBackdrop={false} busy={disabled}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      <SpatialButton variant="outline" type="button" className={profileButton} onClick={cancel} disabled={disabled}>Cancelar</SpatialButton>
      <SpatialButton variant="primary" type="submit" form={formId} className={profilePrimary} disabled={!selected.length || isError || disabled}>Vincular propostas</SpatialButton>
    </div>}>
    <form id={formId} aria-label="Vincular propostas orçamentárias" className="min-w-0"
      onSubmit={event => { event.preventDefault(); if (selected.length && !disabled && !isError) save(selected); }}>
      <fieldset disabled={disabled} className="grid min-w-0 gap-3 p-4 sm:p-5">
        <label className="grid gap-1 text-label-sm sm:max-w-48">Exercício
          <SpatialSelect value={String(year)} onChange={event => setYear(Number(event.target.value))}>
            {Array.from({ length: current - 2008 }, (_, i) => <option key={i}>{current - i}</option>)}
          </SpatialSelect>
        </label>
        <SpatialMultiSelect label="Buscar proposta" options={multiOptions} value={selected.map(item => item.id)}
          onChange={ids => {
            if (ids.length <= 20) setSelected(ids.map(id => optionMap.get(id)).filter((item): item is ProposalOption => Boolean(item)));
          }}
          trigger="input" matchTriggerWidth showFooter={false} autoFocus
          placeholder="Buscar por número, objeto ou beneficiário..." disabled={disabled} />
        {isFetching && <LoadingIndicator compact>Buscando propostas…</LoadingIndicator>}
        {isError && <p role="alert" className="text-body-sm">Não foi possível consultar as propostas. <SpatialButton variant="ghost" type="button" className="font-semibold text-light-primary underline dark:text-dark-primary" onClick={() => void query.refetch()}>Tentar novamente</SpatialButton></p>}
        {!isFetching && !isError && !options.length && <p className="text-body-sm">Nenhuma proposta encontrada neste exercício.</p>}
      </fieldset>
    </form>
    <p className={profileMuted + " px-4 pb-4 text-label-sm sm:px-5"}>{context === "event" ? "As propostas selecionadas serão vinculadas ao evento ao salvar." : "Propostas vinculadas aparecem no dossiê e na linha do tempo da liderança."}</p>
  </SpatialDialog>;
}

export function LeaderProposalMultiSelect({ leaderId, disabled, onLink }: {
  leaderId: string;
  disabled: boolean;
  onLink: (items: ProposalOption[]) => void;
}) {
  const { fiscalYear } = useMandato();
  const [selected, setSelected] = useState<ProposalOption[]>([]);
  const query = useInfiniteQuery({
    queryKey: ["leader", leaderId, "proposal-options", Number(fiscalYear)],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => proposalOptions(leaderId, Number(fiscalYear), pageParam),
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 15000,
    retry: false,
  });
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, fetchNextPage, query.data]);

  const options = query.data?.pages.flatMap(page => page.items) ?? [];
  const optionMap = new Map(options.map(item => [item.id, item]));
  const multiOptions = options.map(item => ({
    value: item.id,
    label: `${item.title} · ${item.source}`,
    description: `${item.object} · Beneficiário: ${item.beneficiary || "Não informado"} · Emenda ${item.amendment}`,
  }));
  const linkSelected = () => {
    if (!selected.length) return;
    onLink(selected);
    setSelected([]);
  };
  return <div className="grid min-w-0 gap-2">
    <div className="flex min-w-0 items-start gap-2">
      <div className="min-w-0 flex-1">
        <SpatialMultiSelect label="Vincular proposta" options={multiOptions} value={selected.map(item => item.id)}
          onChange={ids => {
            if (ids.length > 20) return;
            setSelected(ids.map(id => optionMap.get(id)).filter((item): item is ProposalOption => Boolean(item)));
          }}
          trigger="input" showFooter={false} placeholder="Pesquisar por número, objeto ou beneficiário…" disabled={disabled || isError} />
      </div>
      <SpatialIconButton variant="primary" size="md" className="mp-proposal-send-button" type="button" aria-label="Vincular propostas selecionadas" icon={<Send size={16} aria-hidden="true" />} disabled={disabled || isError || !selected.length} onClick={linkSelected} />
    </div>
    {isFetching && <LoadingIndicator compact>Buscando propostas…</LoadingIndicator>}
    {isError && <p role="alert" className="text-body-sm">Não foi possível consultar as propostas.</p>}
  </div>;
}
