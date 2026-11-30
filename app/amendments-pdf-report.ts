import {municipalBeneficiaryDocument,municipalTerritoryEvidenceRow,publishedAmendmentLocation,municipalityKey} from '../functions/src/amendment-territory';
import type {AmendmentRow} from '../functions/src/amendments-core';
import {matchesAmendmentTerritory,normalizeTerritoryFilter,hasTerritoryFilter,territoryIncludesLocation,territoryFilterLabel,type AmendmentTerritoryFilter,type AmendmentTerritoryFilterInput,type AmendmentTerritorySelection} from './amendments-map-model';
import type {Coverage, Unified} from './amendments-types';
import {summarizeAmendments} from './amendments-snapshot';
import {amendmentProposalSituations, proposalSituationLabels} from './amendments-dashboard-model';
import {prototypeAmendment} from './amendment-prototype-model';
import {projectAmendmentReportTable} from './amendment-report-table-model';
import {amendmentLimits} from './amendments-query-limits';
import {reportMoney, reportSources} from './amendment-report-projection';

export type AmendmentPdfOptions={
  theme:'light'|'dark';
  indicators:boolean;
  /** Compatibility key: includes proposal situations only, without comparison charts. */
  charts:boolean;
  amendments:boolean;
  /** Compatibility key: includes the shared detail table, never proposal cards. */
  proposals:boolean;
  limits:boolean;
};
export type AmendmentPdfInput={
  name:string;
  year:number;
  years?:readonly number[];
  positions?:readonly {year:number;generatedAt:number|null;collectiveCheckedAt?:string|null}[];
  missingYears?:readonly number[];
  filterWarnings?:readonly string[];
  tableSources?:readonly {amendment:string;sources:readonly Coverage[]}[];
  type:string;
  query:string;
  filterLabels?:readonly string[];
  territory?:AmendmentTerritorySelection;
  territoryFilter?:AmendmentTerritoryFilter;
  rows:readonly Unified[];
  sources:readonly Coverage[];
  generatedAt:number|null;
  collectiveCheckedAt?:string|null;
  partial:boolean;
  stale:boolean;
  options:AmendmentPdfOptions;
};

const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const date=(value:number|null)=>value&&Number.isFinite(value)?new Date(value).toLocaleString('pt-BR'):'Não informada';
const typeLabel=(value:string)=>({RP6:'Individuais · RP6',RP7:'Bancada · RP7',RP8:'Comissão · RP8',RP9:'Relator · RP9',RP3:'Programação · RP3',RP5:'Programação · RP5',all:'Todos os tipos'} as Record<string,string>)[value]||value;
const statusTone=(tone:string)=>({critical:'danger',attention:'warning',ministry:'warning',financial:'warning',success:'success'} as Record<string,string>)[tone]||'neutral';
const sourceState:Record<string,string>={ok:'Coleta concluída',partial:'Cobertura parcial',error:'Falha na coleta',unauthorized:'Acesso recusado na tentativa registrada',not_configured:'Não ativado',not_connected:'Não conectado',never_checked:'Ainda não consultado',unavailable:'Indisponível'};

/** Territorial view only; original financial metrics and source snapshot remain intact. */
export function territorialReportRecords(row:Unified,selection?:AmendmentTerritoryFilterInput){
 const filter=normalizeTerritoryFilter(selection);if(!hasTerritoryFilter(filter))return row.rows;
 const own=row.rows.filter(record=>record.amendment===row.amendment&&(record.year===undefined||record.year===row.essential.year));
 const matches=(geo:{uf:string;municipality?:string}|null)=>territoryIncludesLocation(filter,geo);
 return own.filter(record=>{
  if(record.beneficiaryRole==='execution')return false;
  const direct=publishedAmendmentLocation(record);if(direct?.municipality||direct?.uf&&filter.states.includes(direct.uf))return matches(direct);
  const doc=municipalBeneficiaryDocument(record as AmendmentRow);if(!doc)return false;
  const locations=new Map(own.filter(other=>municipalBeneficiaryDocument(other as AmendmentRow)===doc&&municipalTerritoryEvidenceRow(other as AmendmentRow)).map(publishedAmendmentLocation).filter((geo):geo is {uf:string;municipality:string}=>!!geo?.municipality).map(geo=>[`${geo.uf}:${municipalityKey(geo.municipality)}`,geo]));
  return locations.size===1&&(!direct?.uf||[...locations.values()][0].uf===direct.uf)&&matches([...locations.values()][0]);
 });
}

