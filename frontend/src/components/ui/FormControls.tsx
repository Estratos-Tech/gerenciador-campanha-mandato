'use client';

import {useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Search } from 'lucide-react';
import { SpatialChip } from '@/design-system';
import { DropdownPanel } from './DropdownPanel';
import { SpatialButton, type SpatialButtonSize } from '@/design-system';

export type SpatialOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
  avatar?: string;
};

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

export function SpatialFilterBar({ children, className = '', ...props }: React.HTMLAttributes<HTMLElement>) {
  return <section {...props} className={`mp-filter-bar ${className}`}>{children}</section>;
}

export function SpatialSelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  help,
  error,
  placeholder = 'Selecione uma opção',
  matchTriggerWidth = true,
  size = 'md',
}: {
  label: string;
  value: T | '';
  options: SpatialOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  help?: ReactNode;
  error?: ReactNode;
  placeholder?: string;
  matchTriggerWidth?: boolean;
  size?: SpatialButtonSize;
}) {
  const selected = options.find(option => option.value === value);
  return <div className="mp-form-field">
    <span className="mp-form-label">{label}</span>
    <DropdownPanel
      label={<span className="mp-select-value">{selected?.label || placeholder}</span>}
      panelLabel={label}
      disabled={disabled}
      className="mp-select-trigger"
      panelClassName="mp-select-menu"
      matchTriggerWidth={matchTriggerWidth}
      size={size}
    >{close => <div role="listbox" aria-label={label} className="mp-select-options">
      {options.map(option => <SpatialButton variant="outline"
        type="button"
        role="option"
        aria-selected={option.value === value}
        key={option.value}
        className="mp-select-option"
        onClick={() => { onChange(option.value); close(); }}
      >
        <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        {option.value === value && <Check size={15} aria-hidden="true" />}
      </SpatialButton>)}
    </div>}</DropdownPanel>
    {error ? <p role="alert" className="mp-field-error">{error}</p> : help && <p className="mp-field-help">{help}</p>}
  </div>;
}

