import {AmendmentRow,sourceRecordEvidence,MonitorConfig,money} from './amendments-core';
import {publicBeneficiaries,publicTransferPages} from './amendments-public-transfers';
import {publicRow} from './amendment-public-policy';

export const PARCERIAS_OPERATIONAL_VERSION='parcerias-operational-v2';
const ids:Record<string,string>={'distribuicao-recurso-proposta':'id_distribuicao_recurso_proposta',proposta:'id_proposta',parceria:'id_parceria'};
const pages=(path:string,filter:Record<string,string>)=>publicTransferPages('parcerias',path,filter,ids[path]);

/** Keeps the internal ID and the externally published number as separate identities. */
export async function parceriasForAmendment(code:string):Promise<AmendmentRow[]>{
  if(!/^\d{12}$/.test(code))throw new Error('Código de emenda inválido.');
  const formatted=`${code.slice(0,4)}.${code.slice(4,8)}.${code.slice(8)}`;
  const distributions=(await pages('distribuicao-recurso-proposta',{nr_emenda_proposta:formatted})).filter(d=>String(d.nr_emenda_proposta||'').replace(/\D/g,'')===code);
  if(distributions.some(d=>!/^\d+$/.test(String(d.id_proposta||''))))throw new Error('Distribuição sem proposta identificada.');
  const proposalIds=[...new Set(distributions.map(d=>String(d.id_proposta)))];
  if(proposalIds.length>200)throw new Error('Mais de 200 propostas vinculadas à emenda; revisão necessária.');
  const rows:AmendmentRow[]=[];
  for(let start=0;start<proposalIds.length;start+=6){
    const group=await Promise.all(proposalIds.slice(start,start+6).map(async id=>{
      const proposals=(await pages('proposta',{id_proposta:id})).filter(p=>String(p.id_proposta)===id);
      if(proposals.length!==1)throw new Error('Proposta sem registro único no Transferegov.');
      const p=proposals[0];
      const partnerships=(await pages('parceria',{id_proposta:id})).filter(q=>String(q.id_proposta)===id);
      const external=[...new Set(partnerships.map(q=>String(q.nu_externo||'')).filter(Boolean))];
      const common={source:'parcerias' as const,amendment:code,year:Number(code.slice(0,4)),proposalId:id,...(external.length===1?{proposalNumber:external[0]}:{}),payment:false,transferProgramId:String(p.id_programa||''),object:String(p.ds_objeto||'')||undefined};
      const recipient={beneficiary:String(p.nm_ente_recebedor||''),beneficiaryDocument:/^\d{14}$/.test(String(p.cnpj_ente_recebedor||''))?String(p.cnpj_ente_recebedor):undefined,beneficiaryRole:'proposal_recipient' as const,municipality:String(p.nm_municipio_recebedor||'')||undefined,municipalityIbge:p.cd_ibge_recebedor?String(p.cd_ibge_recebedor):undefined,uf:String(p.sg_uf_recebedor||'')||undefined};
      const situation=String(p.situacao_proposta||'Situação não informada');
      const result:AmendmentRow[]=distributions.filter(d=>String(d.id_proposta)===id).map(d=>({...common,...recipient,diagnosticProvenance:{evidence:[...sourceRecordEvidence(d),...sourceRecordEvidence(p)]},id:`distribuicao-${d.id_distribuicao_recurso_proposta}`,status:situation,date:String(p.dt_proposta||''),dateKind:'submission',amount:money(d.valor_emenda),amendmentAttributedAmount:money(d.valor_emenda),operationKind:'proposal',objectStage:'proposal',expenseGroup:String(d.in_tipo_gnd||'')||undefined,detail:`Distribuição ${d.id_distribuicao_recurso_proposta}; proposta interna ${id}. Parcela atribuída à emenda, não pagamento.`}));
      result.push({...common,...recipient,diagnosticProvenance:{evidence:sourceRecordEvidence(p)},id:`proposta-${id}`,status:situation,date:String(p.dt_proposta||''),dateKind:'submission',amount:money(p.nr_vlr_total),amendmentAttributedAmount:result.every(r=>r.amendmentAttributedAmount!=null)?result.reduce((sum,r)=>sum+r.amendmentAttributedAmount!,0):null,operationKind:'proposal',objectStage:'proposal',detail:`Proposta interna ${id}; valor global, não atribuído automaticamente à emenda.`});
      for(const q of partnerships)result.push({...common,id:`parceria-${q.id_parceria}`,instrumentId:String(q.cd_parceria||q.id_parceria),beneficiary:'',beneficiaryRole:'instrument_recipient',status:String(q.in_situacao_parceria||'Situação não informada'),date:String(q.dh_assinatura||''),dateKind:'signature',amount:null,objectStage:'instrument',detail:`Instrumento ${q.cd_parceria||q.id_parceria}; proposta interna ${id}. Identidade do recebedor não publicada neste registro de instrumento.`});
      return result.map(publicRow);
    }));
    rows.push(...group.flat());
  }
  return rows;
}

/** Runs during collection, independently of cards. Failure preserves the previous source snapshot. */
export async function operationalParcerias(c:MonitorConfig,known:readonly AmendmentRow[]=[]){
  const indications=await publicBeneficiaries(c);
  const pattern=new RegExp(`^${c.year}${c.authorCode}\\d{4}$`);
  const codes=[...new Set([...known,...indications].map(r=>r.amendment).filter(code=>pattern.test(code)))];
  if(codes.length>200)throw new Error('Mais de 200 emendas para materialização operacional.');
  const rows=[...indications];
  for(const code of codes)rows.push(...await parceriasForAmendment(code));
  return rows;
}
