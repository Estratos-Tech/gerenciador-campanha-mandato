'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Check, Church, MapPin, Search } from 'lucide-react';
import {
  catholicCommunities,
  type CatholicCommunity,
} from '@/lib/catholic-communities-data';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();

const typeLabel = (type: CatholicCommunity['type']) =>
  type === 'chapel'
    ? 'Capela'
    : type === 'pastoral_area'
      ? 'Área pastoral'
      : 'Paróquia';

const detailedRegion = (community: CatholicCommunity) => {
  const address = normalize(community.address);
  const region = normalize(community.region);
  if (region.includes('taguatinga') || address.includes('taguatinga')) {
    if (/taguatinga norte|m norte|setor g norte|\bqnl\b|\bqnm\b/.test(address))
      return 'Taguatinga Norte';
    if (/taguatinga sul|\bqsa\b|\bqsb\b|\bqsc\b|\bqsd\b|\bqse\b|\bqsf\b/.test(address))
      return 'Taguatinga Sul';
    if (/taguatinga centro|setor central|praca central|praca do relogio|\bcnb\b|\bcnc\b|\bcnd\b/.test(address))
      return 'Taguatinga Centro';
  }
  if (region.includes('ceilandia') || address.includes('ceilandia')) {
    if (/ceilandia norte|\beqnn\b|\bqnn\b/.test(address)) return 'Ceilândia Norte';
    if (/ceilandia sul|p sul|\beqnm\b|\bqnm\b|\beqnp\b|\bqnp\b/.test(address))
      return 'Ceilândia Sul';
    if (/ceilandia centro|setor central/.test(address)) return 'Ceilândia Centro';
  }
  return community.region;
};

export function CatholicCommunityField({
  required = true,
  defaultCommunityId = '',
}: {
  required?: boolean;
  defaultCommunityId?: string;
}) {
  const listId = useId();
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const initialCommunity = catholicCommunities.find((community) => community.id === defaultCommunityId) ?? null;
  const [query, setQuery] = useState(initialCommunity?.name ?? '');
  const [selected, setSelected] = useState<CatholicCommunity | null>(initialCommunity);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const suggestions = useMemo(() => {
    const term = normalize(query);
    if (!term || selected) return [];
    return catholicCommunities
      .map((community) => {
        const name = normalize(community.name);
        const haystack = normalize(
          [
            community.name,
            detailedRegion(community),
            community.address,
            community.parentParishName,
            typeLabel(community.type),
          ].join(' '),
        );
        const score = name.startsWith(term)
          ? 0
          : name.includes(term)
            ? 1
            : haystack.includes(term)
              ? 2
              : 3;
        return { community, score };
      })
      .filter(({ score }) => score < 3)
      .sort(
        (a, b) =>
          a.score - b.score ||
          a.community.name.localeCompare(b.community.name, 'pt-BR'),
      )
      .slice(0, 12)
      .map(({ community }) => community);
  }, [query, selected]);

  function choose(community: CatholicCommunity) {
    setSelected(community);
    setQuery(community.name);
    setOpen(false);
    input.current?.setCustomValidity('');
  }

  return (
    <div ref={container} className="relative grid gap-4 sm:col-span-2">
      <div className="space-y-2">
        <Label htmlFor={`community-${listId}`}>
          Paróquia ou capela de referência
        </Label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={input}
            id={`community-${listId}`}
            aria-autocomplete="list"
            aria-controls={listId}
            aria-expanded={open && suggestions.length > 0}
            autoComplete="off"
            required={required}
            value={query}
            placeholder="Digite o nome, bairro ou RA"
            className="pl-10 pr-10"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              const value = event.target.value;
              setQuery(value);
              setSelected(null);
              setOpen(true);
              setActiveIndex(0);
              event.currentTarget.setCustomValidity(
                value.trim()
                  ? 'Escolha uma paróquia ou capela na lista de sugestões.'
                  : '',
              );
            }}
            onInvalid={(event) => {
              if (!selected && query.trim())
                event.currentTarget.setCustomValidity(
                  'Escolha uma paróquia ou capela na lista de sugestões.',
                );
            }}
            onKeyDown={(event) => {
              if (!open || !suggestions.length) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((index) =>
                  Math.min(index + 1, suggestions.length - 1),
                );
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((index) => Math.max(index - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                choose(suggestions[activeIndex]);
              } else if (event.key === 'Escape') {
                setOpen(false);
              }
            }}
          />
          {selected && (
            <Check className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-emerald-600" />
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Selecione uma opção da lista para manter os relatórios padronizados.
        </p>
      </div>

      {open && query.trim() && !selected && (
        <div
          id={listId}
          className="absolute left-0 right-0 top-[76px] z-50 max-h-80 overflow-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl"
        >
          {suggestions.length ? (
            suggestions.map((community, index) => (
              <button
                key={community.id}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(community)}
                className={`flex w-full gap-3 rounded-lg px-3 py-3 text-left outline-none ${
                  index === activeIndex ? 'bg-accent' : 'hover:bg-accent'
                }`}
              >
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Church className="size-4" />
                </span>
                <span className="min-w-0">
                  <strong className="block text-sm">{community.name}</strong>
                  <span className="mt-0.5 block text-xs font-semibold text-primary">
                    {typeLabel(community.type)} · RA {detailedRegion(community)}
                  </span>
                  {community.address && (
                    <span className="mt-1 flex items-start gap-1 text-xs leading-relaxed text-muted-foreground">
                      <MapPin className="mt-0.5 size-3 shrink-0" />
                      {community.address}
                    </span>
                  )}
                  {community.parentParishName && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Paróquia responsável: {community.parentParishName}
                    </span>
                  )}
                </span>
              </button>
            ))
          ) : (
            <p className="px-4 py-5 text-center text-sm text-muted-foreground">
              Nenhuma opção encontrada. Tente pesquisar pelo bairro ou RA.
            </p>
          )}
        </div>
      )}

      <div className="hidden" aria-hidden="true">
        <input
          name="churchCommunityId"
          readOnly
          value={selected?.id || ''}
        />
        <input
          name="churchType"
          readOnly
          value={selected?.type || ''}
        />
        <input
          name="churchName"
          readOnly
          value={selected?.name || ''}
        />
        <input
          name="churchAddress"
          readOnly
          value={selected?.address || ''}
        />
        <input
          name="churchRegion"
          readOnly
          value={selected ? detailedRegion(selected) : ''}
        />
        <input
          name="churchParentParishName"
          readOnly
          value={selected?.parentParishName || ''}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`community-address-${listId}`}>Endereço da comunidade</Label>
        <Input
          id={`community-address-${listId}`}
          value={selected?.address || ''}
          readOnly
          tabIndex={-1}
          placeholder="Preenchido automaticamente após a seleção"
          className="bg-muted/50"
        />
      </div>
      {selected && (
        <div className="-mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <b>{typeLabel(selected.type)}</b> · RA {detailedRegion(selected)}
          {selected.parentParishName && (
            <span className="block">
              Paróquia responsável: {selected.parentParishName}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
