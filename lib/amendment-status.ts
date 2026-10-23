/** Display source fields without interpreting a plan state as a bank payment. */
export function amendmentSourceStatus(row: {source:string;id:string;status:string}) {
  if (row.source === 'siop') return {label:'Situação',value:'Este registro do SIOP não fornece uma situação textual de pagamento.'};
  const label = row.source === 'transferegov'
    ? (row.id.startsWith('ob-') ? 'Situação da ordem de pagamento' : 'Situação do plano de ação')
    : row.source === 'transparencia'
      ? (row.id.startsWith('doc-') ? 'Fase do documento' : 'Tipo de emenda')
      : 'Situação informada pela fonte';
  return {label,value:row.status && row.status !== 'undefined' && row.status !== 'null' ? row.status : 'Não informado pela fonte'};
}
