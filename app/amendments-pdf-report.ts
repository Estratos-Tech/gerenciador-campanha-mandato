import type {Coverage, Unified} from './amendments-types';
import {summarizeAmendments} from './amendments-snapshot';
import {amendmentExecutionComparison, amendmentProposalSituations, proposalSituationLabels} from './amendments-dashboard-model';
import {prototypeAmendment} from './amendment-prototype-model';
import {amendmentLimits} from './amendments-query-limits';
import {reportMoney, reportSources} from './amendment-report-projection';

export type AmendmentPdfOptions={
  theme:'light'|'dark';
  indicators:boolean;
  charts:boolean;
  amendments:boolean;
  proposals:boolean;
  limits:boolean;
};
export type AmendmentPdfInput={
  name:string;
  year:number;
  years?:readonly number[];
  positions?:readonly {year:number;generatedAt:number|null;collectiveCheckedAt?:string|null}[];
  missingYears?:readonly number[];
  type:string;
  query:string;
  onlyPaid:boolean;
  filterLabels?:readonly string[];
  rows:readonly Unified[];
  sources:readonly Coverage[];
  generatedAt:number|null;
  collectiveCheckedAt?:string|null;
  partial:boolean;
  stale:boolean;
  options:AmendmentPdfOptions;
};

const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const printMoney=(amount:number|null|undefined,coverage?:string)=>coverage==='confirmed'&&amount!==null&&amount!==undefined&&Number.isFinite(amount)?reportMoney(amount):'Indisponível';
const date=(value:number|null)=>value&&Number.isFinite(value)?new Date(value).toLocaleString('pt-BR'):'Não informada';
const typeLabel=(value:string)=>({RP6:'Individuais · RP6',RP7:'Bancada · RP7',RP8:'Comissão · RP8',RP9:'Relator · RP9',RP3:'Programação · RP3',RP5:'Programação · RP5',all:'Todos os tipos'} as Record<string,string>)[value]||value;
const statusTone=(tone:string)=>({critical:'danger',attention:'warning',ministry:'warning',financial:'warning',success:'success'} as Record<string,string>)[tone]||'neutral';
const sourceState:Record<string,string>={ok:'Coleta concluída',partial:'Cobertura parcial',error:'Falha na coleta',unauthorized:'Acesso recusado na tentativa registrada',not_configured:'Não ativado',not_connected:'Não conectado',never_checked:'Ainda não consultado',unavailable:'Indisponível'};

