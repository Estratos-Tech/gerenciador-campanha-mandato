export type Conference = {
 requestNumber:number;generatedAtIso:string;total:number;counts:{exact:number;similar:number;attention:number};limitation:string;
 rows:{order:number;sourceRow:number|null;expectedName:string;bankName:string;expectedCpf:string;bankCpf:string;amountCents:number;bankAmountCents:number|null;bankState:string;paymentId:string;category:'exact'|'similar'|'attention';reason:string}[];
};
export async function downloadConference(report:Conference) {
 const {Workbook}=await import('exceljs');
 const workbook=new Workbook();
 for (const [category,title] of [['exact','Correspondência exata'],['similar','Nomes semelhantes'],['attention','Atenção']] as const) {
  const sheet=workbook.addWorksheet(title,{views:[{state:'frozen',ySplit:5}]});
  sheet.addRow([`Conferência BB • Lote ${report.requestNumber}`]);
  sheet.addRow([`Salva em ${new Date(report.generatedAtIso).toLocaleString('pt-BR')} • ${report.total} pagamentos • ${report.counts.exact} exatos / ${report.counts.similar} semelhantes / ${report.counts.attention} atenção`]);
  sheet.addRow([report.limitation]);sheet.addRow([]);
  sheet.addRow(['Ordem','Linha original','Nome da despesa','Nome BB','CPF/CNPJ da despesa','CPF/CNPJ BB','Valor da despesa','Valor BB','Situação BB','ID pagamento','Observação']);
  report.rows.filter(r=>r.category===category).forEach(r=>sheet.addRow([r.order,r.sourceRow,r.expectedName,r.bankName,r.expectedCpf,r.bankCpf,r.amountCents/100,r.bankAmountCents===null?null:r.bankAmountCents/100,r.bankState,r.paymentId,r.reason]));
  [8,12,38,38,22,22,20,20,18,24,65].forEach((width,i)=>sheet.getColumn(i+1).width=width);
  for (let i=1;i<=3;i++) {sheet.mergeCells(i,1,i,11);sheet.getRow(i).height=i===1?30:38;sheet.getRow(i).alignment={wrapText:true,vertical:'middle'};}
  sheet.getRow(1).font={bold:true,size:18};
  sheet.getRow(5).font={bold:true,color:{argb:'FFFFFFFF'}};
  sheet.getRow(5).fill={type:'pattern',pattern:'solid',fgColor:{argb:category==='attention'?'FF991B1B':category==='similar'?'FF92400E':'FF166534'}};
  sheet.getRow(5).height=30;
  for(let i=6;i<=sheet.rowCount;i++){sheet.getRow(i).height=48;sheet.getRow(i).alignment={wrapText:true,vertical:'middle'};for(const col of [5,6,10])sheet.getCell(i,col).numFmt='@';for(const col of [7,8])sheet.getCell(i,col).numFmt='"R$" #,##0.00';}
  sheet.autoFilter={from:{row:5,column:1},to:{row:Math.max(5,sheet.rowCount),column:11}};
 }
 const buffer=await workbook.xlsx.writeBuffer();
 const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 const a=document.createElement('a');a.href=url;a.download=`Conferencia-BB-${report.requestNumber}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
