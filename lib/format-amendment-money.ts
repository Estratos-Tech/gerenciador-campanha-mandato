export function formatAmendmentMoney(value:number|null|undefined,missing='Não informado'){
  return value===null||value===undefined||!Number.isFinite(value)
    ? missing
    : value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
}

function parseSourceAmount(value:string){
  if(!/^-?\d[\d.,]*$/.test(value))return null;
  const normalized=value.includes(',')?value.replace(/\./g,'').replace(',','.'):value;
  const parsed=Number(normalized);
  return Number.isFinite(parsed)?parsed:null;
}

export function formatAmendmentMoneyString(value:string){
  const parsed=parseSourceAmount(value.trim());
  return parsed===null?value:formatAmendmentMoney(parsed);
}

// A normalized detail can come from an older cache entry with unformatted source amounts.
// Restrict replacement to known monetary labels; document and amendment identifiers stay intact.
export function formatAmendmentMoneyText(detail:string){
  return detail.replace(/(\b(?:dota[cç][aã]o|empenhado|liquidado|pago no exerc[ií]cio|pago|restos pagos|impedimento|valor do DH)\s*:\s*)(?:R\$\s*)?(-?\d+(?:[.,]\d+)*)/gi,
    (match,prefix:string,amount:string)=>{
      const parsed=parseSourceAmount(amount);
      return parsed===null?match:`${prefix}${formatAmendmentMoney(parsed)}`;
    });
}