export function reportTerritoryFilter(input:Pick<AmendmentPdfInput,'territory'|'territoryFilter'>){return normalizeTerritoryFilter(input.territoryFilter!==undefined?input.territoryFilter:input.territory);}

/** Explicit report scope: preserve caller's other filters, then validate year and territory. */
export function selectAmendmentsPdfRows(input:Pick<AmendmentPdfInput,'rows'|'year'|'years'|'territory'|'territoryFilter'>){
 const years=input.years?.length?input.years:[input.year],filter=reportTerritoryFilter(input);
 return [...new Map(input.rows.filter(row=>years.includes(row.essential.year)&&matchesAmendmentTerritory(row,filter)).map(row=>[row.amendment,row])).values()];
}

/** Shared authorized content; renderers do not recalculate financial or territorial rules. */
export function prepareAmendmentsReport(input:AmendmentPdfInput){
  const territoryFilter=reportTerritoryFilter(input),territorial=hasTerritoryFilter(territoryFilter);
  const rows=selectAmendmentsPdfRows(input),years=input.years?.length?input.years:[input.year];
  const amendments=rows.map(row=>{const scopedRecords=territorialReportRecords(row,territoryFilter);const view=prototypeAmendment({...row,rows:scopedRecords});return {row,view,detailTable:projectAmendmentReportTable(view,row.amendment),excludedTerritorialRecords:row.rows.length-scopedRecords.length};});
  const operationalRows=territorial?rows.map(row=>({...row,rows:territorialReportRecords(row,territoryFilter)})):rows;
  const situations=amendmentProposalSituations(operationalRows,input.sources);
  const proposalMethod=territorial?`${situations.proposals} propostas vigentes com vínculo territorial seguro no recorte. A cobertura das fontes e os totais financeiros se referem às emendas completas; propostas sem localização segura não entram nesta visão. Ausência não confirma inexistência de propostas.`:`${situations.covered}/${situations.total} emendas com cobertura completa de propostas.${situations.unrepresented?` ${situations.unrepresented} emendas têm valor de propostas sem situação operacional classificada.`:''}`;
  const reportLimits=rows.flatMap(row=>{
    if(row.essential.rp!=='RP6')return [{amendment:row.amendment,message:'Vínculo coletivo sem atribuição pessoal de orçamento ou execução financeira ao parlamentar nesta consulta.'}];
    const financial=row.financial?{...row.financial,sourceCoverage:row.financial.sourceCoverage?.length?row.financial.sourceCoverage:input.sources.filter(source=>source.year===undefined||source.year===row.essential.year)}:undefined;
    return amendmentLimits({...row,financial}).map(message=>({amendment:row.amendment,message}));
  });
  const coverageWarnings=[...new Set([...(input.filterWarnings||[]),...(input.missingYears?.length?[`Anos / exercícios com lacunas: ${input.missingYears.join(', ')}. Retratos disponíveis desses anos permanecem incluídos; fontes ou tipos ausentes não equivalem a zero.`]:[])])];
  return {input,coverageWarnings,territoryFilter,territorial,territoryLabel:territoryFilterLabel(territoryFilter),rows,years,title:`Relatório de emendas · ${years.join(', ')}`,metrics:summarizeAmendments(rows),situations,proposalMethod,amendments,reportLimits};
}
export type PreparedAmendmentsReport=ReturnType<typeof prepareAmendmentsReport>;

