import type { Unified } from '../../app/amendments-types';
import type { FinancialMetric } from '../../app/amendment-financial-summary';

const metric = (amount: number | null): FinancialMetric => ({ amount, coverage: amount === null ? 'unavailable' : 'confirmed', formula: 'Valor fictício para revisão de apresentação.', included: [], excluded: [] });

export function fixtureAmendment(year = 2026): Unified {
  const amendment = `${year}99990001`;
  return {
    id: amendment, amendment, paymentStatus: 'Em análise', paid: 0, committed: 300000, settled: null, conflicts: [],
    essential: { year, amendment, rp: 'RP6', budgetUnits: ['36001'], beneficiaries: [], commitments: [], liquidations: [], payments: [], totalPaid: 0, clientAttributedPaid: null, clientAttributionStatus: 'unavailable' },
    rows: [{ id: `fixture-${year}`, source: 'parcerias', amendment, year, beneficiary: 'Entidade fictícia', status: 'Em análise', date: `${year}-11-28`, dateKind: 'submission', amount: 300000, detail: 'Registro fictício para revisão visual.', payment: false, municipality: 'Porto Velho', uf: 'RO', objectStage: 'proposal', proposalNumber: `0001/${year}`, proposalId: `fixture-proposal-${year}`, budgetProgramName: 'Programa fictício', amendmentAttributedAmount: 300000 }],
    financial: { amendment, paidIncludesRemains: true, reconciliationAlert: null, sourceCoverage: [{ source: 'parcerias', status: 'ok', message: 'Dados fictícios' }], metrics: { budget: metric(600000), indications: metric(600000), proposals: metric(300000), committed: metric(300000), paidInYear: metric(0), remainsPaid: metric(0), paid: metric(0), withoutCommitment: metric(300000), withoutIndication: metric(0), excessIndication: metric(0), indicatedNotCommitted: metric(300000) } },
  };
}
