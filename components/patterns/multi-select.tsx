import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Domain owns the values; Base UI owns keyboard navigation, focus and dismissal. */
export function MultiSelect({ id, label, options, value, onValueChange, disabled = false, summary: customSummary, 'aria-describedby': describedBy }: {
  id?: string;
  label: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  value: string[];
  onValueChange: (value: string[]) => void;
  disabled?: boolean;
  summary?: string;
  'aria-describedby'?: string;
}) {
  const summary = customSummary || (value.length ? `${value.length} ${value.length === 1 ? 'selecionado' : 'selecionados'}` : 'Escolher opções');
  return <Select multiple value={value} onValueChange={onValueChange} disabled={disabled} items={options}>
    <SelectTrigger id={id} aria-label={label} aria-describedby={describedBy}><SelectValue>{summary}</SelectValue></SelectTrigger>
    <SelectContent className="b2" alignItemWithTrigger={false}>{options.map(option => <SelectItem key={option.value} value={option.value} disabled={option.disabled}>{option.label}</SelectItem>)}</SelectContent>
  </Select>;
}
