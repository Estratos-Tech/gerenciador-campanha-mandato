import type { BeneficiaryProfile } from '../../app/amendments-beneficiary-profile';
import type { BeneficiarySource } from '../../lib/stitch-beneficiaries';
export const beneficiaryExampleCnpj = '00000000000191';
export function createBeneficiaryFixture(): BeneficiarySource {
  return {
    context: async () => ({ name: 'Gabinete de demonstração', years: [2026, 2025] }),
    profile: async (cnpj, year) => {
      const found = cnpj === beneficiaryExampleCnpj;
      const metric = (amount: number | null) => ({ amount, coverage: amount === null ? 'unavailable' as const : 'partial' as const, note: 'Dado sintético atribuível a este CNPJ e exercício. Cobertura parcial; etapas financeiras não são somadas.' });
      return { cnpj, year, company: null, companyStatus: 'unavailable', companyMessage: 'Cadastro empresarial indisponível nesta demonstração; nome e localidade abaixo são dos vínculos sintéticos.', scopeStatus: 'materialized', scopePartial: true, scopeGeneratedAt: `${year}-12-01T12:00:00Z`,
        summary: { indicated: metric(found ? 900000 : null), proposals: metric(found ? 600000 : null), committed: metric(found ? 400000 : null), transfers: metric(found ? 200000 : null), paid: metric(null), received: metric(null) },
        amendments: found ? Array.from({ length: 3 }, (_, i) => ({ amendment: `${year}9001000${i + 1}`, year, records: Array.from({ length: 5 }, (_, j) => ({ id: `demo-${year}-${i}-${j}`, source: j % 2 ? 'transferegov' : 'siop', role: 'indication', name: 'Entidade de demonstração', proposalNumber: j % 2 ? `${year}00${i}${j}` : null, status: j % 2 ? 'Em análise' : 'Indicação publicada', object: 'Estruturação de serviços públicos · exemplo sintético', municipality: 'Município de demonstração', date: `${year}-11-20`, amount: j % 2 ? null : 100000, amountLabel: j % 2 ? null : 'Valor indicado' })) })) : [],
      } satisfies BeneficiaryProfile;
    },
  };
}
