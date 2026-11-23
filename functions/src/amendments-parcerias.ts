import {AmendmentRow,json,money} from './amendments-core';

const base='https://api-publica.transferegov.gestao.gov.br/parcerias';
type Item=Record<string,unknown>;
async function pages(path:string,filter:Record<string,string>):Promise<Item[]>{
  const output:Item[]=[];
  for(let page=1;page<=100;page++){
    const result=await json(`${base}/${path}?${new URLSearchParams({...filter,pagina:String(page),tamanho_da_pagina:'200'})}`);
    if(!Array.isArray(result.data)||!Number.isInteger(result.total_pages)||result.total_pages>100)throw new Error('Resposta incompleta do Transferegov Parcerias.');
    output.push(...result.data);
    if(page>=result.total_pages)return output;
  }
  throw new Error('Consulta de Parcerias excedeu 100 páginas.');
}
export async function parceriasForAmendment(code:string):Promise<AmendmentRow[]>{
  if(!/^\d{12}$/.test(code))throw new Error('Código de emenda inválido.');
  const formatted=`${code.slice(0,4)}.${code.slice(4,8)}.${code.slice(8)}`;
  const distributions=(await pages('distribuicao-recurso-proposta',{nr_emenda_proposta:formatted})).filter(d=>String(d.nr_emenda_proposta||'').replace(/\D/g,'')===code);
  const proposalIds=[...new Set(distributions.map(d=>String(d.id_proposta||'')).filter(id=>/^\d+$/.test(id)))];
  if(proposalIds.length>200)throw new Error('Mais de 200 propostas vinculadas à emenda; revisão necessária.');
  const rows:AmendmentRow[]=[];
  for(const d of distributions)rows.push({id:`distribuicao-${d.id_distribuicao_recurso_proposta}`,source:'parcerias',amendment:code,beneficiary:'',status:'Distribuição de recurso à proposta',date:'',amount:money(d.valor_emenda),amendmentAttributedAmount:money(d.valor_emenda),proposalId:String(d.id_proposta||''),objectStage:'proposal',payment:false,expenseGroup:String(d.in_tipo_gnd||'')||undefined,detail:`Proposta ${d.id_proposta}; distribuição ${d.id_distribuicao_recurso_proposta}. Valor atribuído a esta emenda, não pagamento.`});
  for(let start=0;start<proposalIds.length;start+=6){
   const group=await Promise.all(proposalIds.slice(start,start+6).map(async id=>{
    const proposals=(await pages('proposta',{id_proposta:id})).filter(p=>String(p.id_proposta)===id);
    if(proposals.length!==1)throw new Error(`Proposta ${id} sem registro único no Transferegov.`);
    const p=proposals[0];
    const groupRows:AmendmentRow[]=[{id:`proposta-${id}`,source:'parcerias',amendment:code,proposalId:id,beneficiary:String(p.nm_ente_recebedor||''),status:String(p.situacao_proposta||'Situação não informada'),date:String(p.dt_proposta||''),amount:money(p.nr_vlr_total),amendmentAttributedAmount:null,payment:false,object:String(p.ds_objeto||'')||undefined,objectStage:'proposal',detail:`Proposta ${id}; programa ${p.id_programa}; valor global da proposta, não atribuído automaticamente à emenda.`}];
    const partnerships=(await pages('parceria',{id_proposta:id})).filter(q=>String(q.id_proposta)===id);
    for(const q of partnerships)groupRows.push({id:`parceria-${q.id_parceria}`,source:'parcerias',amendment:code,beneficiary:String(p.nm_ente_recebedor||''),status:String(q.in_situacao_parceria||'Situação não informada'),date:String(q.dh_assinatura||''),amount:null,payment:false,object:String(p.ds_objeto||'')||undefined,objectStage:'instrument',detail:`Instrumento ${q.cd_parceria||q.id_parceria}; proposta ${id}; processo ${q.cd_processo_sei||'não informado'}.`});
    return groupRows;
   }));
   rows.push(...group.flat());
  }
  return rows;
}
