import type { FinanceContractor } from '@/lib/campaign-types';

const rawRoster = `
Hiomone|Coordenador|2550|2550|Coordenador
Jorge Luiz Alves da Silva|Coordenador|2500|2500|Coordenador
Edson Carlos Pereira da Silva|Cabo Eleitoral|750|750|Equipe Ediane — sem gasolina
Fabiane Andrade|Cabo Eleitoral|750|750|Equipe Hiomone
Taise de Oliveira Alves|Cabo Eleitoral|750|750|Equipe Hiomone
Ediane Bezerra da Rocha|Coordenador|2500|2500|Coordenadora (promovida de Cabo Eleitoral) — R$ 5.000,00
Elleny Rilvia Costa Silva|Cabo Eleitoral|750|750|Equipe Ediane
Felipe Alves Miranda|Cabo Eleitoral|750|750|Equipe Ediane
Neusenita de Souza dos Santos|Cabo Eleitoral|750|750|Equipe Ediane
Ana Lucia da Silva|Cabo Eleitoral|750|750|Equipe Ediane
Zaly Alves dos Santos|Cabo Eleitoral|750|750|Equipe Ediane
Danielle Rhayane Rodrigues Barbosa|Cabo Eleitoral|750|750|Equipe Ediane
Andréa Castro de Oliveira|Cabo Eleitoral|750|750|Equipe Hiomone
Yasmin Batista Rocha|Cabo Eleitoral|750|750|Equipe Hiomone
Mariana Pereira Da Costa|Cabo Eleitoral|750|750|Equipe Tcharles
Thiago Guimarāes Silva Lucena|Cabo Eleitoral|750|750|Equipe Hiomone
Vitor Vinícius Silva da Mata|Cabo Eleitoral|750|750|Equipe Jorge
Bruna Caldas Bonfim da Silva|Cabo Eleitoral|750|750|Equipe Jorge
Maria de Fátima Pedrosa de Figueiredo|Cabo Eleitoral|750|750|Equipe Jorge
Isabelly Pedrosa Alencar|Cabo Eleitoral|750|750|Equipe Jorge
Marinete Rodrigues da Silva|Cabo Eleitoral|750|750|Equipe Ediane
Paulo Vitor de Jesus Galvão Dias|Cabo Eleitoral|750|750|Equipe Ediane
Andressa Martins Ferreira|Cabo Eleitoral|750|750|Equipe Ediane
Antônia Cláudia Caetano Nazario|Cabo Eleitoral|750|750|Equipe Leandro
Joanes Dias Pereira|Cabo Eleitoral|750|750|Equipe Leandro
Rafaela Gomes dos Santos|Cabo Eleitoral|750|750|Equipe Herimar
Lucas Lopes dos Santos|Cabo Eleitoral|750|750|Equipe Herimar
Karoline Pires Gomes|Cabo Eleitoral|750|750|Equipe Herimar
Luciene de Santana Silva|Cabo Eleitoral|750|750|Equipe Herimar
Lucas Gabriel Barbosa da Costa|Cabo Eleitoral|750|750|Equipe Herimar
Rutileia de Oliveira Casa Grande|Cabo Eleitoral|750|750|Equipe Herimar
Catarina dos Santos|Cabo Eleitoral|750|750|Equipe Herimar
Natália Barbosa dos Santos|Cabo Eleitoral|750|750|Equipe Herimar
Luana Gabrielly Barbosa da Costa|Cabo Eleitoral|750|750|Equipe Herimar
Wesley Borges Sales|Cabo Eleitoral|750|750|Equipe Herimar
Maria Dorotéia|Cabo Eleitoral|750|750|Equipe Janayara
James Cordeiro|Cabo Eleitoral|750|750|Equipe Janayara
James Matias|Cabo Eleitoral|750|750|Equipe Janayara
Sônia Maria|Cabo Eleitoral|750|750|Equipe Janayara
Sarah Stefane|Cabo Eleitoral|750|750|Equipe Janayara
Maria da Solidade|Cabo Eleitoral|750|750|
Charliston Janieri|Cabo Eleitoral|750|750|
André Lima|Cabo Eleitoral|750|750|
Camila Aparecida de Araújo de Souza|Cabo Eleitoral|750|750|
Leandro Ribeiro de Lacerda|Cabo Eleitoral|750|750|
Karina Gonzaga de Souza|Cabo Eleitoral|750|750|
Édnei Gonzaga de Souza Araújo|Cabo Eleitoral|750|750|
Fabiana Berto Felix|Cabo Eleitoral|750|750|
Rivoneide Silva de Araújo|Cabo Eleitoral|750|750|
Ana Paula Candido|Cabo Eleitoral|750|750|
Pedro Rodrigues Reis|Cabo Eleitoral|750|750|
Gilmara Cândido|Cabo Eleitoral|750|750|
Anderson Miranda|Cabo Eleitoral|750|750|
Rebeca Melo Martins|Cabo Eleitoral|750|750|
Guiomar da Silva Nascimento|Cabo Eleitoral|750|750|
Giovanna Brizola Casseli Costa Pinto|Cabo Eleitoral|750|750|
Ana Clara Cândido de Oliveira|Cabo Eleitoral|750|750|
Lara Geovana Cândido Cardoso|Cabo Eleitoral|750|750|
Leandro de Oliveira Araújo|Coordenador|1500|1500|
Herimar Nazario da Costa|Coordenador|2250|2250|
Janayara Lima|Coordenador|2000|2000|
Joāo Vitor Dias Naves|Cabo Eleitoral|750|750|
Gabriel Rosa de Azevedo|Cabo Eleitoral|750|750|
Andrielle Rosa Gomes|Cabo Eleitoral|750|750|
Lêda da Silva Reis|Coordenador|2250|2250|
`;

export function normalizeFinanceName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export const initialFinanceContractors: Array<Omit<FinanceContractor, 'id'>> =
  rawRoster
    .trim()
    .split('\n')
    .map((line) => {
      const [name, role, first, second, notes] = line.split('|');
      const firstValue = Number(first);
      const secondValue = Number(second);
      return {
        normalizedName: normalizeFinanceName(name),
        name,
        partyType: 'PF' as const,
        role: role as FinanceContractor['role'],
        firstDue: '2026-09-16',
        firstValue,
        firstPaid: [
          'Hiomone',
          'Leandro de Oliveira Araújo',
          'Mariana Pereira Da Costa',
          'Andrielle Rosa Gomes',
        ].includes(name),
        secondDue: '2026-10-03',
        secondValue,
        secondPaid: false,
        totalValue: firstValue + secondValue,
        source: 'spreadsheet_2026' as const,
        notes,
      };
    });
