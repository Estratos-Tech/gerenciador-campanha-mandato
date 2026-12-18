import type { MyResultBinding } from "./mandato-my-result-identity";
import { scanPublicTseCsv } from "./tse-proposal-archive";

/** Official valid-vote denominator for the same election, office, turn and UF. */
export function createHistoricalValidVoteAccumulator(binding: MyResultBinding, turn: number) {
  const zones = new Map<string, number>();
  let electionId: string | null = null;
  const accept = (row: Record<string, string>) => {
    if (Number(row.ANO_ELEICAO) !== binding.year || Number(row.NR_TURNO) !== turn ||
      row.SG_UF?.toLowerCase() !== binding.uf || Number(row.CD_CARGO) !== binding.office ||
      !/ORDIN[AÁ]RIA/i.test(row.NM_TIPO_ELEICAO || "") ||
      /EXTRA|SUPLEMENTAR/i.test(row.NM_TIPO_ELEICAO || "")) return;
    if (!/^\d+$/.test(row.CD_ELEICAO || "") || !/^\d+$/.test(row.CD_MUNICIPIO || "") ||
      !/^\d+$/.test(row.NR_ZONA || "") || !/^\d+$/.test(row.QT_TOTAL_VOTOS_VALIDOS || ""))
      throw Error("Total de votos válidos inválido.");
    if (electionId && electionId !== row.CD_ELEICAO) throw Error("Eleições divergentes no recorte.");
    electionId = row.CD_ELEICAO;
    const id = [row.CD_MUNICIPIO, row.NR_ZONA, row.ST_VOTO_EM_TRANSITO || ""].join(":");
    const votes = Number(row.QT_TOTAL_VOTOS_VALIDOS);
    if (!Number.isSafeInteger(votes)) throw Error("Total de votos válidos inválido.");
    if (zones.has(id)) {
      if (zones.get(id) !== votes) throw Error("Zona duplicada com total divergente.");
      throw Error("Zona duplicada no recorte.");
    }
    zones.set(id, votes);
  };
  const result = () => {
    if (!electionId || !zones.size) throw Error("Total de votos válidos indisponível.");
    const total = [...zones.values()].reduce((sum, votes) => sum + votes, 0);
    if (!Number.isSafeInteger(total) || total <= 0) throw Error("Total de votos válidos inválido.");
    return total;
  };
  return { accept, result };
}

export async function readHistoricalValidVotes(binding: MyResultBinding, turn: number, request: typeof fetch = fetch) {
  const source = `https://cdn.tse.jus.br/estatistica/sead/odsele/detalhe_votacao_munzona/detalhe_votacao_munzona_${binding.year}.zip`;
  const accumulator = createHistoricalValidVoteAccumulator(binding, turn);
  const evidence = await scanPublicTseCsv(source, `detalhe_votacao_munzona_${binding.year}_${binding.uf.toUpperCase()}.csv`, accumulator.accept, request);
  return { votes: accumulator.result(), ...evidence };
}

export function createHistoricalVoteAccumulator(
  binding: MyResultBinding,
  turn: number,
  expectedVotes: number,
) {
  const cities = new Map<string, { name: string; votes: number }>();
  const seen = new Map<string, number>();
  let updatedAt: string | null = null,
    matched = false;
  const accept = (row: Record<string, string>) => {
    if (
      Number(row.ANO_ELEICAO) !== binding.year ||
      Number(row.NR_TURNO) !== turn ||
      row.SG_UF?.toLowerCase() !== binding.uf ||
      Number(row.CD_CARGO) !== binding.office ||
      !/ORDIN[AÁ]RIA/i.test(row.NM_TIPO_ELEICAO || "") ||
      /EXTRA|SUPLEMENTAR/i.test(row.NM_TIPO_ELEICAO || "")
    )
      return;
    if (
      !/^\d{1,5}$/.test(row.CD_MUNICIPIO) ||
      !/^\d{1,4}$/.test(row.NR_ZONA) ||
      !row.NM_MUNICIPIO?.trim()
    )
      throw Error("Município ou zona inválidos.");
    const cityCode = row.CD_MUNICIPIO.padStart(5, "0");
    if (!cities.has(cityCode)) cities.set(cityCode, { name: row.NM_MUNICIPIO, votes: 0 });
    if (row.SQ_CANDIDATO !== binding.sequence || row.NR_CANDIDATO !== binding.number) return;
    if (!/^\d+$/.test(row.QT_VOTOS_NOMINAIS_VALIDOS)) throw Error("Votos válidos ausentes.");
    const votes = Number(row.QT_VOTOS_NOMINAIS_VALIDOS);
    if (!Number.isSafeInteger(votes)) throw Error("Votação inválida.");
    const id = JSON.stringify([
      row.CD_ELEICAO,
      cityCode,
      row.NR_ZONA,
      row.ST_VOTO_EM_TRANSITO,
      row.NM_TIPO_DESTINACAO_VOTOS,
    ]);
    if (seen.has(id)) {
      if (seen.get(id) !== votes) throw Error("Zona divergente.");
      return;
    }
    seen.set(id, votes);
    const city = cities.get(cityCode)!;
    city.votes += votes;
    if (!Number.isSafeInteger(city.votes)) throw Error("Total inválido.");
    matched = true;
    updatedAt = [row.DT_GERACAO, row.HH_GERACAO].filter(Boolean).join(" ") || null;
  };
  const result = () => {
    if (!matched || !cities.size) throw Error("Candidatura não confirmada no território.");
    const rows = [...cities.values()].sort(
      (a, b) => b.votes - a.votes || a.name.localeCompare(b.name, "pt-BR"),
    );
    const confirmedVotes = rows.reduce((sum, row) => sum + row.votes, 0);
    if (!Number.isSafeInteger(confirmedVotes)) throw Error("Total inválido.");
    return {
      state: confirmedVotes === expectedVotes ? "available" : "partial",
      rows,
      total: rows.length,
      confirmedVotes,
      unmapped: 0,
      sourceUpdatedAt: updatedAt,
      granularity: "municipality",
    };
  };
  return { accept, result };
}

export async function readHistoricalVoteOrigins(
  binding: MyResultBinding,
  turn: number,
  votes: number,
  request: typeof fetch = fetch,
) {
  // DF requires a year-specific section/RA crosswalk; never relabel Brasília as a RA.
  if (binding.uf === "df") throw Error("Cruzamento histórico de RAs indisponível.");
  const source = `https://cdn.tse.jus.br/estatistica/sead/odsele/votacao_candidato_munzona/votacao_candidato_munzona_${binding.year}.zip`;
  const accumulator = createHistoricalVoteAccumulator(binding, turn, votes);
  const evidence = await scanPublicTseCsv(
    source,
    `votacao_candidato_munzona_${binding.year}_${binding.uf.toUpperCase()}.csv`,
    accumulator.accept,
    request,
  );
  return { ...accumulator.result(), ...evidence };
}
