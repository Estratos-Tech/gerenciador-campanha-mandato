import {publishedOrders,displayDate,sourceName,type Observation} from '../amendment-consultation';
import {isValidElement,type ReactNode} from 'react';
import {formatPublishedDate,type AmendmentStatusPresentation,type prototypeAmendment} from './amendment-prototype-model';
import {reportMoney, reportCnpj} from './amendment-report-projection';
import {maskBeneficiaryCnpj as formatCnpj} from '../beneficiaries';
export type ReportTableView = ReturnType<typeof prototypeAmendment>;
type Entry = ReportTableView["table"][number];
type Proposal = ReportTableView["proposalRegister"][number];
export const amendmentReportHeadings = ["Proposta", "Tipo da proposta", "Proponente/beneficiário", "CNPJ", "Situação", "Valor indicado", "Valor cadastrado", "Empenhado", "Ordem bancária"];
const unknown = <span className="rt-muted" title="Informação indisponível para esta operação">—</span>;
export type ReportTableLine = { proposal?: Proposal; node: ReactNode; groupKey?: string; groupCaption?: ReactNode };

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id) || [];
    group.push(item);
    groups.set(id, group);
  }
  return groups;
}

function partyName(name: string, municipality?: string | null) {
  return municipality && !name.toLocaleLowerCase("pt-BR").includes(municipality.toLocaleLowerCase("pt-BR"))
    ? name + " · " + municipality : name;
}
export type ReportTableRenderers={party:(name:string,municipality:string|null|undefined,document:string|null|undefined,tenantId:string|undefined,year:number)=>ReactNode;document:(document:string,year:number)=>ReactNode;proposal?:(number:string,object:string)=>ReactNode};
const publishedRenderers:ReportTableRenderers={party:(name,municipality)=>partyName(name,municipality),document:document=>formatCnpj(document)};

function Row({cells, kind, tone, proposalType}: {cells: ReactNode[]; kind:string; tone?:string; proposalType?:ReactNode}) {
  const displayedCells = [cells[0], proposalType ?? unknown, ...cells.slice(1)];
  return <tr data-kind={kind} className={tone}>{displayedCells.map((cell,index)=><td key={index}>{cell ?? unknown}</td>)}</tr>;
}

function statusCell(status: AmendmentStatusPresentation) {
  const {primary,owner,timeline,tone}=status;
  if (owner === "Aguardando resposta do proponente" || owner === "Atrasada") {
    return <><strong>⚠ {primary}</strong><div className="rt-owner">{owner}</div>{timeline && <div className="rt-opinion">{timeline}</div>}</>;
  }
  const tag=tone==="ministry" && owner==="Com o ministério" ? "Em análise" : owner;
  return <><span>{primary}</span>{tag && <span className={'rt-tag rt-'+tone}>{tone==="financial" ? "⏳ " : ""}{tag}</span>}
    {timeline && <small>{timeline}</small>}</>;
}
function rowTone(status: AmendmentStatusPresentation) {
  return status.owner==="Aguardando resposta do proponente" ? "rt-complement" : status.owner==="Atrasada" ? "rt-overdue" : undefined;
}
function finance(value: number | undefined | null, positive: string, zero: string, qualifier?:string) {
  if (value == null) return unknown;
  return <span title={qualifier}>{value > 0 ? <><b className="rt-success">{positive}</b><small>{reportMoney(value)}</small></> : <span className="rt-muted">{zero}</span>}</span>;
}

// The published allocation may also appear, split by budget classification, in SIOP.
function indicatedValue(entries: Entry[], preferSiop = false) {
  const value=(e:Entry)=>e.record.beneficiaryAmount ?? (e.record.source==='discricionarias'&&e.record.objectStage==='indication'?e.record.amount:null);
  const candidates=entries.filter(e=>value(e) != null && !e.conflict);
  const published=candidates.filter(e=>e.record.source==="parcerias");
  const siop=candidates.filter(e=>e.record.source==="siop");
  const discretionary=candidates.filter(e=>e.record.source==="discricionarias");
  const basis=preferSiop && siop.length ? siop : siop.length ? siop : discretionary.length ? discretionary : published;
  if (!basis.length) return null;
  const parts=groupBy(basis, e=>JSON.stringify([e.record.transferProgramId,e.record.budgetProgrammingCode,e.record.budgetClassificationCode,e.record.expenseGroup]));
  let cents=0;
  for (const records of parts.values()) {
    const values=new Set(records.map(e=>value(e)!));
    if (values.size!==1) return null;
    cents+=Math.round(value(records[0])!*100);
  }
  return cents/100;
}

