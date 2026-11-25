import {archiveCsv, archiveVersion, discretionaryArchiveUrl} from './amendments-public-archive';
import {AmendmentRow, MonitorConfig, capturePublicSourcePayload, money} from './amendments-core';
import {observedFetch} from './observability';

type Link = Record<string, string>;
type Proposal = Record<string, unknown>;
const columns = ['idproposta', 'qualifproponente', 'codprogramaemenda', 'nremenda', 'beneficiarioemenda', 'tipoparlamentar', 'valorrepassepropostaemenda', 'valorrepasseemenda'];
const proposalFields = ['id_proposta', 'nr_proposta', 'nm_proponente', 'cd_identif_proponente', 'munic_proponente', 'uf_proponente', 'cod_munic_ibge', 'sit_proposta', 'vl_global_prop', 'dia_proposta', 'objeto_proposta'];

export function scopedDiscretionaryLink(row: Link, c: MonitorConfig) {
  return /^\d{4}$/.test(c.authorCode) && /^\d{8}$/.test(row.nremenda) && row.nremenda.startsWith(c.authorCode)
    && /^\d{13}$/.test(row.codprogramaemenda) && row.codprogramaemenda.slice(5, 9) === String(c.year)
    && row.tipoparlamentar === 'INDIVIDUAL' && (row.qualifproponente === 'BENEFICIARIO_EMENDA_PARLAMENTAR' || (!row.idproposta && !row.qualifproponente));
}

export function discretionaryRow(link: Link, c: MonitorConfig, proposal?: Proposal): AmendmentRow {
  if (!scopedDiscretionaryLink(link, c) || !/^\d{14}$/.test(link.beneficiarioemenda)) throw Error('Vínculo fora do recorte oficial ou sem CNPJ confirmado.');
  const amendment = String(c.year) + link.nremenda;
  const common = {source: 'discricionarias' as const, amendment, year: c.year, transferProgramId: link.codprogramaemenda,
    beneficiaryDocument: link.beneficiarioemenda, payment: false};
  if (!link.idproposta) return {...common, id: 'discr-ind-' + [amendment,link.codprogramaemenda,link.beneficiarioemenda].join('-'),
    beneficiary:'', beneficiaryRole:'indication', objectStage:'indication', status:'Indicação sem ID de proposta neste arquivo', date:'',
    amount:money(link.valorrepassepropostaemenda), detail:'Indicação publicada no arquivo de vínculos. Nenhuma proposta identificada nesta linha.'};
  const number = String(proposal?.nr_proposta || '');
  if (!proposal || !/^\d+$/.test(link.idproposta) || String(proposal.id_proposta) !== link.idproposta ||
      !/^\d+\/\d{4}$/.test(number) || number.split('/')[1] !== String(c.year) ||
      String(proposal.cd_identif_proponente) !== link.beneficiarioemenda) throw Error('Número, exercício ou CNPJ da proposta diverge do vínculo oficial.');
  return {...common, id:'discr-proposta-' + link.idproposta, proposalId:link.idproposta, proposalNumber:number, operationKind:'proposal', objectStage:'proposal',
    beneficiary:String(proposal.nm_proponente || ''), beneficiaryRole:'proposal_recipient', municipality:String(proposal.munic_proponente || ''),
    uf:String(proposal.uf_proponente || ''), municipalityIbge:String(proposal.cod_munic_ibge || ''), object:String(proposal.objeto_proposta || ''),
    date:String(proposal.dia_proposta || ''), dateKind:'submission', status:String(proposal.sit_proposta || 'Situação não publicada'),
    amount:money(proposal.vl_global_prop), amendmentAttributedAmount:money(link.valorrepassepropostaemenda),
    detail:'Vínculo, beneficiário e parcela publicados em siconv_emenda.csv. Número e situação publicados no cadastro de propostas do Transferegov.'};
}

export async function collectDiscretionaryProposals(c: MonitorConfig) {
  const version = await archiveVersion(discretionaryArchiveUrl);
  const archive = await archiveCsv(version, 'siconv_emenda.csv', row => scopedDiscretionaryLink(row, c), columns);
  capturePublicSourcePayload(version.url, JSON.stringify({year:c.year,authorCode:c.authorCode,memberHash:archive.memberHash,version,records:archive.rows}));
  const rows = new Map<string, AmendmentRow>();
  const ids = [...new Set(archive.rows.map(r => r.idproposta).filter(Boolean))];
  if (ids.length > 200 || ids.some(id => !/^\d+$/.test(id))) throw Error('Recorte de propostas excedeu o limite ou contém identificador inválido.');
  const proposals = new Map<string, Proposal>();
  for (let start=0; start<ids.length; start+=5) {
    await Promise.all(ids.slice(start,start+5).map(async id => {
      const url = 'https://api-publica.transferegov.gestao.gov.br/discricionarias/propostas?id_proposta=' + id;
      const response = await observedFetch(url, {redirect:'error',signal:AbortSignal.timeout(25000)});
      if (!response.ok) throw Error('Cadastro de propostas indisponível (HTTP ' + response.status + ').');
      const data = await response.json();
      if (data.total_items!==1 || data.data?.length!==1 || String(data.data[0].id_proposta)!==id) throw Error('Cadastro sem proposta única para o vínculo publicado.');
      const projection = Object.fromEntries(proposalFields.map(key => [key,data.data[0][key]]));
      capturePublicSourcePayload(url, JSON.stringify(projection));
      proposals.set(id,projection);
    }));
  }
  for (const link of archive.rows) {
    const row = discretionaryRow(link,c,proposals.get(link.idproposta));
    const key = row.amendment + ':' + row.id;
    const previous = rows.get(key);
    if (previous && JSON.stringify(previous)!==JSON.stringify(row)) throw Error('Vínculos divergentes para a mesma proposta. Retrato anterior preservado.');
    rows.set(key,row);
  }
  return [...rows.values()].map(r=>version.publishedAt?{...r,sourcePublishedAt:version.publishedAt}:r);
}
