"use client";
import { SpatialButton } from "@/design-system";

import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { proposalOptions, type ProposalOption } from "@/lib/backend/leader-profile";
import { profileButton, profileControl, profileMuted, profilePrimary } from "./LeaderProfileEditor";

const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();

export function LeaderProposalPicker({ leaderId, disabled, cancel, save, loadOptions, initialSelected = [], context = "leader" }: {
  leaderId: string; disabled: boolean; cancel: () => void; save: (items: ProposalOption[]) => void;
  loadOptions?: (year: number, afterCode?: string) => Promise<{ items: ProposalOption[]; next: string | null }>;
  initialSelected?: ProposalOption[];
  context?: "leader" | "event";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { fiscalYear } = useMandato();
  const [year, setYear] = useState(Number(fiscalYear));
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProposalOption[]>(initialSelected);
  const current = new Date().getFullYear();
  const query = useInfiniteQuery({
    queryKey: [context, leaderId, "proposal-options", year],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => loadOptions ? loadOptions(year, pageParam) : proposalOptions(leaderId, year, pageParam),
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 15000, retry: false,
  });
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, fetchNextPage, query.data]);
  const term = normalize(search);
  const options = query.data?.pages.flatMap(page => page.items).filter(item =>
    normalize([item.title, item.object, item.beneficiary, item.amendment, item.source].join(" ")).includes(term)) ?? [];
  const remove = (id: string) => setSelected(items => items.filter(item => item.id !== id));
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => { if (node.open) node.close(); };
  }, []);
  return <dialog ref={dialog} id="leader-proposals" aria-labelledby="leader-proposals-title"
    onCancel={event => { event.preventDefault(); if (!disabled) cancel(); }}
    className="atomic-border fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-2xl bg-light-background/95 p-0 text-light-on-surface shadow-soft-premium backdrop:bg-light-on-background/20 backdrop:backdrop-blur-sm dark:bg-dark-surface-variant/95 dark:text-dark-on-surface dark:backdrop:bg-dark-background/45">
    <form aria-label="Vincular propostas orçamentárias" className="flex max-h-[90dvh] min-w-0 flex-col"
      onSubmit={event => { event.preventDefault(); if (selected.length && !disabled && !isError) save(selected); }}>
      <fieldset disabled={disabled} className="flex min-h-0 min-w-0 flex-col gap-3 p-4 sm:p-5">
        <header className="flex flex-wrap items-center gap-2">
          <h2 id="leader-proposals-title" className="font-headline text-title-md">Vincular propostas</h2>
          <span aria-live="polite" className="rounded-full bg-light-primary-container px-2 py-0.5 text-label-sm tabular-nums text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container">{selected.length} de 20 selecionadas</span>
          <SpatialButton variant="outline" type="button" className="ml-auto grid size-8 place-items-center rounded hover:bg-light-surface-variant dark:hover:bg-dark-surface" aria-label="Fechar seleção" onClick={cancel}><X size={18}/></SpatialButton>
        </header>
        <div className="grid gap-2.5 sm:grid-cols-12">
          <label className="grid gap-1 text-label-sm sm:col-span-2">Exercício
            <select className={profileControl} value={year} onChange={e => setYear(Number(e.target.value))}>
              {Array.from({ length: current - 2008 }, (_, i) => <option key={i}>{current - i}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-label-sm sm:col-span-10">Buscar proposta
            <span className="relative"><Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"/>
              <input autoFocus type="search" className={profileControl + " pl-9!"} placeholder="Buscar por número, objeto ou beneficiário..." value={search} onChange={e => setSearch(e.target.value)}/>
            </span>
          </label>
        </div>
        {!!selected.length && <div className="flex flex-wrap gap-1.5">{selected.map(item =>
          <SpatialButton variant="primary" type="button" key={item.id} onClick={() => remove(item.id)} aria-label={"Remover " + item.title}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-2.5 py-1 text-label-sm text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container"><span className="font-mono text-mono-sm">{item.title}</span><span>· {item.amendment.slice(0, 4)}</span><X size={14}/></SpatialButton>)}</div>}
        <div role="listbox" aria-label="Propostas disponíveis" aria-multiselectable="true" className="min-h-0 divide-y divide-light-outline-variant overflow-y-auto rounded-2xl bg-light-surface dark:divide-dark-outline-variant dark:bg-dark-surface">
          {!isError && options.map(item => {
            const checked = selected.some(selection => selection.id === item.id);
            return <label key={item.id} aria-selected={checked} className="group flex cursor-pointer items-start gap-2.5 p-3 transition-colors hover:bg-light-surface-variant/40 has-checked:bg-light-primary-container/50 dark:hover:bg-dark-surface-variant/40 dark:has-checked:bg-dark-primary-container/50">
              <input type="checkbox" checked={checked} disabled={!checked && selected.length >= 20} className="mt-0.5 size-4 accent-light-primary" onChange={() => checked ? remove(item.id) : setSelected(items => [...items, item])}/>
              <span className="grid min-w-0 gap-1 break-words text-body-sm"><strong className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">{item.title} · {item.source}</strong>
                <span>{item.object}</span><span className={profileMuted + " text-label-sm"}>Beneficiário: {item.beneficiary || "Não informado"} • Emenda {item.amendment}</span></span>
            </label>;
          })}
          {isFetching ? <p role="status" className="p-4 text-body-sm">Buscando propostas…</p> : isError ?
            <p role="alert" className="p-4 text-body-sm">Não foi possível consultar as propostas. <SpatialButton variant="ghost" type="button" className="font-semibold text-light-primary underline dark:text-dark-primary" onClick={() => void query.refetch()}>Tentar novamente</SpatialButton></p> :
            !options.length && <p className="p-4 text-body-sm">Nenhuma proposta encontrada neste exercício.</p>}
        </div>
      </fieldset>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant bg-light-surface-variant/40 px-4 py-3 dark:border-dark-outline-variant dark:bg-dark-surface-variant/40">
        <span className={profileMuted + " text-label-sm"}>{context === "event" ? "As propostas selecionadas serão vinculadas ao evento ao salvar." : "Propostas vinculadas aparecem no dossiê e na linha do tempo da liderança."}</span>
        <div className="ml-auto flex items-center gap-2"><SpatialButton variant="outline" type="button" className={profileButton} onClick={cancel}>Cancelar</SpatialButton>
          <SpatialButton variant="primary" type="submit" className={profilePrimary} disabled={!selected.length || isError}>Vincular propostas</SpatialButton></div>
      </footer>
    </form>
  </dialog>;
}