function publishedFundCommitment(entries: Entry[]) {
  const programmes=groupBy(entries,e=>e.record.proposalNumber || e.record.id);
  let cents=0;
  for(const records of programmes.values()) {
    const amounts=new Set(records.map(e=>e.record.committed));
    if(amounts.size!==1 || amounts.has(null) || amounts.has(undefined)) return null;
    cents+=Math.round(records[0].record.committed!*100);
  }
  return cents/100;
}

function proposalRow(p: Proposal, indicated: number | null, previousCents: number | null, documents: Entry[],tenantId:string|undefined,year:number,renderers:ReportTableRenderers) {
  const r=p.record, status=p.status;
  const {party:partyLabel,document:documentLink,proposal:proposalLink}=renderers;
  const metadata=[r.ordinanceNumber && "Portaria "+r.ordinanceNumber,
    r.dateKind==="status_transition" && r.date && "situação desde "+formatPublishedDate(r.date)].filter(Boolean);
  const linkedDocument = p.officialUrl && documents.length===1 ? documents[0].record : null;
  if(linkedDocument) metadata.push("Empenho "+linkedDocument.documentCode?.match(/\d{4}NE\d+$/)?.[0]+" · "+formatPublishedDate(linkedDocument.date));
  const proposalStatus = linkedDocument && status.tone === "neutral"
    ? <>{statusCell(status)}<span className="rt-tag rt-financial">⏳ Empenho publicado</span><small>Pagamento da proposta não individualizado nesta fonte</small></>
    : statusCell(status);
  const indicatedCell=indicated == null || previousCents == null ? unknown : previousCents===0 ? reportMoney(indicated) :
    <><span className="rt-step">{reportMoney(indicated)}</span><span className="rt-step">− {reportMoney(previousCents/100)} =</span>{reportMoney((Math.round(indicated*100)-previousCents)/100)}</>;
  return <Row key={p.key} kind="proposal" tone={rowTone(status)} proposalType={r.source === "investsus-fns" ? r.object?.trim() : null} cells={[
    <>{p.officialUrl ? <a href={p.officialUrl} target="_blank" rel="noreferrer">{p.number}</a> : p.number}
      {r.object?.trim() && proposalLink?.(p.number, r.object.trim())}
      {r.source === "discricionarias" && p.instruments.map(i=><small key={i.record.id}>Instrumento {i.record.instrumentId || "sem número publicado"} · {i.status.primary}</small>)}</>,
    <>{partyLabel(p.party.name,r.municipality,p.party.document,tenantId,year)}{metadata.length>0 && <small>{metadata.join(" · ")}</small>}</>,
    p.party.document && documentLink(p.party.document,year),proposalStatus,indicatedCell,p.attributedAmount!=null ? reportMoney(p.attributedAmount) : unknown,
    p.publishedCommitted != null || r.committed != null ? <>{r.publishedCommitmentNumber&&<small>NE {r.publishedCommitmentNumber}</small>}{finance(p.publishedCommitted ?? r.committed,"Empenhado","Não empenhado","Valor publicado na proposta")}</> : linkedDocument ? <b className="rt-success">Empenho publicado</b> : unknown,
    publishedOrders(r).length ? <ul>{publishedOrders(r).map(order=><li key={order.number}><strong>{order.number}</strong><small>{displayDate(order.date)} · {sourceName(order.source)}</small>{order.amount!==null && <small>{reportMoney(order.amount)} · líquido publicado na proposta</small>}</li>)}</ul> : finance(p.publishedPaid ?? r.paid,"Pago na proposta","Não","Pagamento publicado no âmbito da proposta")]} />;
}


