import {municipalityKey,stateByIbgeCode} from './amendment-territory';
import type {ExecutiveData} from './whatsapp-budget-executive';
import type {Query} from './whatsapp-query';

const stateNames:Record<string,string>={
  'acre':'AC','alagoas':'AL','amapa':'AP','amazonas':'AM','bahia':'BA','ceara':'CE',
  'distrito federal':'DF','espirito santo':'ES','goias':'GO','maranhao':'MA',
  'mato grosso do sul':'MS','mato grosso':'MT','minas gerais':'MG','para':'PA',
  'paraiba':'PB','parana':'PR','pernambuco':'PE','piaui':'PI','rio de janeiro':'RJ',
  'rio grande do norte':'RN','rio grande do sul':'RS','rondonia':'RO','roraima':'RR',
  'santa catarina':'SC','sao paulo':'SP','sergipe':'SE','tocantins':'TO',
};
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function budgetMunicipalitySelection(question:string){
  const match=/munic[ií]pio\s+(?:de|do)\s+(.+?)(?=\s+(?:em|no estado|na uf|uf)\s+|\s+20\d{2}|[?!]|$)/i.exec(question);
  return {requested:/\bpor munic[ií]pios?\b|\bmunic[ií]pio\s+(?:de|do)\s+/i.test(question),
    municipality:match?.[1].trim(),geographicQuestion:match?question.replace(match[0],''):question};
}

/** Names and explicit state codes only; an ambiguous selection must not become national. */
export function budgetTerritorySelection(question:string){
  let text=normalize(question);
  const selected=new Set<string>();
  for(const [name,uf] of Object.entries(stateNames).sort((a,b)=>b[0].length-a[0].length)){
    const pattern=new RegExp(`\\b${name}\\b`,'g');
    if(name==='para'&&!/pará/i.test(question)&&!/(?:no|estado do|estado de) para\b/.test(text))continue;
    if(pattern.test(text)){selected.add(uf);text=text.replace(pattern,' ');}
  }
  for(const uf of Object.values(stateByIbgeCode)){
    if(new RegExp(`\\b${uf}\\b`).test(question)||
      new RegExp(`\\b(?:em|no|na|uf|estado)\\s*:?\\s*${uf.toLowerCase()}\\b`).test(text))selected.add(uf);
  }
  let unknownCode=false;
  for(const list of text.matchAll(/\b(?:ufs?|em|no|na)\s*:?\s*([a-z]{2}(?:\s*(?:,|e|ou)\s*[a-z]{2})*)\b/g)){
    for(const code of list[1].match(/\b[a-z]{2}\b/g)??[]){
      if(Object.values(stateByIbgeCode).includes(code.toUpperCase()))selected.add(code.toUpperCase());
      else if(!['de','do','da','em','no','na','um','os','as','ou'].includes(code))unknownCode=true;
    }
  }
  const code=text.match(/\b(?:uf|estado (?:de|do))\s*:?\s*([a-z]{2})\b/)?.[1];
  const invalid=selected.size>1||unknownCode||
    !!(code&&!['de','do','da','em','no','na'].includes(code)&&!Object.values(stateByIbgeCode).includes(code.toUpperCase()))||
    !selected.size&&/\bestado (?:de|do|da)\b/.test(text);
  return {requested:selected.size>0||/\b(?:por (?:uf|estado)s?|territorial|todas as ufs)\b/.test(text),
    uf:selected.size===1?[...selected][0]:undefined,invalid};
}

