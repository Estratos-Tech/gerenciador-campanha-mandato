import type {FinancialSourceCoverage} from './amendment-financial-projection';

type Failure = {code?:string;message?:string};
type FnsHealth = {deferredTargets?:Failure[];failedTargets?:Failure[]} | undefined;

/** Keep a source-wide failure from being attributed to an unrelated amendment. */
export function coverageForAmendment(coverage:readonly FinancialSourceCoverage[],code:string,fnsHealth:FnsHealth){
  return coverage.map(source=>{
    if(source.source!=='investsus-fns'||source.status!=='partial')return source;
    const deferred=fnsHealth?.deferredTargets?.find(item=>item.code===code);
    const failed=fnsHealth?.failedTargets?.find(item=>item.code===code);
    return {...source,message:deferred?.message||failed?.message||'A consulta pública FNS desta emenda tem cobertura limitada a propostas FAF por exercício e município; não confirma ausência de repasses nem pagamento.'};
  });
}