export function buildAmendmentReportLines(view:ReportTableView,amendment:string,tenantId?:string,renderers:ReportTableRenderers=publishedRenderers){
 const year=Number(amendment.slice(0,4));
 const {party:partyLabel,document:documentLink}=renderers;
  const content: ReportTableLine[]=[];
  const represented=new Set<string>();
  const indications=view.table.filter(e=>(e.record.objectStage==="indication" || e.record.source==="siop") && e.record.applicationMode!=="90" && (e.record.beneficiaryAmount!=null||e.record.source==='discricionarias'&&e.record.amount!=null) && e.party.document);
  const byDocument=groupBy(indications,e=>e.party.document!);
  const documents=groupBy(view.documents.filter(record=>record.documentCode && /\d{4}NE\d+$/.test(record.documentCode) && record.beneficiaryDocument), record=>record.beneficiaryDocument!);
  const fundsWithPendingProgramming=new Set([...view.fundSections.values()].flatMap(funds=>funds.filter(fund=>fund.entries[0].record.operationKind==="fund_programming").map(fund=>fund.key)));
  const proposals=groupBy(view.proposalRegister,p=>p.party.document || p.key);
  const groups=[...proposals.entries()].sort(([,a],[,b])=>b.length-a.length || (b[0].attributedAmount??0)-(a[0].attributedAmount??0));
  for (const [key,items] of groups) {
    const first=items[0], document=first.party.document;
    if (document) represented.add(document);
    const indicated=document ? indicatedValue(byDocument.get(document)||[]) : null;
    const groupCaption=items.length>1 ? <tr className="rt-group">
      <td><strong>{items.length} propostas</strong></td>
      <td>{unknown}</td>
      <td><strong>{partyLabel(first.party.name,first.record.municipality,document,tenantId,year)}</strong></td>
      <td>{document ? documentLink(document,year) : unknown}</td>
      <td><span className="rt-group-kind">Agrupadas por beneficiário</span></td>
      <td>{indicated!=null ? <span className="rt-indicated">{reportMoney(indicated)}</span> : unknown}</td>
      <td>{unknown}</td>
      <td>{unknown}</td>
      <td>{unknown}</td>
    </tr> : undefined;
    let previousCents:number|null=0;
    for (const p of items) {
      content.push({proposal:p,node:proposalRow(p,p.conflict?null:indicated,previousCents,document ? (documents.get(document)||[]).map(record=>({record} as unknown as Entry)) : [],tenantId,year,renderers),groupKey:key,groupCaption});
      if (p.conflict || (p.current && p.attributedAmount==null)) previousCents=null;
      else if (p.current && previousCents!=null) previousCents+=Math.round((p.attributedAmount??0)*100);
    }
  }
  for (const [category, funds] of view.fundSections) {
    for (const fund of [...funds].sort((a,b)=>(b.total??-1)-(a.total??-1))) {
      const first=fund.entries[0], paid=first.record.operationKind==="fund_transfer";
      if(first.party.document) represented.add(first.party.document);
      const indicated=paid ? indicatedValue(byDocument.get(fund.key)||[],true) : null;
      const commitment=publishedFundCommitment(fund.entries);
      const registered=paid && fund.proposals.length>0 && fund.proposals.every(p=>p.attributedAmount!=null && !p.conflict)
        ? fund.proposals.reduce((cents,p)=>cents+Math.round(p.attributedAmount!*100),0)/100 : null;
      content.push({node:<Row key={category+fund.key} kind={paid?"fund-transfer":"fund-programming"} cells={[
        "—",<>{partyLabel(first.party.name,first.record.municipality,first.party.document,tenantId,year)}<small>{paid?"Repasse fundo a fundo":"Programação FNAS sem OB publicada"}</small></>,first.party.document && documentLink(first.party.document,year),
        paid?"Pago":statusCell(first.status), indicated!=null?<>{reportMoney(indicated)}{fundsWithPendingProgramming.has(fund.key) && <small title="Total indicado ao fundo, inclusive programações sem OB">Inclui sem OB</small>}</>:unknown,
        paid ? registered!=null ? reportMoney(registered):unknown : fund.total!=null ? reportMoney(fund.total):unknown,
        finance(commitment,"Empenhado","Não empenhado","Empenho publicado por programação única; não soma OBs repetidas"),
        paid?<details className="rt-orders"><summary><b className="rt-success">Sim</b><small>{reportMoney(fund.total)}</small></summary>{fund.entries.map(e=><small key={e.record.id}>OB {e.record.instrumentId || 'número não informado'} · {e.record.date || (e.record.paymentPublishedMonth ? `mês publicado: ${e.record.paymentPublishedMonth}` : 'data não informada')} · {reportMoney(e.record.amount)}</small>)}</details>:"OB não publicada nesta exportação"]}/>});
    }
  }
  const plans=view.operationalTables.get("Planos de ação") || [];
  for (const e of plans) {
    if(e.party.document) represented.add(e.party.document);
    content.push({node:<Row key={'plan-'+e.record.id} kind="plan" tone={rowTone(e.status)} cells={[e.record.proposalNumber||"Plano de ação", partyLabel(e.party.name,e.record.municipality,e.party.document,tenantId,year),e.party.document && documentLink(e.party.document,year),statusCell(e.status),
      e.party.document && byDocument.has(e.party.document)?reportMoney(indicatedValue(byDocument.get(e.party.document)!)):unknown,
      e.record.amount!=null?reportMoney(e.record.amendmentAttributedAmount??e.record.amount):unknown,finance(e.record.committed,"Empenhado","Não empenhado"),finance(e.record.paid,"Sim","Não")]}/>});
  }
  const direct=groupBy(view.operationalTables.get("Aplicações diretas")||[],e=>e.record.budgetProgrammingCode||e.record.id);
  for(const [key,entries] of direct) {
    const first=entries[0], r=first.record;
    const docs=view.documents.filter(record=>record.beneficiaryDocument && record.budgetUnit===r.budgetUnit && record.actionCode===r.actionCode);
    const parties=groupBy(docs.filter(record=>record.applicationMode==="90"),record=>record.beneficiaryDocument!);
    const receiver=parties.size===1 && direct.size===1 ? [...parties.values()][0][0]:undefined;
    const allocation=entries.every(e=>e.record.budgetAmount===r.budgetAmount) ? r.budgetAmount : null;
    const paidDocument=receiver && docs.some(record=>record.beneficiaryDocument===receiver.beneficiaryDocument && record.status==="Pagamento" && /\d{4}OB\d+$/.test(record.documentCode || ""));
    content.push({node:<Row key={'direct-'+key} kind="direct" cells={["Aplicação direta",<>{receiver?.beneficiary || r.beneficiary || r.budgetUnitName || "Órgão executor"}<small>{receiver?"Favorecido da execução":"Execução pelo próprio órgão"}</small></>,
      receiver?.beneficiaryDocument && documentLink(receiver.beneficiaryDocument,year),<>{"Aplicação direta"}{paidDocument && <span className="rt-tag rt-financial">Pagamento documentado</span>}</>,unknown,allocation!=null? <>{reportMoney(allocation)}<small>Dotação da classificação</small></>:r.amount!=null?reportMoney(r.amount):unknown,
      receiver && docs.some(record=>record.status==="Empenho")?<b className="rt-success">Empenho publicado</b>:finance(r.committed,"Empenhado","Não empenhado"),
      paidDocument ? <><b className="rt-success">Sim</b><small>Valor da OB indisponível neste registro</small></> : finance(r.paid,"Pago publicado","Não")]}/>});
  }
  // SIOP identifies current budget allocations. Other source-only mentions remain available in the evidence.
  const hasSiop=indications.some(e=>e.record.source==="siop");
  for (const [doc,entries] of byDocument) {
    if (represented.has(doc) || view.proposal.fundTransferOnly || (hasSiop && !entries.some(e=>e.record.source==="siop"||e.record.source==="discricionarias"))) continue;
    const first=entries.find(e=>e.party.namePublished)||entries[0];
    const indication=indicatedValue(entries);
    content.push({node:<Row key={'ind-'+doc} kind="indication" cells={["—",<>{partyLabel(first.party.name,first.record.municipality,doc,tenantId,year)}<small>Beneficiário indicado</small></>,documentLink(doc,year),
      first.record.source==='discricionarias'?"Indicação sem ID de proposta no arquivo oficial":view.proposal.coverageComplete?"Indicado · sem proposta vinculada nas fontes consultadas":"Indicado · proposta não localizada na cobertura disponível",indication!=null?reportMoney(indication):unknown,unknown,unknown,unknown]}/>});
  }
 return content;
}

