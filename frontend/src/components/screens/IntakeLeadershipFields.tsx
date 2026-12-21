"use client";

import { offices, stateCodes } from '@/lib/backend/political-directory';
import { emptyLeaderDraft, validateLeaderDraft, type LeaderDraft } from '@/lib/backend/leader-registration';
import type { IntakeLeadershipDetails } from '@/lib/backend/political-intake';
import { operationControl as control } from './PoliticalOperationsPrimitives';

export type IntakeDetailsDraft = Pick<LeaderDraft, 'officeDeclared' | 'partyDeclared' | 'uf' | 'municipalityCodeDeclared' | 'municipalityNameDeclared'>;
export const emptyIntakeDetails: IntakeDetailsDraft = {officeDeclared: '', partyDeclared: '', uf: '', municipalityCodeDeclared: '', municipalityNameDeclared: ''};

export function intakeDetailsDraft(details?: IntakeLeadershipDetails | null): IntakeDetailsDraft {
  return {officeDeclared: details?.officeDeclared ?? '', partyDeclared: details?.partyDeclared ?? '', uf: details?.uf ?? '', municipalityCodeDeclared: details?.municipalityCodeDeclared ?? '', municipalityNameDeclared: details?.municipalityNameDeclared ?? ''};
}

export function validateIntakeDetails(details: IntakeDetailsDraft) {
  const result = validateLeaderDraft({...emptyLeaderDraft, name: 'Liderança', ...details});
  if ('error' in result) return {error: result.error};
  const {officeDeclared, partyDeclared, uf, municipalityCodeDeclared, municipalityNameDeclared} = result.fields;
  return {details: {officeDeclared, partyDeclared, uf, municipalityCodeDeclared, municipalityNameDeclared}};
}

export function IntakeLeadershipFields({value, onChange, disabled = false, section = 'all'}: {value: IntakeDetailsDraft; onChange: (value: IntakeDetailsDraft) => void; disabled?: boolean; section?: 'identity' | 'territory' | 'all'}) {
  return <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
    {section !== 'territory' && <>
    <label className="grid gap-1 text-label-sm">Cargo / Papel político
      <select aria-label="Cargo / Papel político" className={control} value={value.officeDeclared} onChange={e => onChange({...value, officeDeclared: e.target.value as IntakeDetailsDraft['officeDeclared']})}>
        <option value="">Não declarado</option>{Object.entries(offices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-label-sm">Partido declarado (opcional)
      <input className={control} value={value.partyDeclared} maxLength={20} onChange={e => onChange({...value, partyDeclared: e.target.value})}/>
    </label>
    </>}
    {section !== 'identity' && <>
    <label className="grid gap-1 text-label-sm">UF
      <select aria-label="UF" className={control} value={value.uf} onChange={e => onChange({...value, uf: e.target.value as IntakeDetailsDraft['uf'], municipalityCodeDeclared: ''})}>
        <option value="">Não declarada</option>{Object.keys(stateCodes).sort().map(uf => <option key={uf}>{uf}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-label-sm">Município
      <input className={control} value={value.municipalityNameDeclared} maxLength={120} onChange={e => onChange({...value, municipalityNameDeclared: e.target.value})}/>
    </label>
    <label className="grid gap-1 text-label-sm">Código IBGE (7 dígitos)
      <input className={control} inputMode="numeric" maxLength={7} value={value.municipalityCodeDeclared} onChange={e => onChange({...value, municipalityCodeDeclared: e.target.value})}/>
    </label>
    </>}
  </fieldset>;
}