/** A print-ready document built only from the authorized, complete dashboard snapshot. */
export function buildAmendmentsPdfHtml(input:AmendmentPdfInput){
  const {options}=input;
  const {territorial,rows,title,metrics,situations,proposalMethod,amendments,reportLimits,coverageWarnings}=prepareAmendmentsReport(input);
  const metricKeys=['budget','indications','proposals','committed','paid','withoutCommitment'] as const;
  const indicators=options.indicators?`<section><div class="section-title"><small>Totais das emendas completas selecionadas</small><h2>Indicadores</h2></div><div class="metrics">${metricKeys.map(key=>{
    const metric=metrics.find(item=>item.key===key)!;
    return `<article class="metric"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(metric.amount===null?'Indisponível':reportMoney(metric.amount))}</strong><small>${metric.covered}/${metric.total} emendas com valor confirmado</small></article>`;
  }).join('')}</div><p class="method">Cada indicador soma uma etapa ou classificação própria. Dotação, indicação, empenho e pagamento não devem ser somados entre si. Valores indisponíveis não são zero.${rows.some(row=>row.essential.rp!=='RP6')?' Vínculos coletivos não são atribuídos pessoalmente nem somados aos valores individuais.':''}</p></section>`:'';
  const charts=options.charts?`<section><div class="section-title"><small>Situação operacional</small><h2>Propostas vigentes identificadas</h2></div><div class="situation-list">${Object.entries(situations.counts).filter(([,count])=>count>0).map(([key,count])=>`<div><span>${escapeHtml(proposalSituationLabels[key as keyof typeof proposalSituationLabels])}</span><strong>${count}</strong></div>`).join('')||'<p class="empty">Situações indisponíveis neste retrato.</p>'}</div><p class="method">${escapeHtml(proposalMethod)}</p></section>`:'';
  const territorialExclusions:{amendment:string;count:number}[]=[];
  const cards=options.amendments?`<section><div class="section-title"><small>Resumo e valores das emendas completas</small><h2>${rows.length} ${rows.length===1?'emenda':'emendas'} no recorte</h2></div>${rows.length?amendments.map(({row,view,detailTable,excludedTerritorialRecords})=>{
    if(territorial&&excludedTerritorialRecords)territorialExclusions.push({amendment:row.amendment,count:excludedTerritorialRecords});
    const collective=row.essential.rp!=='RP6';
    const badges=collective?'':view.warningBadges.map(badge=>`<span class="badge ${statusTone(badge.tone)}">${escapeHtml(badge.label)}</span>`).join('');
    const values=view.metrics.map(metric=>`<div class="mini-metric metric-${escapeHtml(metric.key)}"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(reportMoney(metric.coverage==='conflict'?null:metric.amount))}</strong><small>${escapeHtml(({confirmed:'Confirmado',partial:'Parcial',unavailable:'Indisponível',conflict:'Em conferência'} as Record<string,string>)[metric.coverage]||'Indisponível')}</small></div>`).join('');
    const tableEvidence=input.tableSources?.find(item=>item.amendment===row.amendment);
    const table=options.proposals?`<div class="report-detail-table"><h4>Detalhamento da emenda</h4>${tableEvidence?`<p class="method">Inclui registros do detalhamento já aberto na interface. ${tableEvidence.sources.map(source=>`${escapeHtml(reportSources[source.source]||source.source)} · posição registrada ${escapeHtml(source.sourcePublishedAt||source.checkedAt||'não informada')}`).join('; ')}</p>`:''}${detailTable.rows.length?`<table aria-label="Tabela de operações da emenda ${escapeHtml(row.amendment)}"><colgroup>${[9,8,17,12,13,10,10,10,11].map(width=>`<col style="width:${width}%">`).join('')}</colgroup><thead><tr>${detailTable.headings.map(heading=>`<th>${escapeHtml(heading)}</th>`).join('')}</tr></thead><tbody>${detailTable.rows.map(line=>`<tr data-kind="${escapeHtml(line.kind)}"${line.group?' class="table-group"':''}>${line.cells.map(cell=>`<td>${escapeHtml(cell).replace(/\n/g,'<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>${detailTable.notes.map(note=>`<p class="method">${escapeHtml(note)}</p>`).join('')}`:'<p class="empty">Destinações e operações não individualizadas neste retrato. Ausência não confirma inexistência de propostas.</p>'}</div>`:'';
    return `<article class="amendment" data-amendment="${escapeHtml(row.amendment)}"><header><div><small>${escapeHtml(view.kicker)} · Exercício ${escapeHtml(row.essential.year)}</small><h3>Emenda ${escapeHtml(row.amendment)}</h3><p>${escapeHtml(view.title)} · ${escapeHtml(view.modality)}</p></div><span class="badge ${!collective&&view.coverage==='Cobertura confirmada'?'success':'warning'}">${escapeHtml(collective?'Vínculo institucional':view.coverage)}</span></header><div class="badges">${badges}</div><div class="amendment-metrics mini-dashboard" aria-label="Mini dashboard da emenda completa">${values}</div><div class="amendment-operational-summary"><h4>Resumo</h4><p class="summary">${escapeHtml(view.summary)}</p></div>${table}</article>`;
  }).join(''):`<p class="empty">${input.partial?'Nenhuma emenda identificada nos retratos disponíveis. Lacunas não confirmam ausência.':'Nenhuma emenda corresponde aos filtros selecionados.'}</p>`}</section>`:'';
  const limits=options.limits?`<section><div class="section-title"><small>Cobertura e interpretação</small><h2>Limites da consulta</h2></div><ul class="limits">${input.missingYears?.length?`<li><b>Anos / exercícios com lacunas:</b> ${escapeHtml(input.missingYears.join(', '))}. Retratos disponíveis desses anos permanecem incluídos; fontes ou tipos ausentes não equivalem a zero.</li>`:''}${input.partial?'<li><b>Retrato parcial.</b> Algumas fontes ou campos não têm cobertura completa.</li>':''}${input.stale?'<li><b>Retrato desatualizado.</b> A última posição disponível foi preservada.</li>':''}${reportLimits.map(item=>`<li><b>Emenda ${escapeHtml(item.amendment)}.</b> ${escapeHtml(item.message)}</li>`).join('')||(!input.partial&&!input.stale?'<li>Nenhum limite adicional foi informado pelas fontes neste retrato.</li>':'')}</ul></section>`:'';
  const methodology=`<section class="report-methodology"><div class="section-title"><small>Escopo da leitura</small><h2>Como interpretar o relatório</h2></div><p>Totais da emenda completa; não são parcelas exclusivas do território selecionado. Os mini dashboards usam os mesmos indicadores das fichas da interface: dotação, propostas vigentes, empenhado, pago, sem empenho e sem indicação. As etapas não são somadas entre si.</p>${territorial?`<p>Resumo e tabela usam somente os vínculos territorialmente atribuíveis ao recorte selecionado, sem recalcular os totais financeiros da emenda. A tabela conserva os rótulos publicados e as lacunas, não confirma crédito em conta.</p><ul>${territorialExclusions.map(item=>`<li>Emenda ${escapeHtml(item.amendment)}: ${item.count} registros de outros destinos ou sem atribuição territorial segura ficaram fora desta visão.</li>`).join('')}</ul>`:''}</section>`;
  const sourceList=input.sources.map(source=>`<li><strong>${source.year?`Exercício ${source.year} · `:''}${escapeHtml(reportSources[source.source]||source.source)}</strong><span>${escapeHtml(sourceState[source.status]||source.status)} · ${escapeHtml(source.message||'Sem mensagem de cobertura')} · consulta ${escapeHtml(source.checkedAt||'não informada')}${source.sourcePublishedAt?` · posição publicada ${escapeHtml(source.sourcePublishedAt)}`:''}</span></li>`).join('')||'<li>Fontes não informadas neste retrato.</li>';
  const positions=input.positions?.length?input.positions:[{year:input.year,generatedAt:input.generatedAt,collectiveCheckedAt:input.collectiveCheckedAt}];
  const positionLabels=positions.map(item=>`<span>Exercício ${item.year} · coleta RP6: ${escapeHtml(date(item.generatedAt))}${input.type!=='RP6'?` · consulta coletiva: ${escapeHtml(item.collectiveCheckedAt||'Não informada')}`:''}</span>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
  @font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-2.ttf') format('truetype');font-weight:400;font-display:swap}@font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-6.ttf') format('truetype');font-weight:800;font-display:swap}
  :root{color-scheme:${options.theme};--bg:${options.theme==='dark'?'#070b16':'#f4f8fc'};--card:${options.theme==='dark'?'#0a1d31':'#fff'};--text:${options.theme==='dark'?'#f3f6ff':'#172b42'};--muted:${options.theme==='dark'?'#aebbd3':'#51657a'};--line:${options.theme==='dark'?'#253451':'#ccd8e3'};--blue:${options.theme==='dark'?'#a6c5ff':'#327eb8'};--green:${options.theme==='dark'?'#3ccf8e':'#087855'};--orange:${options.theme==='dark'?'#e8b23a':'#946100'};--red:${options.theme==='dark'?'#ff7189':'#a62642'}}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:12px/1.5 Manrope,Arial,sans-serif}main{max-width:1400px;margin:auto;padding:34px 38px}header.hero{padding:28px 30px;border:1px solid var(--line);border-radius:18px;background:var(--card)}header.hero small,.section-title small{color:var(--blue);font-weight:800;letter-spacing:.12em;text-transform:uppercase}h1{font-size:29px;margin:7px 0}h2{font-size:19px;margin:4px 0 12px}h3{font-size:17px;margin:3px 0}h4{font-size:13px;margin:0 0 10px}p{margin:4px 0}.meta{display:flex;gap:9px;flex-wrap:wrap;margin-top:14px}.meta span,.badge{border-radius:999px;padding:4px 9px;background:color-mix(in srgb,var(--blue) 13%,transparent);color:var(--blue);font-size:10px;font-weight:800}.badge.warning{background:color-mix(in srgb,var(--orange) 16%,transparent);color:var(--orange)}.badge.danger{background:color-mix(in srgb,var(--red) 14%,transparent);color:var(--red)}.badge.success{background:color-mix(in srgb,var(--green) 15%,transparent);color:var(--green)}.badge.neutral{color:var(--muted)}section{margin-top:25px}.section-title{margin-bottom:12px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.metric,.amendment,.proposal{border:1px solid var(--line);border-left:4px solid #327eb8;border-radius:12px;background:var(--card)}.metric{display:grid;gap:5px;padding:13px}.metric span,.amendment-metrics span{color:var(--muted);font-size:10px}.metric strong{font-size:16px;white-space:nowrap}.metric small,.method,.proposal small{color:var(--muted);font-size:10px}.method{margin-top:9px}.amendment{padding:17px 19px;margin:12px 0;break-inside:auto}.amendment>header,.mini-dashboard{break-inside:avoid}.amendment>header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.amendment>header>.badge{flex:0 0 auto}.amendment header small{color:var(--blue);font-weight:800}.amendment header p{color:var(--muted)}.badges{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.amendment-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;border-top:1px solid var(--line);padding-top:9px}.amendment-metrics>div{display:grid}.amendment-metrics strong{font-size:11px;white-space:nowrap}.summary{margin-top:10px;font-weight:700}.proposal-block{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.proposal-block h4 small{font-weight:400;color:var(--muted)}.proposal{padding:9px 11px;margin:7px 0;break-inside:avoid-page}.proposal>div:first-child{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.proposal p{font-weight:700}.proposal-money{display:flex;gap:14px;flex-wrap:wrap;color:var(--muted);font-size:10px}.situation-list{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}.situation-list div{display:flex;justify-content:space-between;border:1px solid var(--line);border-radius:9px;padding:7px 10px}.limits{padding-left:20px}.limits li{margin:7px 0;break-inside:avoid-page}.sources{padding:0;list-style:none}.sources li{display:flex;gap:10px;border-bottom:1px solid var(--line);padding:7px 0}.sources strong{min-width:155px}.sources span{color:var(--muted)}.empty{color:var(--muted)}footer{margin-top:24px;padding-top:10px;border-top:1px solid var(--line);color:var(--muted);font-size:10px}
  .print-page-background{display:none}.mini-dashboard{gap:8px;margin-top:12px;padding-top:12px}.mini-metric{padding:10px;border:1px solid var(--line);border-radius:9px;background:color-mix(in srgb,var(--blue) 7%,var(--card))}.mini-metric span{font-weight:700}.mini-metric strong{font-size:14px;margin-top:5px}.mini-metric small{color:var(--muted);font-size:9px}.mini-metric.metric-withoutCommitment{border-color:var(--blue)}.amendment-operational-summary{margin-top:14px}.amendment-operational-summary h4{margin-bottom:5px;color:var(--blue)}.amendment-operational-summary .summary{font-weight:500;line-height:1.65}
  .report-detail-table{margin-top:16px;break-inside:auto}.report-detail-table table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:9px}.report-detail-table th,.report-detail-table td{padding:6px;border:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere;text-align:left}.report-detail-table th{background:var(--card);color:var(--blue)}.report-detail-table thead{display:table-header-group}.report-detail-table tr{break-inside:avoid}.report-detail-table .table-group{background:var(--card);font-weight:800}
  @page{size:A4 landscape;margin:0} @media print{html,body{margin:0;padding:0;background:var(--bg);-webkit-print-color-adjust:exact;print-color-adjust:exact}.print-page-background{display:block;position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}main{position:relative;z-index:1;padding:13mm;max-width:none;box-decoration-break:clone;-webkit-box-decoration-break:clone}header.hero,.metric,.proposal,.amendment{box-shadow:none}a{color:inherit;text-decoration:none}}
  </style></head><body><svg class="print-page-background" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="${options.theme==='dark'?'#070b16':'#f4f8fc'}"/></svg><main><header class="hero"><small>Inteligência de Emendas · ${escapeHtml(input.name)}</small><h1>${escapeHtml(title)}</h1><p>Leitura do orçamento à execução, com rastreabilidade das fontes e da cobertura.</p><div class="meta"><span>${escapeHtml(typeLabel(input.type))}</span><span>Busca: ${escapeHtml(input.query.trim()||'todas')}</span>${(input.filterLabels||[]).map(label=>`<span>${escapeHtml(label)}</span>`).join('')}<span>${rows.length} ${rows.length===1?'emenda':'emendas'} no recorte</span>${positionLabels}<span>${input.partial?'Cobertura parcial':'Cobertura conforme retrato'}${input.stale?' · desatualizado':''}</span></div>${coverageWarnings.map(message=>`<p class="method">${escapeHtml(message)}</p>`).join('')}</header>${indicators}${charts}${cards}${methodology}${limits}<section><div class="section-title"><small>Proveniência</small><h2>Fontes do retrato</h2></div><ul class="sources">${sourceList}</ul></section><footer>Gerado em ${escapeHtml(new Date().toLocaleString('pt-BR'))} · Dados do tenant autorizado · Valores de etapas distintas não são somados.</footer></main></body></html>`;
}
