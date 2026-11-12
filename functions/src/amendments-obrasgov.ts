import {AmendmentRow,json,money} from './amendments-core';
import {CanonicalFinancialFact} from './amendment-financial-facts';

const base='https://api-publica.obrasgov.gestao.gov.br/obras';
type Item=Record<string,unknown>;
async function pages(path:string,filter:Record<string,string>):Promise<Item[]>{
  const out:Item[]=[];
  for(let page=1;page<=100;page++){
    const result=await json(`${base}/${path}?${new URLSearchParams({...filter,pagina:String(page),tamanho_da_pagina:'200'})}`);
    if(!Array.isArray(result.data)||!Number.isInteger(result.total_pages)||result.total_pages>100)throw new Error('Resposta incompleta do Obrasgov.');
    out.push(...result.data);
    if(page>=result.total_pages)return out;
  }
  throw new Error('Consulta Obrasgov excedeu 100 páginas.');
}
export async function obrasgovForFacts(code:string,facts:readonly CanonicalFinancialFact[]):Promise<AmendmentRow[]>{
  const commitments=facts.filter(f=>f.phase==='COMMITMENT'&&f.documentType==='NE');
  if(commitments.length>30)throw new Error('Mais de 30 empenhos para cruzar com Obrasgov; revisão necessária.');
  const rows:AmendmentRow[]=[],projectIds=new Set<string>();
  for(const fact of commitments){
    const number=`${fact.year}NE${fact.documentNumber}`;
    const matches=(await pages('empenho',{ug_emitente:fact.managementUnit,nr_empenho:number})).filter(e=>String(e.ug_emitente)===fact.managementUnit&&String(e.nr_empenho).toUpperCase()===number);
    for(const e of matches){
      const projectId=String(e.id_projeto_investimento||'');
      if(!projectId)continue;
      projectIds.add(projectId);
      rows.push({id:`empenho-${projectId}-${fact.key}`,source:'obrasgov',amendment:code,beneficiary:String(e.credor||''),status:'Empenho vinculado a projeto',date:String(e.data_emissao||''),amount:money(e.valor_empenho),payment:false,documentCode:fact.documentCode,projectId,detail:`Projeto ${projectId}; UG ${fact.managementUnit}; NE ${number}. Vínculo pela UG e número integral do empenho.`});
    }
  }
  if(projectIds.size>30)throw new Error('Mais de 30 projetos vinculados aos empenhos; revisão necessária.');
  for(const projectId of projectIds){
    const projects=(await pages('projeto-investimento',{id_projeto_investimento:projectId})).filter(p=>String(p.id_projeto_investimento)===projectId);
    for(const p of projects)rows.push({id:`projeto-${projectId}`,source:'obrasgov',amendment:code,beneficiary:String(p.organizacao_resp||''),status:String(p.situacao||'Situação não informada'),date:String(p.dt_cadastro||''),amount:null,payment:false,projectId,projectName:String(p.desc_nome||p.desc_projeto||'Projeto sem nome'),detail:`${p.desc_nome||p.desc_projeto||'Projeto sem nome'}. Projeto ${projectId}; início previsto ${p.dt_inicial_prevista||'não informado'}; fim previsto ${p.dt_final_prevista||'não informado'}.`});
    const physical=(await pages('execucao-fisica',{id_projeto_investimento:projectId})).filter(e=>String(e.id_projeto_investimento)===projectId);
    for(const [index,e] of physical.entries()){
      const percent=money(e.percentual_execucao_fisica);
      rows.push({id:`execucao-fisica-${projectId}-${index}`,source:'obrasgov',amendment:code,beneficiary:'',status:'Execução física publicada',date:String(e.dt_atualizacao_execucao||e.dt_cadastro_execucao||''),amount:null,payment:false,projectId,physicalPercent:percent===null?undefined:percent,detail:`Projeto ${projectId}; execução física ${percent===null?'não informada':`${percent}%`}; instrumento ${e.tipo_instrumento||'não informado'}. Percentual sobre o projeto, não sobre o valor da emenda.`});
    }
  }
  return rows;
}
