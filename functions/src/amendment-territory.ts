import type {AmendmentRow} from './amendments-core';
/** Pure parser shared by the backend projection and the territorial UI. */
export const stateByIbgeCode: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};

const validStates = new Set(Object.values(stateByIbgeCode));
export function municipalityKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR").replace(/[’'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
const cleanPlace = (value: string | undefined) => {
  const place = value?.replace(/\s+/g, " ").trim() || "";
  return /^(?:n[aã]o informad[ao]|sem informa[cç][aã]o|nacional|nome n[aã]o publicado|munic[ií]pio n[aã]o publicado)$/i.test(place)
    ? ""
    : place;
};

export function publishedAmendmentLocation(record: {detail?:string;municipality?:string;uf?:string}) {
  const structured = record as typeof record & {
    municipality?: string;
    uf?: string;
  };
  let municipality = cleanPlace(structured.municipality);
  let uf = structured.uf?.trim().toUpperCase() || "";
  const explicit = (record.detail||'').match(
    /\bMunic[ií]pio:\s*([^;\n.]+?)\s*;\s*UF:\s*([A-Z]{2})\b/i,
  );
  if (explicit) {
    municipality ||= cleanPlace(explicit[1]);
    uf ||= explicit[2].toUpperCase();
  }
  if (!uf)
    uf = (record.detail||'').match(/\bUF:\s*([A-Z]{2})\b/i)?.[1]?.toUpperCase() || "";
  return validStates.has(uf) ? { uf, municipality } : null;
}


export const municipalBeneficiaryDocument=(row:AmendmentRow)=>{
  const explicit=String(row.beneficiaryDocument||'').trim(),fallback=String(row.beneficiary||'').trim();
  for(const value of [explicit,fallback])if(/^[\d./-]+$/.test(value)&&value.replace(/\D/g,'').length===14)return value.replace(/\D/g,'');
  return null;
};
export const municipalIndicationRow=(row:AmendmentRow)=>row.objectStage!=='proposal'&&row.objectStage!=='instrument'&&(
  row.source==='siop'&&(row.beneficiaryAmount!==undefined||row.objectStage==='indication')||
  row.source==='parcerias'&&(row.beneficiaryAmount!==undefined||row.objectStage==='indication')||
  row.source==='discricionarias'&&row.objectStage==='indication');
export const municipalTerritoryEvidenceRow=(row:AmendmentRow)=>{
  if(row.beneficiaryRole==='execution'||row.operationKind==='fund_transfer')return false;
  if(municipalIndicationRow(row))return true;
  if(['parcerias','discricionarias'].includes(row.source))return ['proposal_recipient','instrument_recipient'].includes(row.beneficiaryRole||'')&&['proposal','instrument'].includes(row.objectStage||'');
  if(row.source==='transferegov')return row.beneficiaryRole==='plan_beneficiary';
  if(row.source==='investsus-fns')return row.beneficiaryRole==='proposal_recipient'&&row.objectStage==='proposal';
  return row.source==='fnas'&&row.operationKind==='fund_programming'&&row.beneficiaryRole==='programmed_entity';
};