export function budgetTerritoryClarification(question:string,previous:Query|null):string|undefined{
  const text=normalize(question);
  if(!/emenda|orcament/.test(text)&&previous?.module!=='emendas')return;
  const municipal=budgetMunicipalitySelection(question);
  const selection=budgetTerritorySelection(municipal.geographicQuestion);
  if(municipal.requested&&!selection.uf&&!previous?.uf)return 'Para detalhar municípios, informe uma UF válida junto dos exercícios desejados. Exemplo: “emendas por município em RO em 2025 e 2026”.';
  if(selection.invalid)return 'O resumo aceita todas as UFs ou uma UF válida por consulta. Refaça o pedido com “emendas em RO em 2025 e 2026”, informando a UF e os exercícios desejados.';
  if(selection.requested&&/beneficiar|minist|orgao|programa|regiao|rp\s*\d|individu|bancada|comissao|acima|abaixo|somente/.test(text))
    return 'O resumo por UF ainda não aceita esses filtros adicionais. Para consultar parcelas municipais conhecidas, peça “emendas por UF em 2025 e 2026”, com os exercícios desejados.';
}

const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function territoryEntries(data:ExecutiveData):string[]{
  const municipal=data.query.groupBy==='municipality';
  const territory=data.executiveSummary?.territory;
  if(!territory)return [];
  const states=(municipal?data.executiveSummary!.municipalTerritory.municipalities:territory.states).filter(state=>
    (!data.query.uf||state.uf===data.query.uf)&&(!municipal||!data.query.municipality||
      'municipality' in state&&municipalityKey(String(state.municipality))===municipalityKey(data.query.municipality)));
  const labels:Record<string,string>={indications:'Indicações',committed:'Empenhado',paid:'Pago',withoutCommitment:'Sem empenho'};
  const entries=states.map(state=>{
    const lines=['municipality' in state?`${state.municipality}/${state.uf}: ${state.amendments} emenda(s) com projeção.`:
      `${state.uf}: ${state.amendments} emenda(s) com projeção; ${state.ufOnlyRecords} registro(s) somente estaduais fora das parcelas municipais.`];
    for(const metric of state.metrics){
      const value=metric.knownAmount===null?'indisponível':`${money(metric.knownAmount)} de parcelas conhecidas`;
      const coverage=metric.coverage==='conflict'?'conflito':metric.coverage==='partial'?'parcial':'indisponível';
      lines.push(`${labels[metric.key]}: ${value}; cobertura ${coverage}; ${metric.unlocated} sem localização, ${metric.conflicts} conflito(s).`);
    }
    return lines.join('\n');
  });
  if(!states.length)entries.push(`${data.query.municipality?data.query.municipality+'/':''}${data.query.uf??'UFs'}: projeção territorial indisponível neste recorte; isso não confirma ausência de destinação ou execução.`);
  entries.push(...(data.exercises??[]).map(exercise=>`${exercise.year}: posição ${exercise.generatedAt?new Date(exercise.generatedAt).toISOString():'indisponível'}; ${exercise.summary?.scopeComplete&&exercise.generatedAt?'retrato completo':'retrato incompleto ou indisponível'}.`));
  return entries;
}

export function renderBudgetTerritory(data:ExecutiveData,withEntries=true):string{
  const summary=data.executiveSummary;
  if(!summary)return data.notice;
  const period=summary.year===null?summary.years.join(', '):String(summary.year);
  const dimension=data.query.groupBy==='municipality'?'município':'UF';
  const lines=[`Parcelas municipais de emendas por ${dimension}${data.query.uf?' — '+data.query.uf:''} — ${period}`,
    `Universo autorizado: ${summary.amendments} emenda(s); ${summary.territory.withoutStateProjection} sem projeção estadual.`,
    `Subtotais territoriais parciais; total completo ${dimension==='UF'?'da UF':'do município'} e taxas de execução indisponíveis. Valores ausentes não são zero.`,
    'Uma emenda pode aparecer em várias UFs. Contagens e lacunas estaduais não formam um total nacional exclusivo.'];
  if(!summary.scopeComplete)lines.push('Cobertura parcial do retrato.');
  if(data.unavailableYears?.length)lines.push(`Exercícios sem retrato confirmado: ${data.unavailableYears.join(', ')}.`);
  if(summary.year===null)lines.push('Valores nominais dos exercícios selecionados, sem correção monetária.');
  if(withEntries)lines.push(...territoryEntries(data));
  lines.push(data.notice,'Pagamento publicado não confirma crédito bancário.');
  return lines.join('\n');
}
