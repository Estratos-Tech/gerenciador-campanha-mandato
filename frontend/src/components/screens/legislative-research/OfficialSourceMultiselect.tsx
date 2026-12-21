 'use client';
import { SpatialMultiSelect } from '@/components/ui/FormControls';
export type OfficialSourceOption = { id: string; label: string; uf?: string };
export function OfficialSourceMultiselect({ options, value, onChange, disabled = false }: {
  options: OfficialSourceOption[]; value: string[]; onChange: (value: string[]) => void; disabled?: boolean;
}) {
  return <SpatialMultiSelect
    label="Fontes oficiais"
    options={options.map(option => ({ value: option.id, label: option.label, description: option.uf }))}
    value={value}
    onChange={onChange}
    disabled={disabled}
    placeholder="Buscar e selecionar fontes…"
    help="Selecione uma ou várias fontes; a busca considera o nome e o identificador oficial."
    removeLabel="Remover fonte"
  />;
}
