import {identifyAmendmentPrograms,type ProgramAmendment,type TransferProgramIdentity,type AmendmentProgramIdentity} from '@/lib/amendment-program';

const shortDate=(value:string|undefined)=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?`${value!.slice(8,10)}/${value!.slice(5,7)}`:'';

function deadline(identity:AmendmentProgramIdentity){
  const end=shortDate(identity.endDate);
  if(!end)return '';
  if(identity.status==='expired')return `Expirou ${end}`;
  if(identity.status==='closing'||identity.status==='open')return `Encerra ${end}`;
  if(identity.status==='upcoming')return `Abre futuramente · encerra ${end}`;
  return `Prazo até ${end}`;
}

export function AmendmentCardProgram({row,programs=[],loading=false}:{row:ProgramAmendment&{programIdentities?:AmendmentProgramIdentity[]};programs?:readonly TransferProgramIdentity[];loading?:boolean}) {
  const live=identifyAmendmentPrograms(row,programs),persisted=row.programIdentities;
  const identities=persisted?.some(program=>program.source==='transferegov')?persisted:live.some(program=>program.source==='transferegov')?live:persisted??live;
  const transfer=identities.some(program=>program.source==='transferegov');
  const label=identities.length?transfer?'Programa de transferência':'Programa orçamentário':'Programa';
  const value=identities.length?identities.map(program=>program.name?[program.name,program.code].filter(Boolean).join(' · '):program.source!=='transferegov'?`${program.code} · nome não informado`:program.code).join(' / '):loading?'Consultando programas…':'Não informado nesta consulta';
  const linked=identities.length===1&&identities[0].source==='transferegov'?identities[0]:null;
  if(linked)return <div className="space-y-1">
    <p className="break-words text-lg font-bold leading-snug tracking-tight">{[linked.ministryCode,linked.ministry].filter(Boolean).join(' ')||linked.name||linked.code}</p>
    <p className="break-words font-semibold">{linked.actionCode?`Ação ${linked.actionCode}`:'Ação não informada'}{linked.actionName?` · ${linked.actionName}`:linked.name&&(linked.ministryCode||linked.ministry)?` · ${linked.name}`:''}{deadline(linked)&&<span className="ml-2 inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold">{deadline(linked)}</span>}</p>
    <p className="text-sm text-muted-foreground">Código do programa: <span className="font-mono text-foreground">{linked.code}</span> · Emenda <span className="font-mono text-foreground">{row.amendment}</span></p>
    {linked.budgetUnitLabels?.length?<p className="text-sm">Unidade: {linked.budgetUnitLabels.join(' / ')}</p>:linked.executor&&<p className="text-sm">Órgão executor: {linked.executor}</p>}
  </div>;
  return <div className="space-y-1">
    <p className="amendment-card-label">{label}</p>
    <p className="break-words text-lg font-bold leading-snug tracking-tight">{value}</p>
  </div>;
}
