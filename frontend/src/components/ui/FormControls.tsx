'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Check, Search } from 'lucide-react';
import { SpatialChip } from '@/design-system';
import { DropdownPanel } from './DropdownPanel';

export type SpatialOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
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
}: {
  label: string;
  value: T | '';
  options: SpatialOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  help?: ReactNode;
  error?: ReactNode;
  placeholder?: string;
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
    >{close => <div role="listbox" aria-label={label} className="mp-select-options">
      {options.map(option => <button
        type="button"
        role="option"
        aria-selected={option.value === value}
        key={option.value}
        className="mp-select-option"
        onClick={() => { onChange(option.value); close(); }}
      >
        <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        {option.value === value && <Check size={15} aria-hidden="true" />}
      </button>)}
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
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const term = normalize(query);
    return options.filter(option => normalize(`${option.label} ${option.value} ${option.description || ''}`).includes(term));
  }, [options, query]);
  const toggle = (option: T) => onChange(value.includes(option) ? value.filter(item => item !== option) : [...value, option]);
  const selected = value.map(item => options.find(option => option.value === item) || { value: item, label: item });
  const triggerLabel = value.length ? `${value.length} selecionada${value.length === 1 ? '' : 's'}` : 'Nenhuma selecionada';

  return <div className="mp-form-field">
    <span className="mp-form-label">{label}</span>
    <DropdownPanel
      label={<span className="mp-select-value">{triggerLabel}</span>}
      panelLabel={label}
      disabled={disabled}
      className={`mp-select-trigger ${variant === 'form' ? 'mp-select-trigger-form' : ''}`}
      panelClassName="mp-select-menu"
    >{close => <div className="mp-multiselect-panel">
      <div className="mp-multiselect-search-wrap"><Search size={15} aria-hidden="true" /><input
        type="search"
        autoFocus
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder={placeholder}
        aria-label={`Buscar ${label.toLowerCase()}`}
        className="mp-multiselect-search"
      /></div>
      <div role="listbox" aria-label={`${label} disponíveis`} aria-multiselectable="true" className="mp-multiselect-options">
        {filtered.map(option => <button
          type="button"
          role="option"
          aria-selected={value.includes(option.value)}
          key={option.value}
          className="mp-multiselect-option"
          onClick={() => toggle(option.value)}
        >
          <span className="mp-checkbox-mark" aria-hidden="true">{value.includes(option.value) && <Check size={13} />}</span>
          <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        </button>)}
        {!filtered.length && <p role="status" className="mp-field-help">Nenhuma opção corresponde à busca.</p>}
      </div>
      <div className="mp-multiselect-footer"><span>{value.length} selecionada(s)</span><button type="button" className="mp-link-button" onClick={() => onChange([])}>Limpar seleção</button><button type="button" className="mp-link-button" onClick={close}>Concluir</button></div>
    </div>}</DropdownPanel>
    {!!selected.length && <div className={`mp-selection-chips ${variant === 'form' ? 'mp-selection-chips-form' : ''}`} aria-label={`${label} selecionadas`}>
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
