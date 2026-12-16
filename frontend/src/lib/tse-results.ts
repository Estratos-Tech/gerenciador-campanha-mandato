export const TSE_OFFICES = [
  { code: "1", label: "Presidente", election: "6257" },
  { code: "3", label: "Governador", election: "6259" },
  { code: "5", label: "Senador", election: "6259" },
  { code: "6", label: "Deputado Federal", election: "6259" },
  { code: "7", label: "Deputado Estadual", election: "6259" },
  { code: "8", label: "Deputado Distrital", election: "6259" },
] as const;

export const BRAZIL_STATES = [
  ["ac", "Acre"], ["al", "Alagoas"], ["ap", "Amapá"], ["am", "Amazonas"],
  ["ba", "Bahia"], ["ce", "Ceará"], ["df", "Distrito Federal"], ["es", "Espírito Santo"],
  ["go", "Goiás"], ["ma", "Maranhão"], ["mt", "Mato Grosso"], ["ms", "Mato Grosso do Sul"],
  ["mg", "Minas Gerais"], ["pa", "Pará"], ["pb", "Paraíba"], ["pr", "Paraná"],
  ["pe", "Pernambuco"], ["pi", "Piauí"], ["rj", "Rio de Janeiro"], ["rn", "Rio Grande do Norte"],
  ["rs", "Rio Grande do Sul"], ["ro", "Rondônia"], ["rr", "Roraima"], ["sc", "Santa Catarina"],
  ["sp", "São Paulo"], ["se", "Sergipe"], ["to", "Tocantins"],
] as const;

export type TseMunicipality = { code: string; name: string };
export type TseCandidate = {
  number: string; sequence: string; name: string; ballotName: string;
  party: string; votes: number; percent: number; status: string; elected: boolean;
};
export type TseResult = {
  generatedAt: string; totalized: boolean; countingStarted: boolean; scopeName: string;
  candidates: TseCandidate[];
  statistics: { eligibleVoters: number; turnout: number; abstentions: number; blankVotes: number; nullVotes: number; validVotes: number };
};

export const officialResultUrl = "https://resultados.tse.jus.br/oficial/app/index.html";