export type AmendmentReportTableRow={kind:string;group:boolean;cells:string[]};
function cellText(node:ReactNode):string{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(cellText).join('');
 if(!isValidElement(node))return '';
 const element=node as {type:unknown;props:{children?:ReactNode;className?:string}};
 const value=cellText(element.props.children);
 return ['small','div','strong','b','summary'].includes(String(element.type))||element.props.className?.includes('rt-step')||element.props.className?.includes('rt-tag')?'\n'+value+'\n':value;
}
function cellNotes(node:ReactNode):string[]{
 if(Array.isArray(node))return node.flatMap(cellNotes);
 if(!isValidElement(node))return [];
 const props=node.props as {title?:unknown;children?:ReactNode};
 return [...(typeof props.title==='string'&&props.title!=='Informação indisponível para esta operação'?[props.title]:[]),...cellNotes(props.children)];
}
const cleanCell=(node:ReactNode)=>cellText(node).replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim()||'—';
/** A source can reference a proposal outside the register. Only display its own published facts. */
export function proposalReferenceCells(records: Observation[], number: string) {
  if (records.length !== 1) return [number];
  const [record] = records;
  const document = reportCnpj(record.beneficiaryDocument || "");
  const orders = publishedOrders(record).map(order =>
    [order.number, order.date && displayDate(order.date), order.amount != null && reportMoney(order.amount)]
      .filter(Boolean).join(" · "));
  return [number, record.source === "investsus-fns" && record.object, record.beneficiary,
    document && formatCnpj(document), record.status,
    record.beneficiaryAmount != null && reportMoney(record.beneficiaryAmount),
    record.amendmentAttributedAmount != null && reportMoney(record.amendmentAttributedAmount),
    record.proposalPublishedCommitted != null && reportMoney(record.proposalPublishedCommitted),
    [...new Set(orders)].join("\n")];
}