/** A print-ready document built only from the authorized, complete dashboard snapshot. */
export function buildAmendmentsPdfHtml(input:AmendmentPdfInput){
  const {options}=input;
  const rows=[...new Map(input.rows.map(row=>[row.amendment,row])).values()];
  const years=input.years?.length?input.years:[input.year];
  const title=`Relatório de emendas · ${years.join(', ')}`;
  const metrics=summarizeAmendments(rows);
  const metricKeys=['budget','indications','proposals','committed','paid','withoutCommitment'] as const;
  const indicators=options.indicators?`<section><div class="section-title"><small>Panorama do recorte</small><h2>Indicadores</h2></div><div class="metrics">${metricKeys.map(key=>{
    const metric=metrics.find(item=>item.key===key)!;
    return `<article class="metric"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(metric.amount===null?'Indisponível':reportMoney(metric.amount))}</strong><small>${metric.covered}/${metric.total} emendas com valor confirmado</small></article>`;
  }).join('')}</div><p class="method">Cada indicador soma uma etapa ou classificação própria. Dotação, indicação, empenho e pagamento não devem ser somados entre si. Valores indisponíveis não são zero.${rows.some(row=>row.essential.rp!=='RP6')?' Vínculos coletivos não são atribuídos pessoalmente nem somados aos valores individuais.':''}</p></section>`:'';
  const comparison=amendmentExecutionComparison(rows);
  const chartMax=Math.max(1,...comparison.flatMap(row=>[row.budget||0,row.committed||0,row.paid||0]));
  const situations=amendmentProposalSituations(rows,input.sources);
  const charts=options.charts?`<section><div class="section-title"><small>Leitura visual</small><h2>Comparação por emenda</h2></div><div class="chart-legend"><span class="legend-budget">● Dotação</span><span class="legend-committed">● Empenhado</span><span class="legend-paid">● Pago</span></div>${comparison.length?comparison.map(row=>`<div class="chart-row"><b>${escapeHtml(row.amendment)}</b><div>${([['budget','Dotação'],['committed','Empenhado'],['paid','Pago']] as const).map(([key,label])=>`<div class="chart-line"><span>${label}</span><i class="bar ${key}" style="width:${row[key]===null?0:Math.max(0,Math.min(100,row[key]!/chartMax*100))}%"></i><strong>${escapeHtml(row[key]===null?'Indisponível':reportMoney(row[key]))}</strong></div>`).join('')}</div></div>`).join(''):'<p class="empty">Sem emendas neste recorte.</p>'}<p class="method">As barras usam a mesma escala e representam etapas independentes.</p><div class="section-title"><small>Situação operacional</small><h2>Propostas vigentes identificadas</h2></div><div class="situation-list">${Object.entries(situations.counts).filter(([,count])=>count>0).map(([key,count])=>`<div><span>${escapeHtml(proposalSituationLabels[key as keyof typeof proposalSituationLabels])}</span><strong>${count}</strong></div>`).join('')||'<p class="empty">Situações indisponíveis neste retrato.</p>'}</div><p class="method">${situations.covered}/${situations.total} emendas com cobertura completa de propostas.${situations.unrepresented?` ${situations.unrepresented} emendas têm valor de propostas sem situação operacional classificada.`:''}</p></section>`:'';
  const cards=options.amendments?`<section><div class="section-title"><small>Consulta de emendas</small><h2>${rows.length} ${rows.length===1?'emenda':'emendas'} no recorte</h2></div>${rows.length?rows.map(row=>{
    const view=prototypeAmendment(row);
    const collective=row.essential.rp!=='RP6';
    const badges=collective?'':view.warningBadges.map(badge=>`<span class="badge ${statusTone(badge.tone)}">${escapeHtml(badge.label)}</span>`).join('');
    const values=metricKeys.map(key=>{
      const value=row.financial?.metrics[key];
      return `<div><span>${escapeHtml(metrics.find(item=>item.key===key)?.label||key)}</span><strong>${escapeHtml(printMoney(value?.amount,value?.coverage))}</strong></div>`;
    }).join('');
    const proposals=options.proposals?(()=>{
      const all=[...view.proposalRegister,...[...view.fundSections.values()].flatMap(groups=>groups.flatMap(group=>group.proposals))];
      const unique=[...new Map(all.map(item=>[item.key,item])).values()];
      return `<div class="proposal-block"><h4>Propostas e vínculos publicados <small>${unique.length} identificados neste retrato</small></h4>${unique.length?unique.map(item=>`<div class="proposal"><div><b>${escapeHtml(item.number||'Número oficial não publicado')}</b><span class="badge ${statusTone(item.status.tone)}">${escapeHtml(item.status.primary)}</span></div><p>${escapeHtml(item.party.namePublished?item.party.name:'Nome não publicado pela fonte')}${item.party.document?` · ${escapeHtml(item.party.document)}`:''}</p><small>${escapeHtml(reportSources[item.source]||item.source)} · ${escapeHtml(item.status.owner)}${item.object?` · ${escapeHtml(item.object)}`:''}</small><div class="proposal-money"><span>Valor atribuído: ${escapeHtml(printMoney(item.attributedAmount,item.attributedAmount===null?'unavailable':'confirmed'))}</span><span>Empenhado na proposta: ${escapeHtml(printMoney(item.publishedCommitted,item.publishedCommitted===null?'unavailable':'confirmed'))}</span><span>Pago na proposta: ${escapeHtml(printMoney(item.publishedPaid,item.publishedPaid===null?'unavailable':'confirmed'))}</span></div></div>`).join(''):`<p class="empty">${collective?'Vínculo coletivo sem proposta individualizada neste retrato.':'Nenhuma proposta individualizada nos dados deste retrato. A cobertura da fonte deve ser conferida nos limites.'}</p>`}</div>`;
    })():'';
    return `<article class="amendment"><header><div><small>${escapeHtml(view.kicker)} · Exercício ${escapeHtml(row.essential.year)}</small><h3>Emenda ${escapeHtml(row.amendment)}</h3><p>${escapeHtml(view.title)} · ${escapeHtml(view.modality)}</p></div><span class="badge ${!collective&&view.coverage==='Cobertura confirmada'?'success':'warning'}">${escapeHtml(collective?'Vínculo institucional':view.coverage)}</span></header><div class="badges">${badges}</div><div class="amendment-metrics">${values}</div><p class="summary">${escapeHtml(view.summary)}</p>${proposals}</article>`;
  }).join(''):'<p class="empty">Nenhuma emenda corresponde aos filtros selecionados.</p>'}</section>`:'';
  const reportLimits=rows.flatMap(row=>{
    if(row.essential.rp!=='RP6')return [{amendment:row.amendment,message:'Vínculo coletivo sem atribuição pessoal de orçamento ou execução financeira ao parlamentar nesta consulta.'}];
    const financial=row.financial?{...row.financial,sourceCoverage:row.financial.sourceCoverage?.length?row.financial.sourceCoverage:input.sources.filter(source=>source.year===undefined||source.year===row.essential.year)}:undefined;
    return amendmentLimits({...row,financial}).map(message=>({amendment:row.amendment,message}));
  });
  const limits=options.limits?`<section><div class="section-title"><small>Cobertura e interpretação</small><h2>Limites da consulta</h2></div><ul class="limits">${input.missingYears?.length?`<li><b>Exercícios sem retrato:</b> ${escapeHtml(input.missingYears.join(', '))}. Esses anos não entram nos totais; ausência não equivale a zero.</li>`:''}${input.partial?'<li><b>Retrato parcial.</b> Algumas fontes ou campos não têm cobertura completa.</li>':''}${input.stale?'<li><b>Retrato desatualizado.</b> A última posição disponível foi preservada.</li>':''}${reportLimits.map(item=>`<li><b>Emenda ${escapeHtml(item.amendment)}.</b> ${escapeHtml(item.message)}</li>`).join('')||(!input.partial&&!input.stale?'<li>Nenhum limite adicional foi informado pelas fontes neste retrato.</li>':'')}</ul></section>`:'';
  const sourceList=input.sources.map(source=>`<li><strong>${source.year?`Exercício ${source.year} · `:''}${escapeHtml(reportSources[source.source]||source.source)}</strong><span>${escapeHtml(sourceState[source.status]||source.status)} · ${escapeHtml(source.message||'Sem mensagem de cobertura')} · consulta ${escapeHtml(source.checkedAt||'não informada')}${source.sourcePublishedAt?` · posição publicada ${escapeHtml(source.sourcePublishedAt)}`:''}</span></li>`).join('')||'<li>Fontes não informadas neste retrato.</li>';
  const positions=input.positions?.length?input.positions:[{year:input.year,generatedAt:input.generatedAt,collectiveCheckedAt:input.collectiveCheckedAt}];
  const positionLabels=positions.map(item=>`<span>Exercício ${item.year} · coleta RP6: ${escapeHtml(date(item.generatedAt))}${input.type!=='RP6'?` · consulta coletiva: ${escapeHtml(item.collectiveCheckedAt||'Não informada')}`:''}</span>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
  @font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-2.ttf') format('truetype');font-weight:400;font-display:swap}@font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-3.ttf') format('truetype');font-weight:500;font-display:swap}@font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-4.ttf') format('truetype');font-weight:600;font-display:swap}@font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-5.ttf') format('truetype');font-weight:700;font-display:swap}@font-face{font-family:Manrope;src:url('/fonts/mandato/mandato-6.ttf') format('truetype');font-weight:800;font-display:swap}
  :root{color-scheme:${options.theme};--bg:${options.theme==='dark'?'#293d4f':'#f4f8fc'};--card:${options.theme==='dark'?'#3b5062':'#fff'};--text:${options.theme==='dark'?'#f3f6ff':'#172b42'};--muted:${options.theme==='dark'?'#d5e4ef':'#415971'};--line:${options.theme==='dark'?'#253451':'#ccd8e3'};--blue:${options.theme==='dark'?'#74edff':'#0757af'};--violet:${options.theme==='dark'?'#d9cbff':'#663da5'};--green:${options.theme==='dark'?'#b1ffde':'#075f44'};--orange:${options.theme==='dark'?'#ffe395':'#765400'};--red:${options.theme==='dark'?'#ffdde3':'#a82d46'}}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:12px/1.5 Manrope,Arial,sans-serif}main{max-width:1100px;margin:auto;padding:34px 38px}header.hero{padding:28px 30px;border:1px solid var(--line);border-radius:18px;background:var(--card)}header.hero small,.section-title small{color:var(--blue);font-weight:800;letter-spacing:.12em;text-transform:uppercase}h1{font-size:29px;margin:7px 0}h2{font-size:19px;margin:4px 0 12px}h3{font-size:17px;margin:3px 0}h4{font-size:13px;margin:0 0 10px}p{margin:4px 0}.meta{display:flex;gap:9px;flex-wrap:wrap;margin-top:14px}.meta span,.badge{border-radius:999px;padding:4px 9px;background:color-mix(in srgb,var(--blue) 13%,transparent);color:var(--blue);font-size:10px;font-weight:800}.badge.warning{background:color-mix(in srgb,var(--orange) 16%,transparent);color:var(--orange)}.badge.danger{background:color-mix(in srgb,var(--red) 14%,transparent);color:var(--red)}.badge.success{background:color-mix(in srgb,var(--green) 15%,transparent);color:var(--green)}.badge.neutral{background:transparent;color:var(--muted)}section{margin-top:25px}.section-title{margin-bottom:12px;break-inside:avoid-page;break-after:avoid-page}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.metric,.amendment,.proposal{border:1px solid var(--line);border-left:4px solid #327eb8;border-radius:12px;background:var(--card)}.metric{display:grid;gap:5px;padding:13px}.metric span,.amendment-metrics span{color:var(--muted);font-size:10px}.metric strong{font-size:16px;white-space:nowrap}.metric small,.method,.proposal small{color:var(--muted);font-size:10px}.method{margin-top:9px}.amendment{padding:17px 19px;margin:12px 0;break-inside:avoid-page}.amendment>header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.amendment>header>.badge{flex:0 0 auto}.amendment header small{color:var(--blue);font-weight:800}.amendment header p{color:var(--muted)}.badges{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.amendment-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;border-top:1px solid var(--line);padding-top:9px}.amendment-metrics>div{display:grid}.amendment-metrics strong{font-size:11px;white-space:nowrap}.summary{margin-top:10px;font-weight:700}.proposal-block{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.proposal-block h4 small{font-weight:400;color:var(--muted)}.proposal{padding:9px 11px;margin:7px 0;break-inside:avoid-page}.proposal>div:first-child{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.proposal p{font-weight:700}.proposal-money{display:flex;gap:14px;flex-wrap:wrap;color:var(--muted);font-size:10px}.chart-legend{display:flex;gap:15px;color:var(--muted);font-weight:800}.chart-legend .legend-budget{color:var(--blue)}.chart-legend .legend-committed{color:var(--violet)}.chart-legend .legend-paid{color:var(--green)}.chart-row{display:grid;grid-template-columns:115px 1fr;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);break-inside:avoid-page}.chart-row>b{font-size:10px}.chart-line{display:flex;gap:7px;align-items:center;min-height:17px}.chart-line span{width:70px;color:var(--muted);font-size:9px}.chart-line strong{margin-left:auto;min-width:98px;text-align:right;font-size:9px}.bar{display:inline-block;height:5px;min-width:0;border-radius:5px;background:var(--blue)}.bar.committed{background:var(--violet)}.bar.paid{background:var(--green)}.situation-list{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}.situation-list div{display:flex;justify-content:space-between;border:1px solid var(--line);border-radius:9px;padding:7px 10px}.limits{padding-left:20px}.limits li{margin:7px 0;break-inside:avoid-page}.sources{padding:0;list-style:none}.sources li{display:flex;gap:10px;border-bottom:1px solid var(--line);padding:7px 0}.sources strong{min-width:155px}.sources span{color:var(--muted)}.empty{color:var(--muted)}footer{margin-top:24px;padding-top:10px;border-top:1px solid var(--line);color:var(--muted);font-size:10px}
  @page{size:A4;margin:13mm} @media print{body{background:var(--bg);-webkit-print-color-adjust:exact;print-color-adjust:exact}main{padding:0;max-width:none}header.hero,.metric,.proposal,.amendment{box-shadow:none}header.hero{break-inside:avoid-page}h1,h2,h3,h4{break-after:avoid-page}.chart-row{display:block;break-inside:avoid-page}.chart-row>b{display:block;margin-bottom:4px}.metric strong,.amendment-metrics strong{white-space:normal;overflow-wrap:anywhere}a{color:inherit;text-decoration:none}}
  </style></head><body><main><header class="hero"><small>Inteligência de Emendas · ${escapeHtml(input.name)}</small><h1>${escapeHtml(title)}</h1><p>Leitura do orçamento à execução, com rastreabilidade das fontes e da cobertura.</p><div class="meta"><span>${escapeHtml(typeLabel(input.type))}</span><span>Busca: ${escapeHtml(input.query.trim()||'todas')}</span><span>${input.onlyPaid?'Com valor pago confirmado':'Todos os pagamentos'}</span>${(input.filterLabels||[]).map(label=>`<span>${escapeHtml(label)}</span>`).join('')}<span>${rows.length} ${rows.length===1?'emenda':'emendas'} no recorte</span>${positionLabels}<span>${input.partial?'Cobertura parcial':'Cobertura conforme retrato'}${input.stale?' · desatualizado':''}</span></div></header>${indicators}${charts}${cards}${limits}<section><div class="section-title"><small>Proveniência</small><h2>Fontes do retrato</h2></div><ul class="sources">${sourceList}</ul></section><footer>Gerado em ${escapeHtml(new Date().toLocaleString('pt-BR'))} · Dados do tenant autorizado · Valores de etapas distintas não são somados.</footer></main></body></html>`;
}

export function openAmendmentsPdfPrint(html:string){
  const popup=window.open('','_blank');
  if(!popup)throw new Error('O navegador bloqueou a janela do relatório. Permita janelas deste site e tente novamente.');
  popup.document.open();popup.document.write(html);popup.document.close();
  void popup.document.fonts.ready.then(()=>popup.print());
}
