export * from "./amendment-card/amendment-program";
import {identifyAmendmentPrograms,type ProgramAmendment,type TransferProgramIdentity,type AmendmentProgramIdentity} from "./amendment-card/amendment-program";

export function validateAmendmentProgramKey(value:unknown,year:number):string{
  if(value===undefined||value==='all')return 'all';
  if(value==='unidentified')return value;
  if(typeof value!=='string'||value.length>100)throw new Error('Filtro de programa inválido.');
  const match=/^(siop|transferegov|transferegov-id):(\d{4}):([A-Za-z0-9_.-]{1,64})$/.exec(value);
  if(!match||Number(match[2])!==year||match[1]==='siop'&&!/^\d{4}$/.test(match[3]))throw new Error('Filtro de programa inválido para este exercício.');
  return value;
}

/** Input is already scoped to the authorized author/year and ordered by payment date. */
export function amendmentProgramPage<T extends ProgramAmendment>(rows:readonly T[],programs:readonly TransferProgramIdentity[],{programKey='all',onlyPaid=false,page=1,pageSize=20}:{programKey?:string;onlyPaid?:boolean;page?:number;pageSize?:number}){
  const identified=rows.map(row=>({...row,programIdentities:identifyAmendmentPrograms(row,programs)}));
  const options=new Map<string,AmendmentProgramIdentity>();
  for(const row of identified)for(const program of row.programIdentities){
    const previous=options.get(program.key);
    options.set(program.key,{...program,name:previous?.name&&program.name?[...new Set([...previous.name.split(' / '),...program.name.split(' / ')])].sort().join(' / '):previous?.name||program.name});
  }
  const matchedRows=identified.filter(row=>(!onlyPaid||row.paymentStatus==='Pagamento registrado')&&(programKey==='all'||(programKey==='unidentified'?!row.programIdentities.length:row.programIdentities.some(program=>program.key===programKey))));
  const total=matchedRows.length,safePage=Math.min(Math.max(1,page),Math.max(1,Math.ceil(total/pageSize)));
  return {rows:matchedRows.slice((safePage-1)*pageSize,safePage*pageSize),page:safePage,total,hasMore:safePage*pageSize<total,matchedRows,programOptions:[...options.values()].sort((a,b)=>(a.name||a.code).localeCompare(b.name||b.code,'pt-BR')||a.key.localeCompare(b.key))};
}
