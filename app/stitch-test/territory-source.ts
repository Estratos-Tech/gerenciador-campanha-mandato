import type { MandatePublicQuery } from '@/lib/mandate-public-client';

/** TEST-only current-election sample. Historical years still use the versioned TSE files. */
export const queryStitchTerritorySample: MandatePublicQuery = async (input) => {
  if (input.action !== 'politicians') throw Error('Consulta demonstrativa indisponível.');
  const uf = String(input.uf || 'br');
  const municipality = String(input.municipality || '');
  const offices = municipality && uf !== 'df'
    ? ['Prefeito', 'Vereador']
    : ['Senador', 'Deputado federal'];
  return {
    data: {
      rows: offices.map((office, index) => ({
        id: `sample-${index + 1}`,
        name: `Pessoa demonstrativa ${index + 1}`,
        office,
        party: 'Partido fictício',
        status: 'Exemplo TEST',
        uf,
      })),
      note: `Simulação da eleição de ${input.period} · sem consulta ao TSE nesta prévia.`,
      warnings: [],
    },
  };
};
