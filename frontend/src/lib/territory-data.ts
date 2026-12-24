export const BRAZIL_STATES = [
  ["ac", "Acre"], ["al", "Alagoas"], ["ap", "Amapá"], ["am", "Amazonas"],
  ["ba", "Bahia"], ["ce", "Ceará"], ["df", "Distrito Federal"], ["es", "Espírito Santo"],
  ["go", "Goiás"], ["ma", "Maranhão"], ["mt", "Mato Grosso"], ["ms", "Mato Grosso do Sul"],
  ["mg", "Minas Gerais"], ["pa", "Pará"], ["pb", "Paraíba"], ["pr", "Paraná"],
  ["pe", "Pernambuco"], ["pi", "Piauí"], ["rj", "Rio de Janeiro"], ["rn", "Rio Grande do Norte"],
  ["rs", "Rio Grande do Sul"], ["ro", "Rondônia"], ["rr", "Roraima"], ["sc", "Santa Catarina"],
  ["sp", "São Paulo"], ["se", "Sergipe"], ["to", "Tocantins"],
] as const;

export const HISTORICAL_YEARS = Array.from({ length: 18 }, (_, index) => 2024 - index * 2).filter(year => year >= 1990);

export type TerritoryRepresentative = {
  id: string;
  name: string;
  office: string;
  party?: string;
  status?: string;
  uf?: string;
  url?: string;
  votes?: number;
  voteYear?: number;
  voteTurn?: number;
  voteType?: string;
  voteSource?: string;
  photoUrl?: string;
  photoYear?: number;
  photoTerritory?: string;
  year?: number;
};

export type TerritoryResult = {
  rows: TerritoryRepresentative[];
  warnings: string[];
  note: string;
  checkedAt?: string;
};

const files = new Map<string, Promise<unknown>>();
async function read(path: string): Promise<any> {
  if (!files.has(path)) {
    if (files.size >= 4) files.delete(files.keys().next().value!);
    const pending = fetch(`/data/mandate-history/${path}`)
      .then(async response => {
        if (!response.ok || !response.headers.get("content-type")?.includes("json"))
          throw Error("Acervo histórico indisponível. Tente novamente.");
        return response.json();
      })
      .catch(error => { if (files.get(path) === pending) files.delete(path); throw error; });
    files.set(path, pending);
  }
  return files.get(path);
}

export function prepareMunicipalityIndex() {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (document.hidden || connection?.saveData || ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")) return;
  // A speculative failure must allow the requested read to retry.
  void read("municipalities.json").catch(() => undefined);
}

export async function loadTerritoryHistory(year: number, uf: string, municipality?: string): Promise<TerritoryResult> {
  if (!HISTORICAL_YEARS.includes(year) || !["br", ...BRAZIL_STATES.map(([id]) => id)].includes(uf))
    throw Error("Ano ou UF inválidos.");
  const empty = (message: string): TerritoryResult => ({ rows: [], warnings: [message], note: `Eleição de ${year} · TSE` });
  if (year === 1992) return empty("O catálogo nacional de candidatos de 1992 não está disponível na fonte consultada.");
  const municipal = year % 4 === 0;
  if (municipal && !municipality) return empty(uf === "df"
    ? "O Distrito Federal não possui eleições para prefeito e vereador."
    : "Selecione um estado e município para consultar esta eleição municipal.");
  if (!municipal && municipality) return empty("Eleição geral: volte ao estado para consultar os eleitos.");
  let city: { uf: string; tse: number | string } | undefined;
  if (municipality) {
    const mapping = await read("municipalities.json");
    city = mapping[municipality];
    if (!city || city.uf !== uf) return empty("Não foi possível vincular este município ao código eleitoral do TSE.");
  }
  const data = await read(`${year}/${uf}.json`);
  const rows = data.rows
    .filter((row: any) => municipality ? row.municipalityTse === String(city!.tse).padStart(5, "0") : !row.municipalityTse)
    .map((row: any) => ({ ...row, url: data.source, photoUrl: year === 2024
      ? `https://resultados.tse.jus.br/oficial/ele2024/619/fotos/${uf}/${row.id}.jpeg` : "" }));
  const warnings = [...(data.warnings || [])];
  if (!rows.length) warnings.push("Nenhum eleito identificado neste recorte; a cobertura da fonte não comprova ausência de representantes.");
  return {
    rows,
    warnings,
    note: `Eleitos na eleição de ${year} · TSE (${data.generatedAt}). Resultado eleitoral não confirma exercício atual. Substituições e eleições suplementares podem não estar incluídas. Os limites municipais do mapa são atuais.`,
  };
}
