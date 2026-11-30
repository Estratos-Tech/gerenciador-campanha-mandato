import {PDFDocument,rgb,type PDFFont,type PDFPage} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {prepareAmendmentsReport,type AmendmentPdfInput} from './amendments-pdf-report';
import {proposalSituationLabels} from './amendments-dashboard-model';
import {reportMoney,reportSources} from './amendment-report-projection';

export type ReportFonts={regular:Uint8Array;bold:Uint8Array};
const color=(hex:string)=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
const statusLabels:Record<string,string>={confirmed:'Confirmado',partial:'Parcial',conflict:'Em conferência',unavailable:'Indisponível'};
/** Actual PDF objects, including every page's fill. No HTML printer, network, or financial recalculation. */
export async function generateAmendmentsPdf(input:AmendmentPdfInput,fonts:ReportFonts):Promise<Uint8Array>{
 const model=prepareAmendmentsReport(input),pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 const regular=await pdf.embedFont(fonts.regular,{subset:true}),bold=await pdf.embedFont(fonts.bold,{subset:true});
 const chars=new Set(regular.getCharacterSet());
 const text=(value:unknown)=>Array.from(String(value??'').replace(/\r\n?/g,'\n').replace(/\t/g,' ').replace(/→/g,' > ').replace(/−/g,'-').replace(/⏳/g,'').replace(/[✓✔✅]/g,'Confirmado').replace(/[⚠❗]/g,'Atenção').replace(/[\uFE0E\uFE0F]/g,'')).filter(char=>char==='\n'||char.codePointAt(0)!>=32).map(char=>char==='\n'||chars.has(char.codePointAt(0)!)?char:'?').join('');
 const dark=input.options.theme==='dark',palette={bg:color(dark?'#070b16':'#f4f8fc'),card:color(dark?'#0a1d31':'#ffffff'),text:color(dark?'#f3f6ff':'#172b42'),muted:color(dark?'#aebbd3':'#51657a'),line:color(dark?'#253451':'#ccd8e3'),blue:color(dark?'#a6c5ff':'#327eb8'),green:color(dark?'#3ccf8e':'#087855'),purple:color(dark?'#c4b5fd':'#7551a8')};
 const width=841.89,height=595.28,margin=36,contentWidth=width-margin*2,bottom=48;let page:PDFPage,y=0,continuation='';
 pdf.setTitle(text(model.title));pdf.setAuthor('Mandato Prime');pdf.setSubject('Relatório do recorte autorizado de emendas');pdf.setCreator('Mandato Prime');
 const newPage=()=>{page=pdf.addPage([width,height]);page.drawRectangle({x:0,y:0,width,height,color:palette.bg});page.drawLine({start:{x:margin,y:height-25},end:{x:width-margin,y:height-25},thickness:.6,color:palette.line});page.drawText('MANDATO PRIME · EMENDAS',{x:margin,y:height-19,size:7,font:bold,color:palette.muted});y=height-45;if(continuation){page.drawText(text(continuation+' · continuação'),{x:margin,y,size:8,font:bold,color:palette.blue});y-=17;}};
 const ensure=(needed:number)=>{if(!page||y-needed<bottom)newPage();};
 const wrap=(value:unknown,size:number,font:PDFFont=regular,maxWidth=contentWidth)=>{
  const lines:string[]=[];
  for(const paragraph of text(value).split('\n')){let line='';for(const word of paragraph.split(/\s+/).filter(Boolean)){if(font.widthOfTextAtSize(word,size)>maxWidth){if(line){lines.push(line);line='';}let fragment='';for(const char of word){if(fragment&&font.widthOfTextAtSize(fragment+char,size)>maxWidth){lines.push(fragment);fragment='';}fragment+=char;}line=fragment;}else if(line&&font.widthOfTextAtSize(line+' '+word,size)>maxWidth){lines.push(line);line=word;}else line=line?line+' '+word:word;}lines.push(line);}
  return lines;
 };
 const paragraph=(value:unknown,size=9,ink=palette.muted,font:PDFFont=regular,indent=0)=>{const lines=wrap(value,size,font,contentWidth-indent);if(lines.length<=3)ensure(lines.length*size*1.55+5);for(const line of lines){ensure(size*1.55);page.drawText(line,{x:margin+indent,y:y-size,size,font,color:ink});y-=size*1.55;}y-=5;};
 const heading=(value:string,size=15)=>{ensure(50);y-=9;paragraph(value,size,palette.blue,bold);};
 const money=(value:number|null|undefined)=>reportMoney(value??null);
 const stamp=(value:number|null|undefined)=>value?new Date(value).toLocaleString('pt-BR'):'Não informada';
 const metricGrid=(metrics:readonly {key:string;label:string;amount:number|null;coverage?:string;note?:string}[])=>{const cols=3,gap=8,boxWidth=(contentWidth-gap*(cols-1))/cols,boxHeight=64;const rows=Math.ceil(metrics.length/cols);ensure(rows*(boxHeight+gap));metrics.forEach((metric,index)=>{const x=margin+(index%cols)*(boxWidth+gap),top=y-Math.floor(index/cols)*(boxHeight+gap);page.drawRectangle({x,y:top-boxHeight,width:boxWidth,height:boxHeight,color:palette.card,borderColor:metric.key==='withoutCommitment'?palette.blue:palette.line,borderWidth:.7});const label=text(metric.label);page.drawText(label,{x:x+9,y:top-15,size:8,font:regular,color:palette.muted});const value=text(money(metric.coverage==='conflict'?null:metric.amount)),size=Math.min(13,(boxWidth-18)/Math.max(1,bold.widthOfTextAtSize(value,1)));page.drawText(value,{x:x+9,y:top-35,size,font:bold,color:palette.text});page.drawText(text(metric.note||statusLabels[metric.coverage||'']||''),{x:x+9,y:top-50,size:7,font:regular,color:palette.muted});});y-=rows*(boxHeight+gap)+4;};
 newPage();heading(model.title,21);paragraph(input.name,11,palette.text,bold);paragraph(`${model.rows.length} emendas · Exercícios ${model.years.join(', ')} · ${input.type}`);paragraph(`Território: ${model.territoryLabel} · Busca: ${input.query.trim()||'todas'}`);for(const label of input.filterLabels||[])paragraph(label,8);for(const position of input.positions?.length?input.positions:[{year:input.year,generatedAt:input.generatedAt}])paragraph(`Exercício ${position.year} · posição do retrato: ${stamp(position.generatedAt)}`,8);for(const warning of model.coverageWarnings)paragraph(warning,8);if(input.partial||input.stale)paragraph(`${input.partial?'Cobertura parcial. ':''}${input.stale?'Última posição disponível preservada.':''}`,8);
 if(input.options.indicators){heading('Indicadores das emendas completas');const keys=['budget','indications','proposals','committed','paid','withoutCommitment'];metricGrid(keys.map(key=>{const metric=model.metrics.find(item=>item.key===key)!;return {key,label:metric.label,amount:metric.amount,note:`${metric.covered}/${metric.total} valores confirmados`};}));}
 if(input.options.charts){ heading('Propostas vigentes identificadas',13);for(const [key,count] of Object.entries(model.situations.counts))if(count)paragraph(`${proposalSituationLabels[key as keyof typeof proposalSituationLabels]}: ${count}`,9,palette.text);paragraph(model.proposalMethod,8);}
 const detailTable=(table:typeof model.amendments[number]['detailTable'])=>{
  if(!table.rows.length){paragraph('Destinações e operações não individualizadas neste retrato. Ausência não confirma inexistência de propostas.');return;}
  const widths=[.09,.08,.17,.12,.13,.1,.1,.1,.11].map(part=>part*contentWidth),size=7.3,lineHeight=10,padding=5;
  const headerLines=table.headings.map((label,index)=>wrap(label,7.1,bold,widths[index]-padding*2)),headerHeight=Math.max(...headerLines.map(lines=>lines.length))*10+padding*2;
  const drawHeader=()=>{let x=margin;for(let col=0;col<widths.length;col++){page.drawRectangle({x,y:y-headerHeight,width:widths[col],height:headerHeight,color:palette.card,borderColor:palette.line,borderWidth:.5});for(let line=0;line<headerLines[col].length;line++)page.drawText(headerLines[col][line],{x:x+padding,y:y-padding-7.1-line*10,size:7.1,font:bold,color:palette.blue});x+=widths[col];}y-=headerHeight;};
  ensure(headerHeight+35);drawHeader();
  for(const row of table.rows){
   const font=row.group?bold:regular,cells=row.cells.map((cell,index)=>wrap(cell,size,font,widths[index]-padding*2)),count=Math.max(...cells.map(lines=>lines.length));let offset=0;
   while(offset<count){
    if(y-bottom<padding*2+lineHeight){newPage();drawHeader();}
    const capacity=Math.max(1,Math.floor((y-bottom-padding*2)/lineHeight)),take=Math.min(count-offset,capacity),rowHeight=take*lineHeight+padding*2;let x=margin;
    for(let col=0;col<widths.length;col++){
     page.drawRectangle({x,y:y-rowHeight,width:widths[col],height:rowHeight,color:row.group?palette.card:palette.bg,borderColor:palette.line,borderWidth:.4});
     const lines=cells[col].slice(offset,offset+take);
     if(offset>0&&col===0&&!lines.length&&row.cells[0]!=='—')lines.push(...wrap(row.cells[0]+' (continuação)',size,font,widths[col]-padding*2).slice(0,take));
     lines.forEach((line,index)=>page.drawText(line,{x:x+padding,y:y-padding-size-index*lineHeight,size,font,color:row.group?palette.blue:palette.text}));x+=widths[col];
    }
    y-=rowHeight;offset+=take;
    if(offset<count){newPage();drawHeader();}
   }
  }
  y-=8;for(const note of table.notes)paragraph(note,7);y-=4;
 };
 if(input.options.amendments){const first=model.amendments[0];ensure(first?270+wrap(first.view.title+' · '+first.view.modality,10).length*15:50);heading('Resumo e valores das emendas completas');if(!model.amendments.length)paragraph(input.partial?'Nenhuma emenda identificada nos retratos disponíveis para este recorte. Lacunas não confirmam ausência.':'Nenhuma emenda corresponde aos filtros selecionados.');for(const {row,view,detailTable:table} of model.amendments){const titleLines=wrap(view.title+' · '+view.modality,10);ensure(210+titleLines.length*15);continuation='Emenda '+row.amendment;paragraph(`${view.kicker} · Exercício ${row.essential.year}`,8);paragraph('Emenda '+row.amendment,15,palette.blue,bold);paragraph(view.title+' · '+view.modality,10,palette.text);metricGrid(view.metrics);paragraph('Resumo',10,palette.blue,bold);paragraph(view.summary,9.5,palette.text);if(input.options.proposals){ensure(85);heading('Detalhamento da emenda',12);const evidence=input.tableSources?.find(item=>item.amendment===row.amendment);if(evidence){paragraph('Inclui registros do detalhamento já aberto na interface.',8);for(const source of evidence.sources)paragraph(`${reportSources[source.source]||source.source} · posição registrada ${source.sourcePublishedAt||source.checkedAt||'não informada'}`,7);}detailTable(table);}y-=14;continuation='';}}
 heading('Como interpretar o relatório');paragraph('Os indicadores e mini dashboards são totais da emenda completa, não parcelas exclusivas do território selecionado. Dotação, proposta, empenho e pagamento representam etapas distintas e não devem ser somados.');if(model.territorial){paragraph('Resumos e tabelas mostram os vínculos territorialmente atribuíveis ao recorte; os totais financeiros originais foram preservados.');for(const item of model.amendments)if(item.excludedTerritorialRecords)paragraph(`Emenda ${item.row.amendment}: ${item.excludedTerritorialRecords} registros de outros destinos ou sem atribuição territorial segura ficaram fora desta visão.`,8);}
 if(input.options.limits){heading('Limites da consulta');if(input.missingYears?.length)paragraph('Anos / exercícios com lacunas: '+input.missingYears.join(', ')+'. Retratos disponíveis continuam incluídos; fontes ou tipos ausentes não equivalem a zero.');if(input.partial)paragraph('Retrato parcial: algumas fontes ou campos não têm cobertura completa.');if(input.stale)paragraph('Retrato desatualizado: última posição disponível preservada.');for(const item of model.reportLimits)paragraph(`Emenda ${item.amendment}: ${item.message}`,8);if(!model.reportLimits.length&&!input.partial&&!input.stale)paragraph('Nenhum limite adicional informado no retrato.');}
 heading('Fontes do retrato');if(!input.sources.length)paragraph('Fontes não informadas neste retrato.');for(const source of input.sources){paragraph(`${source.year?'Exercício '+source.year+' · ':''}${reportSources[source.source]||source.source}`,10,palette.text,bold);paragraph(`${source.status} · ${source.message||'Sem mensagem de cobertura'} · consulta ${source.checkedAt||'não informada'}${source.sourcePublishedAt?' · posição publicada '+source.sourcePublishedAt:''}`,8);}
 const pages=pdf.getPages();pages.forEach((sheet,index)=>{sheet.drawLine({start:{x:margin,y:32},end:{x:width-margin,y:32},thickness:.5,color:palette.line});const label=`Relatório de emendas · ${index+1}/${pages.length}`;sheet.drawText(label,{x:margin,y:20,size:7,font:regular,color:palette.muted});});
 return pdf.save();
}

/** Fetches only fonts already shipped with this application. PDF content stays in the browser. */
export async function downloadAmendmentsPdf(input:AmendmentPdfInput,options:{signal?:AbortSignal;canDownload?:()=>boolean}={}){
 const assertActive=()=>{if(options.signal?.aborted||options.canDownload?.()===false)throw new DOMException('Download cancelado','AbortError');};assertActive();
 const responses=await Promise.all(['/fonts/mandato/mandato-2.ttf','/fonts/mandato/mandato-6.ttf'].map(url=>fetch(url,{signal:options.signal})));
 if(responses.some(response=>!response.ok))throw new Error('Não foi possível carregar a fonte do relatório. Tente novamente.');
 const [regular,bold]=await Promise.all(responses.map(async response=>new Uint8Array(await response.arrayBuffer())));
 const bytes=await generateAmendmentsPdf(input,{regular,bold});assertActive();const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));
 try{const link=document.createElement('a');link.href=url;link.download=`emendas-${input.years?.join('-')||input.year}-${input.options.theme}.pdf`;document.body.appendChild(link);link.click();link.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