/** Resolve the same published cells as the amendment, never a neighbouring proposal. */
export function linkedProposalCells(view: ReportTableView, amendment: string, source: string, number: string) {
  const matches = buildAmendmentReportLines(view, amendment).filter(({proposal}) => {
    const record = proposal?.record;
    return record?.source === source && (record.proposalNumber || record.proposalId)?.trim() === number;
  });
  if (matches.length !== 1 || !isValidElement(matches[0].node)) return null;
  const {cells, proposalType} = matches[0].node.props as {cells: ReactNode[]; proposalType?: ReactNode};
  return [cells[0], proposalType, ...cells.slice(1)].map(cleanCell);
}

/** The same unpaginated lines used by the site, as printable cells. Never calculates another financial rule. */
export function projectAmendmentReportTable(view:ReportTableView,amendment:string){
 const lines=buildAmendmentReportLines(view,amendment),rows:AmendmentReportTableRow[]=[],notes=new Set<string>();let previousGroup:string|undefined;
 for(const line of lines){
  if(line.groupCaption&&line.groupKey!==previousGroup&&isValidElement(line.groupCaption)){
   const children=(line.groupCaption.props as {children:ReactNode[]}).children;
   rows.push({kind:'group',group:true,cells:children.map(child=>cleanCell(child))});
  }
  if(isValidElement(line.node)){
   const props=line.node.props as {cells:ReactNode[];proposalType?:ReactNode;kind:string};
   const cells=[props.cells[0],props.proposalType??unknown,...props.cells.slice(1)];cells.forEach((cell,index)=>cellNotes(cell).forEach(note=>notes.add(amendmentReportHeadings[index]+': '+note)));
   rows.push({kind:props.kind,group:false,cells:cells.map(cleanCell)});
  }
  previousGroup=line.groupKey;
 }
 return {headings:amendmentReportHeadings,rows,recordCount:lines.length,notes:[...notes]};
}
