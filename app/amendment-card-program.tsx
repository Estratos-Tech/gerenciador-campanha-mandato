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
  const actionCodes=[...new Set((row.rows||[]).map(record=>record.actionCode?.trim()).filter(Boolean))] as string[];
  const actionNames=[...new Set((row.rows||[]).map(record=>record.actionName?.trim()).filter(Boolean))] as string[];
  const budgetUnits=[...new Set((row.rows||[]).map(record=>[record.budgetUnit,record.budgetUnitName].filter(Boolean).join(' · ')).filter(Boolean))];
  const linked=identities.length===1&&identities[0].source==='transferegov'?identities[0]:null;
  if(linked)return <div className="id">
    <div className="orgao">{[linked.ministryCode,linked.ministry].filter(Boolean).join(' ')||linked.name||linked.code}</div>
    <div className="l2"><span className="mono">{linked.actionCode?`Ação ${linked.actionCode}`:'Ação não informada'}</span>{linked.actionName?` · ${linked.actionName}`:linked.name&&(linked.ministryCode||linked.ministry)?` · ${linked.name}`:''}{deadline(linked)&&<span className={`prazo${linked.status==='expired'?' venc':''}`}>{deadline(linked)}</span>}</div>
    <div className="l3">Código do programa: <span className="prog mono">{linked.code}</span> · <span className="mono mudo">Emenda {row.amendment}</span></div>
    {linked.budgetUnitLabels?.length?<div className="l3">Unidade: {linked.budgetUnitLabels.join(' / ')}</div>:linked.executor&&<div className="l3">Órgão executor: {linked.executor}</div>}
  </div>;
  return <div className="id">
    <div className="orgao">{value}</div>
    {actionCodes.length>0&&<div className="l2"><span className="mono">Ação {actionCodes.join(', ')}</span>{actionNames.length>0&&` · ${actionNames.join(' / ')}`}</div>}
    <div className="l3">{identities.length>0&&<>Código do programa: <span className="prog mono">{identities.map(identity=>identity.code).join(' / ')}</span> · </>}<span className="mono mudo">Emenda {row.amendment}</span></div>
    <div className="l3">{budgetUnits.length>0?`Unidade: ${budgetUnits.join(' / ')}`:label}</div>
  </div>;
}
