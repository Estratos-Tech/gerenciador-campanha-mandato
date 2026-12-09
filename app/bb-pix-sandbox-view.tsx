'use client';

import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  ArrowUpRight,
  CheckCircle2,
  FileText,
  FlaskConical,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { CampaignExpense } from '@/lib/campaign-types';
import { downloadConference, type Conference } from '@/lib/bb-conference-export';
import { db, functions } from '@/lib/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

function LazyDetails({summary,children,className,initialOpen=false}: {summary:React.ReactNode;children:()=>React.ReactNode;className?:string;initialOpen?:boolean}) {
  const [open,setOpen]=useState(initialOpen);
  return <details className={className} open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="mandate-payment-report-summary cursor-pointer text-sm font-semibold">{summary}</summary>
    {open ? children() : null}
  </details>;
}

async function downloadOutcome(report:OutcomeReport) {
  const ExcelJS=await import('exceljs');
  const book=new ExcelJS.Workbook(); const sheet=book.addWorksheet('Erros e cancelamentos');
  sheet.addRow([`Relatório ${report.final?'final':'parcial'} — lote ${report.requestNumber}`]);
  sheet.addRow([`Atualizado: ${report.generatedAtIso} | Total: ${report.total} | Pagos: ${report.paid} | Pendentes: ${report.pending}`]);
  sheet.addRow(['Nome','CPF/CNPJ','Valor (R$)','Situação BB','Motivo / códigos BB','Identificador BB']);
  report.rows.forEach(r=>sheet.addRow([r.name,r.cpf,r.amountCents/100,r.bankState,r.reason,r.paymentId]));
  sheet.columns.forEach((c,i)=>{c.width=[42,20,16,24,65,24][i];}); sheet.getColumn(2).numFmt='@';sheet.getColumn(6).numFmt='@';sheet.getColumn(3).numFmt='#,##0.00';
  sheet.getRow(3).font={bold:true};sheet.views=[{state:'frozen',ySplit:3}];
  const buffer=await book.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=`Erros-BB-${report.requestNumber}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
type OutcomeReport = {requestNumber:number;generatedAtIso:string;final:boolean;total:number;pending:number;paid:number;rows:{paymentId:string;name:string;cpf:string;amountCents:number;bankState:string;reason:string}[]};
type Payment = { keyType: string; key: string; amountCents: number };
type BankPayment = {
  identificadorPagamento?: string;
  valor?: number;
  indicadorMovimentoAceito?: string;
  erros?: number[];
  cpf?: string | number;
  cnpj?: string;
  email?: string;
  identificacaoAleatoria?: string;
  dddTelefone?: string | number;
  telefone?: string | number;
};
type Payable = {
  id: string;
  description: string;
  supplier: string;
  category: string;
  dueDate: string;
  amountCents: number;
  key?: string;
  keyType?: string;
};
type Batch = {
  paymentCount?: number;
  summaryOnly?: boolean;
  allPaid?: boolean;
  outcomeSummary?: {final:boolean;pending:number;occurrences:number};
  conferenceSummary?: {generatedAtIso:string;counts:Conference['counts'];total:number};
  expenseSources?: Payable[];
  id: string;
  requestNumber: number;
  status: string;
  date: string;
  totalCents: number;
  payments: Payment[];
  bankState?: string;
  bankStateLabel?: string;
  paymentStatuses?: Record<string, string>;
  lastError?: string;
  createdAtIso?: string;
  bankResponse?: { listaTransferencias?: BankPayment[] };
};
type Status = {
  environment: 'sandbox' | 'production';
  configured: boolean;
  missing: string[];
};
type Result = {
  outcomeReport?: OutcomeReport;
  conference?: Conference;
  expenses?: Payable[];
  batch?: Batch;
  batches?: Batch[];
  message?: string;
  response?: Record<string, unknown>;
  alreadySubmitted?: boolean;
  receiptAvailable?: boolean;
};
const keyOptions = [
  ['account', 'bb-4267-1704959-8', 'Conta fictícia BB · agência 4267 · conta 1704959-8'],
  ['email', 'hmtestes2@bb.com.br', 'E-mail fictício 1'],
  ['email', 'testqrcode01@bb.com.br', 'E-mail fictício 2'],
  ['cpfCnpj', '92037500000116', 'CNPJ fictício'],
  ['cpfCnpj', '28779295827', 'CPF fictício'],
  ['phone', '11985732102', 'Telefone fictício'],
  [
    'random',
    '9e881f18-cc66-4fc7-8f2c-a795dbb2bfc1',
    'Chave aleatória fictícia 1',
  ],
  [
    'random',
    'd14d32de-b3b9-4c31-9f89-8df2cec92c50',
    'Chave aleatória fictícia 2',
  ],
];
const labels: Record<string, string> = {
  draft: 'Pronto para revisar',
  sending: 'Enviando: consulte o resultado',
  submitted: 'Enviado ao BB',
  rejected: 'Recusado pelo BB',
  submission_unknown: 'Envio sem confirmação: consultar BB',
  releasing: 'Liberando: consulte o resultado',
  released: 'Liberação solicitada',
  release_unknown: 'Liberação sem confirmação: consultar BB',
};
const configLabels: Record<string, string> = {
  clientId: 'Client ID',
  clientSecret: 'Client Secret',
  pfxBase64: 'Certificado A1',
  passphrase: 'Senha do certificado',
  appKey: 'App Key',
};
const money = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
function messageOf(error: unknown) {
  return error instanceof Error
    ? error.message.replace(/^FirebaseError:\s*/, '')
    : 'Não foi possível concluir a operação.';
}

function bankDetail(action: string, response: Record<string, unknown>) {
  if (action === 'receipt') {
    const lines =
      response['Lista Linhas Comprovante'] || response.listaLinhasComprovante;
    return Array.isArray(lines) &&
      lines.every((line) => typeof line === 'string')
      ? lines.join('\n')
      : 'O BB não retornou as linhas do comprovante. Consulte a situação do lançamento e tente novamente após o processamento.';
  }
  const text = (value: unknown) =>
    typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : 'Não informado';
  const value =
    typeof response.valorPagamento === 'number'
      ? money(Math.round(response.valorPagamento * 100))
      : 'Não informado';
  return `Situação na consulta individual: ${text(response.estadoPagamento)}${response.estadoPagamentoNoLote ? `\nSituação na consulta do lote: ${text(response.estadoPagamentoNoLote)}` : ''}\nValor: ${value}\nLançamento BB: ${text(response.id)}\nAutenticação: ${text(response.autenticacaoPagamento) || 'Não disponibilizada'}${response.motivosPagamento ? `\nMotivo retornado pelo BB: ${text(response.motivosPagamento)}` : ''}${Array.isArray(response.errosNoLote) && response.errosNoLote.length ? `\nCódigos de ocorrência no lote: ${response.errosNoLote.join(', ')}` : ''}`;
}

export function BbPixSandboxView({
  tenantId,
  expenses,
}: {
  tenantId: string;
  expenses?: CampaignExpense[];
}) {
  const [payables, setPayables] = useState<Payable[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(0);
  const [selectionCount, setSelectionCount] = useState('7');
  const visiblePayables = payables.filter(
    (item) =>
      (category === 'all' || item.category === category) &&
      `${item.description} ${item.supplier}`
        .toLocaleLowerCase('pt-BR')
        .includes(search.toLocaleLowerCase('pt-BR')),
  );

  const [status, setStatus] = useState<Status | null>(null);
  const real=status?.environment==='production';
  useEffect(() => {
    if (status?.environment) {
      setSelectionCount(status.environment === 'production' ? '250' : '7');
    }
  }, [status?.environment]);
  const pageCount=Math.max(1,Math.ceil(visiblePayables.length/pageSize));
  const currentPage=Math.min(page,pageCount-1);
  const pagePayables=visiblePayables.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const requestedCount=Number(selectionCount);
  const validCount=Number.isInteger(requestedCount)&&requestedCount>=1&&requestedCount<=(real?250:7);
  const sendConfirmation=real?'ENVIAR PARA APROVACAO NO BB':'ENVIAR TESTE';
  const [batches, setBatches] = useState<Batch[]>([]);
  const [outcome, setOutcome] = useState<OutcomeReport|null>(null);
  const [outcomeBatch,setOutcomeBatch] = useState<Batch|null>(null);
  const [conference, setConference] = useState<Conference|null>(null);
  const latestSubmittedBatch = batches.find(b=>['submitted','released','releasing','release_unknown'].includes(b.status));
  async function openOutcome(batch:Batch, refresh=false) {
    setBusy(true);
    try {
      const result=await call(refresh || !batch.outcomeSummary ? 'outcomeReport' : 'outcomeReportGet',{batchId:batch.id.split('--').pop()});
      if(result.outcomeReport) {setOutcome(result.outcomeReport);setOutcomeBatch(batch);}
      if (refresh || !batch.outcomeSummary) await load();
    } catch(error) {setMessage(messageOf(error));}
    finally {setBusy(false);}
  }
  const pendingConferences = latestSubmittedBatch && !latestSubmittedBatch.conferenceSummary ? [latestSubmittedBatch] : [];
  const [showPaid, setShowPaid] = useState(false);
  const isPaid = (batch: Batch) => {
    if (batch.summaryOnly) return !!batch.allPaid;
    const transfers = batch.bankResponse?.listaTransferencias || [];
    return transfers.length > 0 && transfers.every((payment) =>
      String(batch.paymentStatuses?.[String(payment.identificadorPagamento)] || '').toUpperCase() === 'PAGO');
  };
  const displayedBatches = batches.filter((batch) => !real || isPaid(batch) === showPaid);
  const [rows, setRows] = useState([
    { keyIndex: 0, amount: '1.00' },
  ]);
  const [date, setDate] = useState(today);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState<Batch | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<{ title: string; body: string; downloadable?: boolean } | null>(
    null,
  );
  const [releaseBatch, setReleaseBatch] = useState<Batch | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const call = useCallback(
    async (action: string, data: Record<string, unknown> = {}) => {
      const response = await httpsCallable<
        Record<string, unknown>,
        Result & Status
      >(
        functions,
        'manageBbPixSandbox',
      )({ action, tenantId, ...(status?.environment ? {environment:status.environment} : {}), ...data });
      return response.data;
    },
    [tenantId,status?.environment],
  );
  const load = useCallback(async () => {
    const [configuration, history, queue] = await Promise.all([
      call('status').then((configuration) => { setStatus(configuration); return configuration; }),
      call('list', {summariesOnly:true}),
      call('payables'),
    ]);
    setPayables(queue.expenses || []);
    setSelected((ids) =>
      ids.filter((id) => queue.expenses?.some((item) => item.id === id)),
    );
    setStatus(configuration);
    setBatches(history.batches || []);
  }, [call]);
  async function fetchBatch(batch:Batch) {
    const result=await call('batchGet',{batchId:localId(batch)});
    if (!result.batch) throw new Error('Não foi possível carregar o lote.');
    return result.batch;
  }
  const [openBatches,setOpenBatches]=useState<Record<string,boolean>>({});
  const [batchDetails,setBatchDetails]=useState<Record<string,Batch>>({});
  const [batchErrors,setBatchErrors]=useState<Record<string,string>>({});
  const [loadingBatches,setLoadingBatches]=useState<Record<string,boolean>>({});
  useEffect(()=>{
    setOpenBatches({});setBatchDetails({});setBatchErrors({});setLoadingBatches({});
  },[tenantId,status?.environment]);
  async function expandBatch(batch:Batch,open:boolean) {
    setOpenBatches(current=>({...current,[batch.id]:open}));
    if (!open || batchDetails[batch.id] || loadingBatches[batch.id]) return;
    setLoadingBatches(current=>({...current,[batch.id]:true}));
    setBatchErrors(current=>({...current,[batch.id]:''}));
    try {
      const full=await fetchBatch(batch);
      setBatchDetails(current=>({...current,[batch.id]:full}));
    } catch(error) {setBatchErrors(current=>({...current,[batch.id]:messageOf(error)}));}
    finally {setLoadingBatches(current=>({...current,[batch.id]:false}));}
  }
  async function openConference(batch:Batch) {
    setBusy(true);
    try {
      const result=await call(batch.conferenceSummary?'conferenceGet':'conference',{batchId:batch.id.split('--').pop()});
      if(result.conference)setConference(result.conference);
      if (!batch.conferenceSummary) await load();
    } catch(error){setMessage(messageOf(error));}
    finally {setBusy(false);}
  }
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [configuration, history, queue] = await Promise.all([
          call('status').then((configuration) => { if (active) setStatus(configuration); return configuration; }),
          call('list', {summariesOnly:true}),
          call('payables'),
        ]);
        if (active) {
          setPayables(queue.expenses || []);
          setStatus(configuration);
          setBatches(history.batches || []);
        }
      } catch (error) {
        if (active) setMessage(messageOf(error));
      }
    })();
    return () => {
      active = false;
    };
  }, [call, expenses]);

  useEffect(() => {
    // Production claims are read through the authorized backend queue.
    if (real || !status?.environment) return;
    return onSnapshot(
      query(
        collection(db, real?'bbPixProductionExpenseClaims':'bbPixSandboxExpenseClaims'),
        where('tenantId', '==', tenantId),
      ),
      (snapshot) => {
        const claimed = new Set(
          snapshot.docs.map((item) => item.data().expenseId),
        );
        setPayables((items) => items.filter((item) => !claimed.has(item.id)));
        setSelected((ids) => ids.filter((id) => !claimed.has(id)));
      },
      (error) => setMessage(messageOf(error)),
    );
  }, [tenantId,real,status?.environment]);

  async function run(action: string, data: Record<string, unknown> = {}) {
    setBusy(true);
    setMessage('');
    try {
      const result = await call(action, data);
      if (action === 'prepare' && result.batch) {
        setReview(result.batch);
        setConfirmation('');
      }
      if (action === 'send') {
        setSelected([]);
        setReview(null);
        setRequestId(crypto.randomUUID());
        setMessage(
          result.alreadySubmitted
            ? 'Este lote já foi enviado. O histórico foi atualizado, sem repetir a transferência.'
            : real?'Lote enviado ao BB. Acesse o app ou Gerenciador Financeiro BB PJ para aprovar. Enviado não significa pago.':'Lote de teste enviado. Consulte o estado e confira cada lançamento antes de liberar.',
        );
      }
      if ((action === 'send' || (action === 'refresh' && !result.outcomeReport)) && result.batch) {
        const issues = (result.batch.bankResponse?.listaTransferencias || []).filter(p =>
          p.indicadorMovimentoAceito === 'N' || p.erros?.some(code => Number(code) !== 0));
        if (issues.length) {
          const describe = (p: BankPayment) => {
            const key = p.cpf ? String(p.cpf).padStart(11, '0') : p.cnpj || p.email || p.identificacaoAleatoria || (p.telefone ? `${p.dddTelefone}${p.telefone}` : '');
            const matches = (result.batch?.expenseSources || []).filter(s => s.key === key);
            const name = matches.length === 1 ? matches[0].supplier : 'Favorecido não identificado com segurança';
            const identifier = p.cpf ? 'CPF' : p.cnpj ? 'CNPJ' : 'Chave Pix';
            return `${name} · ${identifier}: ${key || 'não informado'} · lançamento ${p.identificadorPagamento || 'não informado'} · códigos BB: ${p.erros?.filter(c => Number(c) !== 0).join(', ') || 'não informado'}`;
          };
          setDetail({title:'Atenção: pagamentos com erro no BB', body:issues.map(describe).join('\n\n') + '\n\nOs lançamentos aceitos já saíram da fila. Os recusados ficam reservados para revisão no histórico; não reenvie o lote inteiro.'});
        }
      }
      if (action === 'release') {
        setReleaseBatch(null);
        setMessage(
          'Liberação de teste solicitada. Consulte cada pagamento para verificar o processamento.',
        );
      }
      if (action === 'refresh') {
        setMessage(result.outcomeReport ? `Todos os ${result.outcomeReport.total} pagamentos consultados no BB. Relatório salvo.` : 'Resposta do BB atualizada. Confira os estados abaixo.');
        if(result.outcomeReport) {setOutcome(result.outcomeReport);setOutcomeBatch(result.batch || null);}
      }
      if (result.message) setMessage(result.message);
      if (result.receiptAvailable === false)
        setDetail({ title: 'Comprovante indisponível no BB', body: result.message || 'Consulte a situação do pagamento.' });
      if (result.response)
        setDetail({
          title:
            action === 'receipt'
              ? (real?'Comprovante retornado pelo Banco do Brasil':'Comprovante de teste — sem validade financeira')
              : 'Situação do pagamento',
          body: bankDetail(action, result.response),
          downloadable: action === 'receipt' && result.receiptAvailable === true,
        });
      if (result.batch) setBatchDetails(current=>({...current,[result.batch!.id]:result.batch!}));
      if (!['prepare','receipt'].includes(action)) await load();
    } catch (error) {
      setMessage(messageOf(error));
      if (action === 'send') {
        setDetail({
          title: 'Atenção: falha no envio ou na confirmação do lote',
          body: `${messageOf(error)}\n\nNão foi possível identificar com segurança quais CPFs foram recusados nesta operação. Consulte o lote no histórico antes de tentar novamente. Uma falha de comunicação não significa que o BB deixou de receber o lote. Não reenvie o lote inteiro.`,
        });
      }
      // Mesmo sem resposta da operação, recuperar o histórico antes de qualquer repetição.
      if (action === 'send' || action === 'release') {
        setReview(null);
        setReleaseBatch(null);
        try {
          await load();
        } catch {
          /* A mensagem original permanece visível. */
        }
      }
    } finally {
      setBusy(false);
    }
  }
  function localId(batch: Batch) {
    return batch.id.slice(batch.id.lastIndexOf('--') + 2);
  }
  const draftTotal = rows.reduce(
    (sum, row) => sum + Math.round(Number(row.amount) * 100 || 0),
    0,
  );

  return (
    <section className="mt-6 space-y-6">
      <div className="mandate-source-warning rounded-2xl border border-amber-400/50 bg-amber-400/10 p-5">
        <div className="flex items-center gap-2 font-black">
          <FlaskConical className="size-5" /> Pix em lote BB — {real?'Produção':'Sandbox'}
        </div>
        <p className="mt-2 text-sm">
          {real?'Pagamentos reais da conta deste cliente. Revise os favorecidos e valores antes de enviar. A aprovação será feita no app ou Gerenciador Financeiro BB PJ.':'Somente testes com dados fictícios do BB. Nenhuma despesa recebe baixa por estas simulações.'}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {real?'As credenciais e a conta pagadora são carregadas das configurações protegidas deste cliente.':'Conta de teste: agência 1607 · conta 99738672-X · convênio 731030.'}
        </p>
      </div>
      {message && (
        <output className="mandate-surface block rounded-xl border bg-card p-4 text-sm whitespace-pre-wrap">
          {message}
        </output>
      )}
      <article className="mandate-surface rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-black">Conexão com o Banco do Brasil</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {!status
                ? 'Consultando configuração…'
                : status.configured
                  ? 'Credenciais configuradas. Teste a conexão para validar o acesso.'
                  : `Configuração pendente: ${status.missing.map((key) => configLabels[key] || key).join(', ')}.`}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy || !status?.configured}
            onClick={() => void run('testConnection')}
          >
            <CheckCircle2 /> Testar conexão
          </Button>
        </div>
      </article>
      <article className="mandate-surface rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Pagamentos</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Despesas em aberto do Financeiro. Pagas, canceladas e já enviadas
              não entram na fila, com ou sem filtro.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run('payables')}
          >
            <RefreshCw /> Atualizar lista
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <label className="grid gap-1 text-sm">
            Categoria
            <select
              aria-label="Filtrar pagamentos por categoria"
              className="mandate-control h-10 rounded-md border bg-background px-3"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(0);
                setSelected([]);
                setRequestId(crypto.randomUUID());
              }}
            >
              <option value="all">Todas as categorias</option>
              {[
                ...new Set([
                  ...payables.map((item) => item.category),
                  ...(expenses || []).map((item) => item.category),
                ]),
              ]
                .sort()
                .map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          <label htmlFor="bb-expense-search" className="grid gap-1 text-sm">
            Buscar despesa ou favorecido
            <Input
              id="bb-expense-search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
                setSelected([]);
                setRequestId(crypto.randomUUID());
              }}
            />
          </label>
          <label htmlFor="bb-expense-date" className="grid gap-1 text-sm">
            Data do lote
            <Input
              id="bb-expense-date"
              type="date"
              min={today()}
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setRequestId(crypto.randomUUID());
              }}
            />
          </label>
        </div>
        <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
          {real?'Até 250 despesas por lote. Cadastre a chave Pix de cada favorecido no Financeiro. Lotes enviados ficam reservados contra duplicidade enquanto aguardam aprovação e processamento no banco.':'Teste: até 7 despesas por lote, sem movimentação real.'}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <Button disabled={busy || !visiblePayables.length} onClick={() => {setSelected(visiblePayables.slice(0, real ? 250 : 7).map(item => item.id)); setRequestId(crypto.randomUUID());}}>Selecionar até {real ? 250 : 7} deste filtro</Button>
          <label className="grid gap-1 text-sm">Quantidade para selecionar<Input aria-label="Quantidade de pagamentos para selecionar" type="number" min={1} max={real?250:7} step={1} value={selectionCount} onChange={event=>setSelectionCount(event.target.value)} className="w-28"/></label>
          <Button variant="outline" disabled={busy||!validCount||!visiblePayables.length} onClick={()=>{setSelected(visiblePayables.slice(0,requestedCount).map(item=>item.id));setRequestId(crypto.randomUUID());}}>Selecionar quantidade</Button>
          <Button variant="outline" disabled={busy || !selected.length} onClick={() => {setSelected([]); setRequestId(crypto.randomUUID());}}>Limpar seleção</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">A seleção usa os primeiros pagamentos de todo o filtro, na ordem cadastrada, mesmo que só 10 estejam visíveis. Selecionar não envia ao banco. Limite: {real?250:7}.</p>
        <label className="mt-4 flex items-center gap-2 text-sm">Exibir por página<select aria-label="Pagamentos por página" className="mandate-control h-10 rounded-md border bg-background px-3" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{[10,25,50,100,250].map(size=><option key={size} value={size}>{size}</option>)}</select></label>
        <div className="mandate-payments-table mt-4 overflow-x-auto rounded-xl border" role="region" aria-label="Despesas disponíveis para pagamento" tabIndex={0}>
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className="p-2">Selecionar</th>
                <th scope="col" className="p-2">Despesa / favorecido</th>
                <th scope="col" className="p-2">Categoria</th>
                <th scope="col" className="p-2">Vencimento</th>
                <th scope="col" className="p-2">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {pagePayables.map((item) => (
                <tr key={item.id} className="border-b" data-selected={selected.includes(item.id)}>
                  <td className="p-2">
                    <input
                      className="mandate-native-checkbox"
                      type="checkbox"
                      aria-label={`Selecionar ${item.description}`}
                      checked={selected.includes(item.id)}
                      disabled={
                        busy ||
                        (!selected.includes(item.id) && selected.length >= (real?250:7))
                      }
                      onChange={(event) => {
                        setSelected(
                          event.target.checked
                            ? [...selected, item.id]
                            : selected.filter((id) => id !== item.id),
                        );
                        setRequestId(crypto.randomUUID());
                      }}
                    />
                  </td>
                  <td className="p-2">
                    <p className="font-bold">{item.description}</p>
                    <p>{item.supplier}</p>
                  </td>
                  <td className="p-2">{item.category}</td>
                  <td className="p-2">{item.dueDate || '—'}</td>
                  <td className="p-2 whitespace-nowrap">
                    {money(item.amountCents)}
                  </td>
                </tr>
              ))}
              {!pagePayables.length && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-muted-foreground">
                    <span role="status">Nenhuma despesa disponível neste filtro.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {visiblePayables.length>0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><p>Exibindo {currentPage*pageSize+1}–{Math.min((currentPage+1)*pageSize,visiblePayables.length)} de {visiblePayables.length} · Página {currentPage+1} de {pageCount}</p><div className="flex gap-2"><Button variant="outline" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</Button><Button variant="outline" disabled={currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}>Próxima</Button></div></div>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold">
            {selected.length} selecionada(s) ·{' '}
            {money(
              payables
                .filter((item) => selected.includes(item.id))
                .reduce((sum, item) => sum + item.amountCents, 0),
            )}
          </p>
          <Button
            disabled={busy || !status?.configured || !selected.length}
            onClick={() =>
              void run('prepare', {
                batchId: requestId,
                date,
                expenseIds: selected,
              })
            }
          >
            Revisar despesas selecionadas
          </Button>
        </div>
      </article>
      {!real&&<details className="mandate-surface rounded-2xl border bg-card p-5">
        <summary className="mandate-payment-summary cursor-pointer font-bold">
          Teste avulso com dados fictícios
        </summary>
        <div className="mt-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-black">Novo lote de teste</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Revise os valores antes de enviar. O envio e a liberação são
                etapas separadas.
              </p>
            </div>
            <label
              htmlFor="bb-sandbox-date"
              className="grid gap-1 text-sm font-bold"
            >
              Data dos testes
              <Input
                id="bb-sandbox-date"
                type="date"
                value={date}
                min={today()}
                onChange={(event) => {
                  setDate(event.target.value);
                  setRequestId(crypto.randomUUID());
                }}
              />
            </label>
          </div>
          <div className="mt-4 space-y-3">
            {rows.map((row, index) => (
              <div
                key={index}
                className="mandate-payment-test-row grid items-end gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_160px_auto]"
              >
                <label className="grid min-w-0 gap-1 text-sm font-bold">
                  Beneficiário fictício {index + 1}
                  <select
                    className="mandate-control h-10 max-w-full rounded-md border bg-background px-3 text-sm"
                    value={row.keyIndex}
                    onChange={(event) => {
                      setRows(
                        rows.map((item, position) =>
                          position === index
                            ? { ...item, keyIndex: Number(event.target.value) }
                            : item,
                        ),
                      );
                      setRequestId(crypto.randomUUID());
                    }}
                  >
                    {keyOptions.map((option, position) => (
                      <option key={option[1]} value={position}>
                        {option[2]}{option[0] === 'account' ? '' : ` · ${option[1]}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label
                  htmlFor={`bb-amount-${index}`}
                  className="grid gap-1 text-sm font-bold"
                >
                  Valor (R$)
                  <MoneyInput
                    id={`bb-amount-${index}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={row.amount}
                    onChange={(event) => {
                      setRows(
                        rows.map((item, position) =>
                          position === index
                            ? { ...item, amount: event.target.value }
                            : item,
                        ),
                      );
                      setRequestId(crypto.randomUUID());
                    }}
                  />
                </label>
                <Button
                  variant="outline"
                  aria-label={`Remover beneficiário ${index + 1}`}
                  disabled={rows.length === 1 || busy}
                  onClick={() => {
                    setRows(rows.filter((_, position) => position !== index));
                    setRequestId(crypto.randomUUID());
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="outline"
              disabled={busy || rows.length >= keyOptions.length}
              onClick={() => {
                const available = keyOptions.findIndex(
                  (_, index) => !rows.some((row) => row.keyIndex === index),
                );
                setRows([...rows, { keyIndex: available, amount: '1.00' }]);
                setRequestId(crypto.randomUUID());
              }}
            >
              <Plus />
              Adicionar teste
            </Button>
            <div className="flex items-center gap-4">
              <span className="font-black">Total: {money(draftTotal)}</span>
              <Button
                disabled={busy || !status?.configured}
                onClick={() =>
                  void run('prepare', {
                    batchId: requestId,
                    date,
                    payments: rows.map((row) => ({
                      keyType: keyOptions[row.keyIndex][0],
                      key: keyOptions[row.keyIndex][1],
                      amountCents: Math.round(Number(row.amount) * 100),
                    })),
                  })
                }
              >
                {busy && <LoaderCircle className="animate-spin" />}Revisar lote
              </Button>
            </div>
          </div>
        </div>
      </details>}
      <article className="mandate-surface rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-black">Histórico de {real?'pagamentos':'testes'}</h2>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void load()
                .catch((error) => setMessage(messageOf(error)))
                .finally(() => setBusy(false));
            }}
          >
            <RefreshCw />
            Atualizar histórico
          </Button>
        </div>
        {real && <div className="mandate-payment-conference mt-4 rounded-xl border p-4">
          <h3 className="font-bold">Conferência dos lotes enviados</h3>
          <p className="my-2 text-sm text-muted-foreground">{pendingConferences.length ? 'Último lote aguardando conferência. O relatório fica salvo por lote; divergências permanecem sinalizadas.' : 'Nenhuma conferência pendente para o último lote. Um novo envio terá sua própria conferência.'}</p>
          {pendingConferences[0] && <Button disabled={busy} onClick={()=>void openConference(pendingConferences[0])}><FileText/>Conferir último lote · {pendingConferences[0].requestNumber}</Button>}
          <p className="mt-2 text-xs text-muted-foreground">A conferência consulta dados do BB e não libera pagamentos nem comprova chave Pix ativa.</p>
        </div>}
        {real && <div className="mt-4 flex gap-2">
          <Button aria-pressed={!showPaid} variant={showPaid ? 'outline' : 'default'} onClick={() => setShowPaid(false)}>Em acompanhamento</Button>
          <Button aria-pressed={showPaid} variant={showPaid ? 'default' : 'outline'} onClick={() => setShowPaid(true)}>Pagos e comprovantes</Button>
        </div>}
        {!displayedBatches.length && (
          <p role="status" className="mandate-payment-empty mt-4 rounded-xl border p-4 text-sm text-muted-foreground">
            {real ? (showPaid ? 'Nenhum lote pago neste ambiente.' : 'Nenhum lote pendente de conclusão. Os pagamentos concluídos ficam em Pagos e comprovantes.') : 'Nenhum lote registrado neste ambiente.'}
          </p>
        )}
        <div className="mt-4 space-y-4">
          {displayedBatches.map((summary) => { const batch=batchDetails[summary.id] ? {...batchDetails[summary.id],...summary,bankResponse:batchDetails[summary.id].bankResponse,expenseSources:batchDetails[summary.id].expenseSources} : summary; return (
            <div key={batch.id} className="mandate-payment-batch rounded-xl border p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-black">
                    Lote {batch.requestNumber} · {money(batch.totalCents)}
                  </p>
                  <p className="mt-1 text-sm">
                    {labels[batch.status] || batch.status}
                    {batch.bankStateLabel
                      ? ` · BB: ${batch.bankState === '8' ? 'Preparando remessa não liberada' : batch.bankStateLabel}`
                      : ''}
                  </p>
                  {batch.paymentStatuses && Object.keys(batch.paymentStatuses).length>0 && <p className="mt-1 text-sm font-semibold">Situação dos pagamentos: {Object.entries(Object.values(batch.paymentStatuses).reduce<Record<string,number>>((counts,state)=>{counts[state]=(counts[state]||0)+1;return counts;},{})).map(([state,count])=>`${count} ${state}`).join(' · ')}. Débito não confirma crédito ao destinatário.</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Data prevista: {batch.date} · {batch.paymentCount ?? batch.payments.length}{' '}
                    {real ? 'lançamento(s)' : 'lançamento(s) fictício(s)'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {real && ['submitted','released','releasing','release_unknown'].includes(batch.status) && <Button variant="outline" disabled={busy} onClick={()=>void openOutcome(batch)}><FileText/>Erros, rejeições e cancelamentos{batch.outcomeSummary ? ` · ${batch.outcomeSummary.final ? 'final' : 'parcial'} · ${batch.outcomeSummary.occurrences}` : ''}</Button>}
                  {real && ['submitted','released','releasing','release_unknown'].includes(batch.status) && <Button variant="outline" disabled={busy} onClick={()=>void openConference(batch)}><FileText/>{batch.conferenceSummary ? `Ver conferência salva${batch.conferenceSummary.counts.attention ? ` · ${batch.conferenceSummary.counts.attention} atenção` : ''}` : 'Gerar conferência'}</Button>}
                  {batch.status === 'draft' ? (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {setReview(batch.summaryOnly ? await fetchBatch(batch) : batch);setConfirmation('');}
                        catch(error){setMessage(messageOf(error));}
                        finally {setBusy(false);}
                      }}
                    >
                      Revisar
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run('refresh', { batchId: localId(batch) })
                      }
                    >
                      <RefreshCw />
                      Consultar todos no BB
                    </Button>
                  )}
                  {!real&&batch.status === 'submitted' && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {setReleaseBatch(batch.summaryOnly ? await fetchBatch(batch) : batch);setConfirmation('');}
                        catch(error){setMessage(messageOf(error));}
                        finally {setBusy(false);}
                      }}
                    >
                      <ArrowUpRight />
                      Liberar teste
                    </Button>
                  )}
                </div>
              </div>
              <details className="mt-3" open={!!openBatches[batch.id]} onToggle={event=>void expandBatch(summary,event.currentTarget.open)}>
              <summary className="mandate-payment-summary cursor-pointer text-sm font-semibold">Ver pessoas, situação e comprovantes ({batch.paymentCount ?? batch.payments.length})</summary>
              {openBatches[batch.id] && <>
              {loadingBatches[batch.id] && <p role="status">Carregando pessoas e comprovantes…</p>}
              {batchErrors[batch.id] && <p role="alert" className="mt-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{batchErrors[batch.id]} <button type="button" className="mandate-action ml-2 rounded-md border px-2 py-1" onClick={()=>void expandBatch(summary,true)}>Tentar novamente</button></p>}
              {batch.status === 'released' && (
                <p className="mt-2 text-sm text-muted-foreground">Liberação solicitada ao BB. Aguarde o processamento e consulte a situação de cada pagamento. O comprovante depende da disponibilização pelo banco.</p>
              )}
              {batch.lastError && (
                <p className="mandate-source-warning mt-2 rounded-xl border p-3 text-sm text-amber-600">
                  Última ocorrência: {batch.lastError}
                </p>
              )}
              <div className="mt-3 space-y-2">
                {(batch.bankResponse?.listaTransferencias || []).map(
                  (payment, index) => (
                    <div
                      key={payment.identificadorPagamento || index}
                      className="mandate-payment-entry flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3 text-sm"
                    >
                      <div>
                        <p className="font-bold">{(() => {
                          const key=payment.cpf ? String(payment.cpf).padStart(11,'0') : payment.cnpj || payment.email || payment.identificacaoAleatoria || (payment.telefone ? `${payment.dddTelefone}${payment.telefone}` : '');
                          const matches=(batch.expenseSources||[]).filter(source=>source.key===key);
                          return matches.length===1 ? matches[0].supplier : 'Favorecido — consulte pelo identificador BB';
                        })()}</p>
                        Lançamento {index + 1} ·{' '}
                        {money(Math.round(Number(payment.valor || 0) * 100))} ·{' '}
                        {payment.indicadorMovimentoAceito === 'S'
                          ? 'Dados aceitos'
                          : 'Verificar dados'}
                        {payment.erros?.length
                          ? ` · códigos BB: ${payment.erros.join(', ')}`
                          : ''}
                        <p className="font-mono text-xs">
                          {payment.identificadorPagamento}
                        </p>
                      </div>
                      {payment.identificadorPagamento && batch.paymentStatuses?.[payment.identificadorPagamento] && (
                        <p className="text-sm font-semibold">Situação retornada pelo BB: {batch.paymentStatuses[payment.identificadorPagamento]}</p>
                      )}
                      {payment.identificadorPagamento &&
                        /^\d{17}$/.test(
                          String(payment.identificadorPagamento),
                        ) && (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void run('payment', {
                                  batchId: localId(batch),
                                  paymentId: payment.identificadorPagamento,
                                })
                              }
                            >
                              Situação
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void run('receipt', {
                                  batchId: localId(batch),
                                  paymentId: payment.identificadorPagamento,
                                })
                              }
                            >
                              <FileText />
                              Comprovante
                            </Button>
                          </div>
                        )}
                    </div>
                  ),
                )}
              </div>
              </>}
              </details>
            </div>
          );})}
        </div>
      </article>
      {busy && <div role="status" className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg border bg-background p-3 shadow-lg"><LoaderCircle className="animate-spin" size={18}/>Processando solicitação…</div>}
      <Dialog open={!!outcome} onOpenChange={open=>{if(!open)setOutcome(null);}}>
        <DialogContent className="flex max-h-[85vh] min-w-0 flex-col overflow-y-auto sm:max-w-6xl">
          <DialogHeader><DialogTitle>Relatório {outcome?.final ? 'final' : 'parcial'} de erros e cancelamentos · {outcome?.requestNumber}</DialogTitle><DialogDescription>Ocorrências retornadas pelo BB. Cancelamentos permanecem no histórico e não voltam automaticamente à fila de pagamentos.</DialogDescription></DialogHeader>
          {outcome && <><p>{outcome.total} lançamentos · {outcome.paid} pagos · {outcome.pending} pendentes ou com situação ainda não conclusiva. Atualizado em {new Date(outcome.generatedAtIso).toLocaleString('pt-BR')}.</p>
          <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>outcomeBatch && void openOutcome(outcomeBatch,true)}>Atualizar relatório</Button><Button variant="outline" onClick={()=>void downloadOutcome(outcome)}>Baixar XLSX</Button></div>
          {!outcome.rows.length && <p role="status" className="mandate-payment-report-empty rounded-xl border p-3 text-sm">Nenhum erro ou cancelamento retornado nesta consulta.{!outcome.final && ' Ainda há pagamentos aguardando conclusão.'}</p>}
          {outcome.rows.map(row=><div key={row.paymentId} className="mandate-payment-report-item rounded-xl border p-3 text-sm"><strong>{row.name}</strong><p>CPF/CNPJ: {row.cpf} · {money(row.amountCents)} · {row.bankState}</p><p><strong>Motivo:</strong> {row.reason}</p><small>Lançamento BB: {row.paymentId}</small></div>)}</>}
        </DialogContent>
      </Dialog>
      <Dialog open={!!conference} onOpenChange={open=>{if(!open)setConference(null);}}>
        <DialogContent className="flex max-h-[85vh] min-w-0 flex-col overflow-y-auto sm:max-w-6xl">
          <DialogHeader><DialogTitle>Conferência salva · Lote {conference?.requestNumber}</DialogTitle><DialogDescription>{conference?.limitation}</DialogDescription></DialogHeader>
          {conference && <>
            <p className="text-sm">{conference.counts.exact} correspondências exatas · {conference.counts.similar} nomes semelhantes/cortados · {conference.counts.attention} casos de atenção. Salva em {new Date(conference.generatedAtIso).toLocaleString('pt-BR')}.</p>
            <Button onClick={()=>void downloadConference(conference).catch(error=>setMessage(messageOf(error)))}><FileText/>Baixar relatório Excel</Button>
            {(['attention','similar','exact'] as const).map(category=><LazyDetails key={category} initialOpen={category==='attention'} className="mandate-payment-report-group rounded-xl border p-3" summary={<>{category==='attention'?'Precisam de atenção':category==='similar'?'Nomes semelhantes / cortados':'Nome e documento correspondem'} ({conference.counts[category]})</>}>{()=>(
              <div className="overflow-x-auto"><table className="mandate-payment-report-table mt-3 w-full min-w-[640px] text-left text-sm"><thead><tr><th className="p-2">Despesa</th><th className="p-2">Nome BB</th><th className="p-2">CPF/CNPJ (despesa / BB)</th><th className="p-2">Situação / observação</th></tr></thead><tbody>{conference.rows.filter(r=>r.category===category).map(r=><tr key={r.paymentId} className="border-t"><td className="p-2">{r.expectedName}<div className="text-xs">{money(r.amountCents)} · ordem {r.order}</div></td><td className="p-2">{r.bankName||'Não informado'}</td><td className="p-2">{r.expectedCpf||'Sem referência'}<br/>{r.bankCpf||'Não informado'}</td><td className="p-2">{r.bankState}<p>{r.reason}</p></td></tr>)}</tbody></table></div>
            )}</LazyDetails>)}
          </>}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(review || releaseBatch)}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setReview(null);
            setReleaseBatch(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {releaseBatch
                ? 'Liberar lote no sandbox'
                : real?'Revisar lote de produção':'Revisar lote no sandbox'}
            </DialogTitle>
            <DialogDescription>
              {real?'Confira a chave Pix, a despesa e o valor de cada lançamento. Depois do envio, aprove o lote no BB PJ. O sistema não libera pagamentos pela API.':'Esta operação usa dados fictícios do BB e não registra pagamentos reais.'}
            </DialogDescription>
          </DialogHeader>
          <p className="font-bold">
            Lote {(review || releaseBatch)?.requestNumber} ·{' '}
            {money((review || releaseBatch)?.totalCents || 0)} ·{' '}
            {(review || releaseBatch)?.date}
          </p>
          <ul className="max-h-56 space-y-2 overflow-auto">
            {(review || releaseBatch)?.payments.map((payment, index) => (
              <li
                key={index}
                className="mandate-payment-review-item rounded-lg border p-3 text-sm"
              >
                {(review || releaseBatch)?.expenseSources?.[index] && (
                  <span className="mb-1 block font-bold">
                    {
                      (review || releaseBatch)?.expenseSources?.[index]
                        .description
                    }{' '}
                    ·{' '}
                    {(review || releaseBatch)?.expenseSources?.[index].category}
                  </span>
                )}
                <span className="block break-words">{real?'Chave Pix do favorecido':'Favorecido fictício'}: {payment.keyType === 'account' ? 'BB · agência 4267 · conta 1704959-8' : payment.key}</span>
                <strong className="mt-1 block tabular-nums">{money(payment.amountCents)}</strong>
              </li>
            ))}
          </ul>
          <label className="grid gap-2 text-sm font-bold">
            Digite {releaseBatch ? 'LIBERAR TESTE' : sendConfirmation} para
            confirmar
            <Input
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
            />
          </label>
          <Button
            disabled={
              busy ||
              confirmation !== (releaseBatch ? 'LIBERAR TESTE' : sendConfirmation)
            }
            onClick={() => {
              const batch = releaseBatch || review;
              if (batch)
                void run(releaseBatch ? 'release' : 'send', {
                  batchId: localId(batch),
                  confirmation,
                });
            }}
          >
            {busy && <LoaderCircle className="animate-spin" />}
            {releaseBatch ? 'Liberar teste' : real?'Enviar para aprovação no BB':'Enviar teste ao BB'}
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(detail)}
        onOpenChange={(open) => !open && setDetail(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{detail?.title}</DialogTitle>
            <DialogDescription>
              Retorno do Banco do Brasil — {real?'produção':'teste'}.
            </DialogDescription>
          </DialogHeader>
          <pre className="mandate-payment-detail max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border p-4 text-sm leading-relaxed">
            {detail?.body}
          </pre>
          {detail?.downloadable && <Button onClick={() => {
            const heading = real ? 'COMPROVANTE RETORNADO PELO BANCO DO BRASIL' : 'COMPROVANTE DE TESTE — SEM VALIDADE FINANCEIRA';
            const url = URL.createObjectURL(new Blob([heading + '\n\n' + detail.body], { type: 'text/plain;charset=utf-8' }));
            const link = document.createElement('a'); link.href = url; link.download = real?'comprovante-bb.txt':'comprovante-bb-sandbox.txt'; link.click(); URL.revokeObjectURL(url);
          }}>Baixar comprovante (.txt)</Button>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
