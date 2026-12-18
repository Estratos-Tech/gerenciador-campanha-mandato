'use client';
import {SpatialChip} from '@/design-system';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
export type OfficialSourceOption = { id: string; label: string; uf?: string };
export function OfficialSourceMultiselect({ options, value, onChange, disabled = false }: {
  options: OfficialSourceOption[]; value: string[]; onChange: (value: string[]) => void; disabled?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [active, setActive] = useState(0);
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const filtered = useMemo(() => options.filter(option => normalize(option.label + ' ' + option.id).includes(normalize(query))), [options, query]);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const toggle = (key: string) => onChange(value.includes(key) ? value.filter(item => item !== key) : [...value, key]);
  const index = Math.min(active, Math.max(0, filtered.length - 1));
  return <div ref={root} className="legislative-multiselect" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label htmlFor={id} className="block text-label-sm mb-1.5">Fontes oficiais</label>
    <div className="legislative-multiselect-control">
      <div className="legislative-source-input"><Search size={15} aria-hidden="true" /><input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open && !disabled} aria-controls={id + '-options'} aria-activedescendant={open && filtered.length ? id + '-option-' + index : undefined} autoComplete="off" disabled={disabled} placeholder="Buscar e selecionar fontes…" value={query} onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive((index + (event.key === 'ArrowDown' ? 1 : -1) + Math.max(1,filtered.length)) % Math.max(1,filtered.length)); }
        if (event.key === 'Enter') { event.preventDefault(); if (open && filtered[index]) toggle(filtered[index].id); else setOpen(true); }
        if (event.key === 'Backspace' && !query && value.length) onChange(value.slice(0,-1));
        if (event.key === 'Tab') setOpen(false);
      }} /><button type="button" disabled={disabled} aria-label="Exibir fontes oficiais" aria-expanded={open} onClick={() => { if (open) setOpen(false); else { input.current?.focus(); setOpen(true); } }}><ChevronDown size={16} aria-hidden="true" /></button></div>
    </div>
    {value.length > 0 && <div className="legislative-source-selection" aria-label="Fontes selecionadas">
      {value.map(key => <SpatialChip className="legislative-source-chip" key={key} disabled={disabled} removeLabel={'Remover fonte ' + (options.find(option => option.id === key)?.label || key)} onRemove={() => { toggle(key); input.current?.focus(); }}>{options.find(option => option.id === key)?.label || key}</SpatialChip>)}
    </div>}
    {open && !disabled && <div className="legislative-source-popover"><div className="flex justify-between gap-3 border-b border-light-outline-variant px-3 py-2 text-label-sm"><span>{value.length} fonte(s) selecionada(s)</span><button type="button" className="text-light-primary underline" onMouseDown={event => event.preventDefault()} onClick={() => onChange([])}>Limpar seleção</button></div><ul id={id + '-options'} role="listbox" aria-label="Fontes oficiais disponíveis" aria-multiselectable="true">{filtered.map((option,i) => <li key={option.id} role="option" id={id + '-option-' + i} aria-selected={value.includes(option.id)} className={index === i ? 'is-active' : undefined} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => { toggle(option.id); input.current?.focus(); }}><span className="legislative-source-check">{value.includes(option.id) && <Check size={14} aria-hidden="true" />}</span>{option.label}</li>)}</ul>{!filtered.length && <p className="p-3 text-body-sm" role="status">Nenhuma fonte corresponde à busca.</p>}</div>}
  </div>;
}
