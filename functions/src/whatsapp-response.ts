// Responses are assembled by the backend. Business records never go to the LLM.
export function renderConsultationPage(module:string,data:any) {
 const labels:Record<string,string>={id:'ID',description:'Descrição',name:'Nome',title:'Título',supplier:'Fornecedor',category:'Categoria',status:'Situação',totalValue:'Valor',amount:'Valor',amountCents:'Valor',date:'Data',dueDate:'Vencimento',paymentDate:'Data de pagamento',amendment:'Emenda',beneficiary:'Beneficiário',source:'Fonte',year:'Ano',checkedAt:'Consulta',votes:'Votos',percent:'Percentual',turn:'Turno',city:'Cidade',region:'Região',neighborhood:'Bairro',createdAt:'Cadastro',startsAt:'Início',endsAt:'Fim',detail:'Detalhes',payment:'Pagamento registrado',rp:'RP',budgetUnit:'Unidade orçamentária',documentCode:'Documento de empenho/pagamento',budgetAmount:'Dotação',beneficiaryAmount:'Valor indicado ao beneficiário',committed:'Empenhado',paid:'Pago (valor da fonte)',remainsPaid:'Restos a pagar pagos',expectedName:'Nome cadastrado',bankName:'Nome retornado pelo banco',bankState:'Situação no BB',receiptAvailable:'Comprovante salvo',totalCents:'Total do lote',requestNumber:'Lote',address:'Local',place:'Local',office:'Cargo',party:'Partido',phase1Paid:'Etapa 1 paga',phase2Paid:'Etapa 2 paga',partial:'Parcial',notice:'Observação'};
 const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const rows:any[]=Array.isArray(data.records)?data.records:[];
 const flattened=rows.flatMap(r=>Array.isArray(r.records)?r.records.map((x:any)=>({...x,source:r.source,year:r.year,checkedAt:r.checkedAt})):r);
 const names:Record<string,string>={emendas:'emendas',agenda:'agenda',financeiro:'financeiro',pagamentos:'pagamentos de produção',resultados:'seu resultado eleitoral',reembolsos:'notas e reembolsos',propostas:'propostas',comunicacao:'comunicação'};
 const chunks=[`Estas são as informações de ${names[module]||module} que encontrei para o seu acesso:`,data.notice||'',...(data.warnings||[])].filter(Boolean);
 if(Number.isSafeInteger(data.answerCount)){
  const count=`Encontrei ${data.answerCount.toLocaleString('pt-BR')} registro(s) que atendem à consulta.`;
  const body=[count,data.notice,...(data.warnings||[]),data.partial?'A consulta tem cobertura parcial. A quantidade se refere aos registros disponíveis.':''].filter(Boolean).join('\n\n').slice(0,4000);
  return {body,shown:0,nextOffset:data.offset||0};
 }
 let shown=0;
 for(const row of flattened){
  const lines=Object.entries(row).filter(([,v])=>v!==undefined&&v!==null&&v!==''&&!Array.isArray(v)&&typeof v!=='object').map(([k,v])=>{
   const value=k==='votes'&&/^\d+$/.test(String(v))?Number(v).toLocaleString('pt-BR'):typeof v==='boolean'?(v?'Sim':'Não'):typeof v==='number'&&['totalValue','amount','amountCents','totalCents','phase1Value','phase2Value','budgetAmount','beneficiaryAmount','committed','paid','remainsPaid'].includes(k)?money.format(v/(k.endsWith('Cents')?100:1)):String(v);
   return `${labels[k]||k}: ${value.slice(0,300)}`;
  }).join('\n');
  if(chunks.join('\n\n').length+lines.length>3400||shown>=8)break;
  chunks.push(lines);shown++;
 }
 if(!flattened.length)chunks.push('Nenhum registro disponível nesta consulta. Isso não significa valor zero.');
 if(shown<flattened.length||data.partial)chunks.push(`Exibindo ${shown} registros. Há outros registros; consulte o sistema para o detalhamento completo. Não é um total global.`);
 if(data.query){const filters=Object.entries(data.query).filter(([k])=>k!=='module'&&k!=='offset').map(([k,v])=>`${k}: ${v}`).join('; ');if(filters)chunks.push('Filtros aplicados: '+filters);if(shown<flattened.length)chunks.push(`Para continuar, peça ${module} a partir da posição ${(data.offset||0)+shown}, repetindo os filtros.`);}else chunks.push('Consulta sem filtros.');
 return {body:chunks.join('\n\n').slice(0,4000),shown,nextOffset:(data.offset||0)+shown};
}
export function renderConsultation(module:string,data:any):string{return renderConsultationPage(module,data).body;}
export function renderReport(module:string,data:any):string{
 // Only sanitized, tenant-authorized data supplied by assistantData is accepted.
 return ['O Assessor — relatório de consulta',`Módulo: ${module}`,`Gerado em: ${new Date().toISOString()}`,data.notice||'',
  data.partial?'ATENÇÃO: consulta parcial. Não representa totais globais.':'Registros disponíveis nesta consulta; ausência não comprova valor zero.',
  'Filtros: '+JSON.stringify(data.query||{}),...(data.warnings||[]),
  ...data.records.map((r:any,i:number)=>`\nRegistro ${i+1}\n`+JSON.stringify(r,null,2))].join('\n');
}
