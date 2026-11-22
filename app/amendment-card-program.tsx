import {identifyAmendmentPrograms,type ProgramAmendment,type TransferProgramIdentity,type AmendmentProgramIdentity} from '@/functions/src/amendment-program';

export function AmendmentCardProgram({row,programs=[],loading=false}:{row:ProgramAmendment&{programIdentities?:AmendmentProgramIdentity[]};programs?:readonly TransferProgramIdentity[];loading?:boolean}) {
  const identities=row.programIdentities??identifyAmendmentPrograms(row,programs);
  const transfer=identities.some(program=>program.source==='transferegov');
  const label=identities.length?transfer?'Programa de transferência':'Programa orçamentário':'Programa';
  const value=identities.length?identities.map(program=>program.name?[program.name,program.code].filter(Boolean).join(' · '):program.source!=='transferegov'?`${program.code} · nome não informado`:program.code).join(' / '):loading?'Consultando programas…':'Não informado nesta consulta';
  return <div className="mb-2 space-y-1">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="break-words text-base font-semibold">{value}</p>
  </div>;
}
