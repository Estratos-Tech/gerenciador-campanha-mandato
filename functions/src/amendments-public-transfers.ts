import {publicRow} from './amendment-public-policy';
import {AmendmentRow,sourceRecordEvidence,MonitorConfig,json,money,normalize} from './amendments-core';

type Item=Record<string,any>;
export const PUBLIC_TRANSFER_VERSION='public-transfers-workplan-v2';
const base='https://api-publica.transferegov.gestao.gov.br';
/** Complete stable pagination, with no acceptance of a repeated/truncated/moving page. */
export async function publicTransferPages(module:'parcerias'|'especiais',path:string,params:Record<string,string>,idField:string):Promise<Item[]> {
  const rows:Item[]=[],ids=new Set<string>();let total:number|undefined;
  for(let page=1;page<=100;page++){
    const r=await json(`${base}/${module}/${path}?${new URLSearchParams({...params,pagina:String(page),tamanho_da_pagina:'200'})}`);
    if(!Array.isArray(r.data)||!Number.isInteger(r.total_pages)||!Number.isInteger(r.total_items)||r.total_items<0||r.total_pages>100||r.page_number!==page||r.total_items>20000||total!==undefined&&total!==r.total_items)throw new Error('Paginação pública incompleta ou alterada durante a coleta.');
    total=r.total_items;
    for(const item of r.data){const id=String(item[idField]??'');if(!id||ids.has(id))throw new Error('Registro público sem ID ou repetido; coleta descartada.');ids.add(id);rows.push(item);}
    if(page>=r.total_pages){if(rows.length!==total)throw new Error('Quantidade publicada diverge da coleta; resultado anterior preservado.');return rows;}
  }
  throw new Error('Consulta pública excedeu o limite de páginas.');
}
export function publicBeneficiaryRows(records:Item[],c:MonitorConfig):AmendmentRow[]{
  return records.map(r=>{
    const digits=String(r.nr_emenda||'').replace(/\D/g,''),code=digits.length===8?`${c.year}${digits}`:digits;
    if(Number(r.aa_emenda)!==c.year||String(r.cd_parlamentar)!==c.authorCode||!new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(code))throw new Error('Beneficiário fora do autor/exercício autorizado.');
    const document=String(r.nr_cnpj_beneficiario_emenda||'').replace(/\D/g,'');
    return {diagnosticProvenance:{evidence:sourceRecordEvidence(r)},id:`public-beneficiary-${r.id_beneficiario_emenda_parlamentar_programa}`,source:'parcerias',amendment:code,year:c.year,beneficiary:String(r.nm_beneficiario_emenda||''),beneficiaryDocument:/^\d{14}$/.test(document)?document:undefined,beneficiaryRole:'indication',status:'Beneficiário vinculado à emenda e ao programa',date:'',amount:money(r.vl_total_emenda),payment:false,beneficiaryAmount:money(r.vl_total_emenda),objectStage:'indication',rp:normalize(r.in_tipo_emenda_parlamentar).includes('individual')?'RP6':undefined,transferProgramId:String(r.id_programa||''),detail:`Vínculo público ${r.id_beneficiario_emenda_parlamentar_programa}; programa ${r.id_programa}. Valor destinado ao beneficiário, não pagamento. Município: ${r.nm_municipio_beneficiario_emenda||'não informado'}; UF: ${r.sg_uf_beneficiario_emenda||'não informada'}.`};
  }).map(row=>publicRow(row as AmendmentRow));
}
export async function publicBeneficiaries(c:MonitorConfig){
  const rows=await publicTransferPages('parcerias','beneficiario_emenda_parlamentar',{aa_emenda:String(c.year),cd_parlamentar:c.authorCode},'id_beneficiario_emenda_parlamentar_programa');
  return publicBeneficiaryRows(rows,c);
}
export function publicPlanHistoryRows(items:Item[],plan:Item,c:MonitorConfig):AmendmentRow[]{
  const code=String(plan.numero_emenda_parlamentar_plano_acao||'').replace(/\D/g,'');
  if(Number(plan.ano_emenda_parlamentar_plano_acao)!==c.year||String(plan.codigo_parlamentar_emenda_plano_acao)!==c.authorCode||!new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(code))throw new Error('Histórico fora do plano/autor/exercício autorizado.');
  return items.map(h=>{
    if(String(h.id_plano_acao)!==String(plan.id_plano_acao))throw new Error('Histórico pertence a outro plano de ação.');
    const when=String(h.data_hora_historico_plano_acao||'');
    if(when&&!Number.isFinite(Date.parse(when)))throw new Error('Histórico público com data inválida.');
    return {id:`public-plan-history-${h.id_historico_plano_acao}`,source:'transferegov',amendment:code,year:c.year,proposalId:String(plan.id_plano_acao),proposalNumber:String(plan.codigo_plano_acao||''),operationKind:'action_plan',dateKind:'published_update',beneficiary:'',status:String(h.situacao_historico_plano_acao||'Situação não informada'),date:when,amount:null,payment:false,objectStage:'proposal',detail:`Histórico do plano ${plan.codigo_plano_acao||plan.id_plano_acao}; operação ${h.operacao_historico_plano_acao||'não informada'}. ${String(h.descricao_historico_plano_acao||'')} Não equivale a pedido de remanejamento orçamentário.`};
  }).map(row=>publicRow(row as AmendmentRow));
}
export async function publicPlanHistory(c:MonitorConfig,plans:Item[]){
  const rows:AmendmentRow[]=[];
  if(plans.length>200)throw new Error('Mais de 200 planos para histórico; coleta não concluída.');
  for(const plan of plans){
    const items=await publicTransferPages('especiais','planos-acao-historico-especiais',{id_plano_acao:String(plan.id_plano_acao)},'id_historico_plano_acao');
    rows.push(...publicPlanHistoryRows(items,plan,c));
  }
  return rows;
}
