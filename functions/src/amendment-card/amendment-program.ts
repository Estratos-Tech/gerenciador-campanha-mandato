export type ProgramRecord={id:string;source:string;amendment:string;year?:number;budgetProgramCode?:string;budgetProgramName?:string;officialClassification?:boolean;budgetUnit?:string;budgetUnitName?:string;actionCode?:string;actionName?:string};
export type ProgramAmendment={amendment:string;essential?:{year:number};rows?:readonly ProgramRecord[];paymentStatus?:string};
export type TransferProgramIdentity={code:string;name:string;year:number;sourceId?:string;ministryCode?:string;ministry?:string;executor?:string;actionCode?:string;status?:'open'|'closing'|'upcoming'|'expired'|'unknown';endDate?:string;matches:readonly {kind:'explicit'|'candidate';amendment:string}[]};
export type AmendmentProgramIdentity={key:string;source:'siop'|'transferegov'|'transparencia';code:string;name:string|null;sourceId?:string;ministryCode?:string;ministry?:string;executor?:string;actionCode?:string;actionName?:string|null;budgetUnits?:string[];budgetUnitNames?:string[];budgetUnitLabels?:string[];status?:TransferProgramIdentity['status'];endDate?:string};

/** Exact published linkage only; proposal objects and programme-name guesses are excluded. */
export function identifyAmendmentPrograms(row:ProgramAmendment,programs:readonly TransferProgramIdentity[]=[]):AmendmentProgramIdentity[]{
  const year=row.essential?.year??Number(row.amendment.slice(0,4));
  if(!Number.isInteger(year)||!new RegExp(`^${year}\\d{8}$`).test(row.amendment))return [];
  const linked=new Map<string,AmendmentProgramIdentity>();
  for(const program of programs){
    if(program.year!==year||!program.matches?.some(match=>match.kind==='explicit'&&match.amendment===row.amendment))continue;
    const code=program.code.trim(),sourceId=program.sourceId?.trim()||'';
    const key=/^[A-Za-z0-9_.-]{1,64}$/.test(code)?`transferegov:${year}:${code}`:/^[A-Za-z0-9_.-]{1,64}$/.test(sourceId)?`transferegov-id:${year}:${sourceId}`:'';
    if(!key)continue;
    const actionCode=program.actionCode?.trim().toUpperCase()||'';
    const classifications=/^[A-Z0-9]{4}$/.test(actionCode)?(row.rows||[]).filter(record=>record.source==='transparencia'&&record.officialClassification===true&&record.amendment===row.amendment&&(record.year===undefined||record.year===year)&&record.actionCode?.trim().toUpperCase()===actionCode):[];
    const actionNames=[...new Set(classifications.map(record=>record.actionName?.trim()||'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    const budgetUnits=[...new Set(classifications.map(record=>record.budgetUnit?.trim()||'').filter(Boolean))].sort();
    const budgetUnitNames=[...new Set(classifications.map(record=>record.budgetUnitName?.trim()||'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    const unitNames=new Map<string,Set<string>>();
    for(const record of classifications){const unit=record.budgetUnit?.trim()||'';if(!unit)continue;const names=unitNames.get(unit)||new Set<string>(),name=record.budgetUnitName?.trim();if(name)names.add(name);unitNames.set(unit,names);}
    const budgetUnitLabels=[...unitNames].sort(([left],[right])=>left.localeCompare(right)).map(([unit,names])=>names.size?`${unit} · ${[...names].sort((a,b)=>a.localeCompare(b,'pt-BR')).join(' / ')}`:unit);
    const name=program.name.trim()||null,previous=linked.get(key);
    linked.set(key,{key,source:'transferegov',code:code||sourceId,name:previous?.name&&name?[...new Set([...previous.name.split(' / '),name])].sort().join(' / '):previous?.name||name,...(sourceId?{sourceId}:{}),ministryCode:program.ministryCode,ministry:program.ministry,executor:program.executor,actionCode:program.actionCode,actionName:actionNames.length?actionNames.join(' / '):null,budgetUnits,budgetUnitNames,budgetUnitLabels,status:program.status,endDate:program.endDate});
  }
  if(linked.size)return [...linked.values()].sort((a,b)=>a.key.localeCompare(b.key));
  const budget=new Map<string,AmendmentProgramIdentity>();
  for(const record of row.rows||[]){
    if(record.source==='transparencia'&&record.officialClassification===true&&record.amendment===row.amendment&&(record.year===undefined||record.year===year)&&/^\d{4}$/.test(record.budgetProgramCode||'')){
      const code=record.budgetProgramCode!,key=`siop:${year}:${code}`;
      const name=record.budgetProgramName?.trim()||null,previous=budget.get(key);
      budget.set(key,{key,source:'transparencia',code,name:previous?.name&&name?[...new Set([...previous.name.split(' / '),name])].sort().join(' / '):previous?.name||name});continue;
    }
    if(record.source!=='siop'||record.amendment!==row.amendment||record.year!==undefined&&record.year!==year)continue;
    const match=/^(\d{8})-\d{2}\.\d{5}\.\d{2}\.\d{3}\.(\d{4})\.[A-Z0-9]{4}\.\d{4}-\d{4}\.\d\.\d{3,4}\.\d{4}(?:\d{4})?\.\d-(?:\d{14}|total)$/i.exec(record.id);
    if(match&&match[1]===row.amendment.slice(4)){
      const key=`siop:${year}:${match[2]}`;if(!budget.has(key))budget.set(key,{key,source:'siop',code:match[2],name:null});
    }
  }
  return [...budget.values()].sort((a,b)=>a.key.localeCompare(b.key));
}

