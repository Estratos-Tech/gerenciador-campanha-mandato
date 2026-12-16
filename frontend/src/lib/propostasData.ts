export interface SelectableProposta {
  id: string;
  numero: string;
  tipo: string;
  ementa: string;
  casa: string;
  situacao: string;
  papel: string;
  tema: string;
  ultimaMov: string;
  urgencia: boolean;
}

export const SELECTABLE_PROPOSICOES: SelectableProposta[] = [
  {
    id: "prop-1",
    numero: "PL 1842/2026",
    tipo: "Projeto de Lei",
    ementa: "Institui o Programa Nacional de Telemedicina Integrada para Santas Casas e Hospitais Filantrópicos.",
    casa: "Câmara dos Deputados",
    situacao: "Pautado na CCJC",
    papel: "Autora Principal",
    tema: "Saúde Pública",
    ultimaMov: "06/12/2026 • Parecer favorável do relator publicado",
    urgencia: true,
  },
  {
    id: "prop-2",
    numero: "PL 914/2025",
    tipo: "Projeto de Lei",
    ementa: "Amplia a dedução fiscal para doações a fundos municipais de ciência e tecnologia educacional.",
    casa: "Câmara dos Deputados",
    situacao: "Aprovado na CFT • Rumo ao Plenário",
    papel: "Relatora",
    tema: "Educação & Finanças",
    ultimaMov: "02/12/2026 • Aprovado por unanimidade na comissão",
    urgencia: false,
  },
  {
    id: "prop-3",
    numero: "PEC 34/2025",
    tipo: "Proposta de Emenda à Constituição",
    ementa: "Estabelece piso de investimentos em infraestrutura de drenagem urbana contra eventos climáticos extremos.",
    casa: "Câmara dos Deputados",
    situacao: "Comissão Especial",
    papel: "Coautora",
    tema: "Cidades & Clima",
    ultimaMov: "29/11/2026 • Audiência pública agendada",
    urgencia: false,
  },
  {
    id: "prop-4",
    numero: "REQ 4120/2026",
    tipo: "Requerimento de Audiência",
    ementa: "Solicita realização de audiência pública sobre tabela SUS e financiamento oncológico no interior paulista.",
    casa: "Comissão de Saúde",
    situacao: "Aprovado",
    papel: "Autora Principal",
    tema: "Saúde Pública",
    ultimaMov: "22/11/2026 • Realizada com 14 entidades",
    urgencia: false,
  },
  {
    id: "prop-5",
    numero: "PL 3210/2026",
    tipo: "Projeto de Lei",
    ementa: "Cria linha de crédito especial para aquisição de patrulhas mecanizadas por consórcios públicos municipais.",
    casa: "Câmara dos Deputados",
    situacao: "Em análise na CAPAD",
    papel: "Autora Principal",
    tema: "Agricultura & Rodovias",
    ultimaMov: "01/12/2026 • Aguardando parecer do relator",
    urgencia: false,
  },
];