export function SpatialMultiSelect<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  help,
  placeholder = 'Pesquisar e selecionar…',
  removeLabel = 'Remover seleção',
  variant = 'default',
  trigger = 'button',
  triggerLabel,
  visual = 'default',
  showAvatar = true,
  showFooter = true,
  chipsPosition = 'after',
  showLabel = true,
  matchTriggerWidth = false,
  triggerClassName = '',
  autoFocus = false,
}: {
  label: string;
  options: SpatialOption<T>[];
  value: T[];
  onChange: (value: T[]) => void;
  disabled?: boolean;
  help?: ReactNode;
  placeholder?: string;
  removeLabel?: string;
  /** Form variant keeps the selected values visually attached to the trigger. */
  variant?: 'default' | 'form';
  /** Input mode uses the text field itself as the opening/search trigger. */
  trigger?: 'button' | 'input';
  triggerLabel?: ReactNode;
  /** People mode adds an avatar and places the selection check at the end. */
  visual?: 'default' | 'people';
  /** Allows the people-style component to be reused without photos/avatars. */
  showAvatar?: boolean;
  /** Shows the optional selection summary and footer actions. */
  showFooter?: boolean;
  chipsPosition?: 'before' | 'after';
  showLabel?: boolean;
  matchTriggerWidth?: boolean;
  triggerClassName?: string;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(trigger === 'input' && autoFocus);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const filtered = useMemo(() => {
    const term = normalize(query);
    return options.filter(option => normalize(`${option.label} ${option.value} ${option.description || ''}`).includes(term));
  }, [options, query]);
  const toggle = (option: T) => onChange(value.includes(option) ? value.filter(item => item !== option) : [...value, option]);
  const selected = value.map(item => options.find(option => option.value === item) || { value: item, label: item });
  const selectedLabel = value.length ? `${value.length} selecionada${value.length === 1 ? '' : 's'}` : 'Nenhuma selecionada';
  const buttonLabel = triggerLabel ?? <span className="mp-select-value">{selectedLabel}</span>;

  useEffect(() => {
    if (trigger !== 'input' || !open) return;
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, trigger]);

  const panelContent = (close: () => void) => <div className={`mp-multiselect-panel ${visual === 'people' ? 'mp-multiselect-people' : ''}`}>
    {trigger !== 'input' && <div className="mp-multiselect-search-wrap"><Search size={15} aria-hidden="true" /><input
      type="search"
      autoFocus
      value={query}
      onChange={event => setQuery(event.target.value)}
      placeholder={placeholder}
      aria-label={`Buscar ${label.toLowerCase()}`}
      className="mp-multiselect-search"
    /></div>}
    <div role="listbox" aria-label={`${label} disponíveis`} aria-multiselectable="true" className="mp-multiselect-options">
      {filtered.map(option => <div
        role="option"
        aria-selected={value.includes(option.value)}
        key={option.value}
        className="mp-button mp-multiselect-option"
        data-variant="outline"
        data-size="md"
        onClick={event => {
          if (event.target !== event.currentTarget) return;
          toggle(option.value);
        }}
      >
        <input
          type="checkbox"
          className="size-4 shrink-0"
          checked={value.includes(option.value)}
          onChange={() => toggle(option.value)}
          aria-label={option.label}
        />
        {visual === 'people' && showAvatar && <span className="mp-multiselect-avatar" aria-hidden="true">{option.avatar ? <img src={option.avatar} alt="" /> : option.label.split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</span>}
        <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        {visual === 'people' && <span className="mp-checkbox-mark" aria-hidden="true">{value.includes(option.value) && <Check size={13} />}</span>}
      </div>)}
      {!filtered.length && <p role="status" className="mp-field-help">Nenhuma opção corresponde à busca.</p>}
    </div>
    {showFooter && <div className="mp-multiselect-footer"><span>{value.length} selecionada(s)</span><SpatialButton variant="outline" type="button" className="mp-link-button" onClick={() => onChange([])}>Limpar seleção</SpatialButton><SpatialButton variant="outline" type="button" className="mp-link-button" onClick={close}>Concluir</SpatialButton></div>}
  </div>;

  return <div className="mp-form-field" ref={rootRef}>
    {showLabel && <span className="mp-form-label">{label}</span>}
    {chipsPosition === 'before' && <div className={`mp-selection-chips ${variant === 'form' ? 'mp-selection-chips-form' : ''}`} aria-label={`${label} selecionadas`}>
      {selected.map(option => <SpatialChip key={option.value} removeLabel={`${removeLabel}: ${option.label}`} onRemove={() => toggle(option.value)}>{option.label}</SpatialChip>)}
    </div>}
    {trigger === 'input' ? <div className="mp-multiselect-input-root">
      <div className="mp-multiselect-input-wrap">
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          autoFocus={autoFocus}
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={event => { setQuery(event.target.value); setOpen(true); }}
          placeholder={placeholder}
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-autocomplete="list"
          role="combobox"
          className="mp-multiselect-search"
        />
      </div>
      {open && <div id={panelId} role="dialog" aria-modal="false" aria-label={`${label} opções`} className="mp-multiselect-inline-panel">{panelContent(() => setOpen(false))}</div>}
    </div> : <DropdownPanel
      label={buttonLabel}
      panelLabel={label}
      disabled={disabled}
      className={`mp-select-trigger ${variant === 'form' ? 'mp-select-trigger-form' : ''} ${triggerClassName}`}
      panelClassName="mp-select-menu"
      matchTriggerWidth={matchTriggerWidth}
    >{panelContent}</DropdownPanel>}
    {chipsPosition === 'after' && !!selected.length && <div className={`mp-selection-chips ${variant === 'form' ? 'mp-selection-chips-form' : ''}`} aria-label={`${label} selecionadas`}>
      {selected.map(option => <SpatialChip key={option.value} removeLabel={`${removeLabel}: ${option.label}`} onRemove={() => toggle(option.value)}>{option.label}</SpatialChip>)}
    </div>}
    {help && <p className="mp-field-help">{help}</p>}
  </div>;
}

export function SpatialCheckboxGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: SpatialOption<T>[];
  value: T[];
  onChange: (value: T[]) => void;
  disabled?: boolean;
}) {
  const toggle = (option: T) => onChange(value.includes(option) ? value.filter(item => item !== option) : [...value, option]);
  return <fieldset className="mp-checkbox-group" disabled={disabled}>
    <legend className="mp-form-label">{label}</legend>
    <div className="mp-checkbox-options">{options.map(option => <label className="mp-checkbox-option" key={option.value}>
      <input type="checkbox" checked={value.includes(option.value)} onChange={() => toggle(option.value)} />
      <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
    </label>)}</div>
  </fieldset>;
}
