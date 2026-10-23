import { HttpsError } from 'firebase-functions/v2/https';
import {
  payloadDigest,
  scalarText,
  type JsonObject,
  type SandboxPayment,
} from './bb-pix-core';

export function payableExpense(id: string, data: JsonObject, tenantId: string) {
  if (
    data.tenantId !== tenantId ||
    data.status !== 'committed' ||
    data.isBudgetEnvelope
  )
    return null;
  const cents = (value: unknown) => Math.round(Number(value || 0) * 100);
  const total = cents(data.totalValue);
  const paid =
    (data.phase1Paid ? cents(data.phase1Value) : 0) +
    (data.phase2Paid ? cents(data.phase2Value) : 0);
  const amountCents = total - paid;
  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    paid < 0 ||
    amountCents > 99999999999
  )
    return null;
  return {
    id,
    description: scalarText(data.description),
    supplier: scalarText(data.supplier),
    category: scalarText(data.category) || 'Outros',
    dueDate: scalarText(data.dueDate),
    amountCents,
  };
}

export function sourceIds(value: unknown, max = 7): string[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > max ||
    value.some(
      (id) => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,150}$/.test(id),
    ) ||
    new Set(value).size !== value.length
  )
    throw new HttpsError(
      'invalid-argument',
      `Selecione de 1 a ${max} despesas diferentes para este lote.`,
    );
  return value;
}

// Cada despesa vira um lançamento separado na conta fictícia oficial. Nunca usar dados
// bancários de clientes em sandbox. Valor e origem são calculados no servidor.
export function expenseTestPayments(
  expenses: { amountCents: number }[],
): SandboxPayment[] {
  return expenses.map((expense) => ({
    keyType: 'account',
    key: 'bb-4267-1704959-8',
    amountCents: expense.amountCents,
  }));
}

export function sameExpense(expected: JsonObject, current: JsonObject | null) {
  if (!current || payloadDigest(expected) !== payloadDigest(current))
    throw new HttpsError(
      'failed-precondition',
      'Uma despesa foi paga, cancelada ou alterada no Financeiro. Atualize a lista e revise um novo lote.',
    );
}
