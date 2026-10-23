import {object, scalarText, type JsonObject} from './bb-pix-core';

const text = (value: unknown) => scalarText(value).trim();
const digits = (value: unknown) => text(value).replace(/\D/g, '').replace(/^0+/, '') || '';
const name = (value: unknown) => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ');
function transferKey(t: JsonObject) {
  if (digits(t.cpf)) return `cpfCnpj:${digits(t.cpf)}`;
  if (digits(t.cnpj)) return `cpfCnpj:${digits(t.cnpj)}`;
  if (text(t.email)) return `email:${text(t.email)}`;
  if (text(t.identificacaoAleatoria)) return `random:${text(t.identificacaoAleatoria)}`;
  return `phone:${digits(t.dddTelefone)}${digits(t.telefone)}`;
}

// A query supplies beneficiary data, not proof of an active DICT key or a paid Pix.
export function buildConference(batch: JsonObject, response: JsonObject, metadata: Record<string, JsonObject> = {}) {
  const sources = Array.isArray(batch.expenseSources) ? batch.expenseSources.map(object) : [];
  const transfers = Array.isArray(object(batch.bankResponse).listaTransferencias) ? (object(batch.bankResponse).listaTransferencias as unknown[]).map(object) : [];
  const payments = Array.isArray(response.pagamentos) ? response.pagamentos.map(object) : [];
  if (!sources.length || payments.length !== Number(response.quantidadePagamentos) || payments.length !== sources.length)
    throw new Error('Consulta incompleta do BB. A conferência continua pendente; atualize o lote e tente novamente.');
  const ids = payments.map(p => text(p.identificadorPagamento));
  if (ids.some(id => !/^\d{17}$/.test(id)) || new Set(ids).size !== ids.length)
    throw new Error('O BB retornou identificadores ausentes ou repetidos. A conferência continua pendente.');
  const used = new Set<string>();
  const rows = sources.map((s, index) => {
    const key = `${text(s.keyType)}:${s.keyType === 'cpfCnpj' ? digits(s.key) : text(s.key)}`;
    const candidates = transfers.filter(t => transferKey(t) === key);
    const id = candidates.length === 1 ? text(candidates[0].identificadorPagamento) : '';
    if (!id || used.has(id) || !ids.includes(id)) throw new Error('Não foi possível associar todos os lançamentos às despesas com segurança. Atualize o lote; a conferência continua pendente.');
    used.add(id);
    const p = payments.find(p => text(p.identificadorPagamento) === id)!;
    const meta = metadata[text(s.id)] || {};
    const expectedName = text(s.supplier), bankName = text(p.nomeBeneficiario);
    const expectedCpf = s.keyType === 'cpfCnpj' ? text(s.key) : '';
    const bankCpf = text(p.cpfCnpjBeneficiario).replace(/\D/g, '').padStart(expectedCpf.length === 14 ? 14 : 11, '0');
    const normalizedBankCpf = expectedCpf.length === 11 && /^0{3}\d{11}$/.test(bankCpf) ? bankCpf.slice(3) : bankCpf;
    const equalCpf = !!expectedCpf && digits(expectedCpf) === digits(normalizedBankCpf);
    const equalName = !!name(expectedName) && name(expectedName) === name(bankName);
    const truncated = name(bankName).length >= 29 && name(bankName).length < name(expectedName).length && name(expectedName).startsWith(name(bankName));
    const errors = Array.isArray(p.erros) ? p.erros : [];
    const amountCents = Math.round(Number(p.valorPagamento) * 100);
    const alert = text(meta.conferenceAlert);
    let category: 'exact' | 'similar' | 'attention' = equalCpf && equalName ? 'exact' : equalCpf && truncated ? 'similar' : 'attention';
    const reasons: string[] = [];
    if (!equalCpf) reasons.push(expectedCpf ? 'Documento divergente ou não informado pelo BB.' : 'Não há CPF/CNPJ de referência neste lote; chave de outro tipo.');
    if (!equalName) reasons.push(truncated ? 'Nome retornado cortado; confirmar nome completo.' : 'Nome divergente ou não informado; conferir destinatário.');
    if (amountCents !== Number(s.amountCents)) {category = 'attention'; reasons.push('Valor retornado diverge da despesa.');}
    if (errors.length) {category = 'attention'; reasons.push(`Ocorrências BB: ${errors.join(', ')}.`);}
    if (alert) {category = 'attention'; reasons.push(alert);}
    return {order:index + 1, sourceRow:Number(meta.sourceRow) || null, expenseId:text(s.id), paymentId:id, expectedName, bankName, expectedCpf, bankCpf:normalizedBankCpf, amountCents:Number(s.amountCents), bankAmountCents:Number.isFinite(amountCents)?amountCents:null, bankState:text(p.estadoPagamento), category, reason:reasons.join(' ') || 'Nome e documento correspondem; não confirma chave Pix ativa.'};
  });
  return {version:1, requestNumber:Number(batch.requestNumber), generatedAtIso:new Date().toISOString(), counts:{exact:rows.filter(r=>r.category==='exact').length, similar:rows.filter(r=>r.category==='similar').length, attention:rows.filter(r=>r.category==='attention').length}, total:rows.length, rows, limitation:'Conferência dos dados retornados pelo BB contra as despesas do lote. Não comprova titularidade atual da chave Pix, aprovação ou pagamento.'};
}
