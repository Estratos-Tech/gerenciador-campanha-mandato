import { electionPeriod, electionUf, stateElectionQuestion, stateNames, type StateElection } from './whatsapp-election';

const base = 'https://resultados.tse.jus.br/oficial/ele2026';
const panel = 'https://gerenciador-campanha-mandato.web.app';
const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const count = (value: number) => value.toLocaleString('pt-BR');

export type VoteCandidate = { number: string; sequence: string; name: string; legalName: string; votes: number; party: string; percent: number | null; status: string };
type Candidate = VoteCandidate;
type Location = { name: string; votes: number };
type OriginQuery = { office: number; uf: string; year: number; turn: number; personal: boolean; nameQuery?: string; number?: string; sequence?: string };
type Tenant = { tseOfficeCode?: number | string; tseUf?: string; tseCandidateNumber?: number | string; tseCandidateSequence?: string };

export function asksVoteOrigin(question: string) {
  const text = normalized(question);
  return /\b(?:municipios?|cidades?|ras?|regioes? administrativas?|por local|origem|de onde)\b/.test(text)
    && /\b(?:votos?|votacao|votad[oa]s?|veio|vieram)\b/.test(text);
}

export function personalVoteOriginFollowUp(question: string, previousPersonal: boolean, previousTerritory: boolean) {
  const text = normalized(question);
  const personal = /\b(?:meus? votos?|minha votacao|meu resultado)\b/.test(text);
  const named = /\bvotos?\s+(?:do|da|de)\s+(?!(?:primeiro|segundo|cada|municipio|cidade|turno|2026)\b)[a-z]/.test(text);
  if (named && !personal) return false;
  return previousPersonal && (asksVoteOrigin(question) || (previousTerritory && personal));
}

function officialRace(office: number, turn: number, uf: string, city?: string) {
  const election = office === 1 ? (turn === 1 ? '6257' : '6258') : (turn === 1 ? '6259' : '6260');
  const scope = office === 1 && !city && uf === 'br' ? 'br' : uf;
  const code = city || scope;
  const url = `${base}/${election}/dados/${scope}/${scope}${city || ''}-c${String(office).padStart(4, '0')}-e${election.padStart(6, '0')}-u.json`;
  return { election, code, url };
}

export async function readRace(office: number, turn: number, uf: string, fetchJson: (url: string) => Promise<any>, city?: string) {
  const race = officialRace(office, turn, uf, city);
  const data = await fetchJson(race.url);
  const cargo = data.carg?.find((row: any) => Number(row.cd) === office);
  if (String(data.ele) !== race.election || Number(data.t) !== turn || String(data.cdabr).toLowerCase() !== race.code || !Array.isArray(cargo?.agr)) {
    throw new Error('O TSE não retornou a apuração solicitada.');
  }
  const candidates: Candidate[] = cargo.agr.flatMap((alliance: any) => (alliance.par || []).flatMap((party: any) =>
    (party.cand || []).map((row: any) => ({
      number: String(row.n || ''), sequence: String(row.sqcand || ''), name: String(row.nmu || row.n || ''),
      legalName: String(row.nm || ''), party: String(party.sg || ''), status: String(row.st || ''),
      percent: typeof (row.pvapn ?? row.pvap) === 'string' && /^\d+(?:[.,]\d+)?$/.test(row.pvapn ?? row.pvap) ? Number(String(row.pvapn ?? row.pvap).replace(',', '.')) : null, votes: /^\d+$/.test(String(row.vap)) ? Number(row.vap) : NaN,
    }))));
  return { candidates, source: race.url, sourceUpdatedAt: [data.dg, data.hg].filter(Boolean).join(" ") || null };
}

function matchPublicCandidate(candidates: Candidate[], question: string, office: number) {
  const text = ` ${normalized(question)} `;
  const names = (candidate: Candidate) => [normalized(candidate.name), normalized(candidate.legalName)].filter(Boolean);
  const byName = candidates.flatMap((candidate) => {
    const score = Math.max(0, ...names(candidate).filter((name) => text.includes(` ${name} `)).map((name) => name.length));
    return score > 0 ? [{ candidate, score }] : [];
  });
  const strongest = Math.max(0, ...byName.map(({ score }) => score));
  if (strongest) return byName.filter(({ score }) => score === strongest).map(({ candidate }) => candidate);
  const exactNumber = question.match(/\b(?:numero|n[º°]|candidato)\s+(\d{2,5})\b/i)?.[1];
  if (exactNumber) return candidates.filter((candidate) => candidate.number === exactNumber);

  // Accept an unambiguous short name only after a candidate-name cue.
  const possible = /\bvotos?\s+(?:do|da|de)\s+([\p{L}][\p{L}\s'-]*)/iu.exec(question)?.[1];
  const cue = normalized(possible || '').split(' ').filter((part) =>
    part.length > 2 && !['dos', 'das', 'para', 'por', 'municipios', 'municipio', 'cidades', 'cidade', 'estado', 'candidato', 'candidata', 'presidente', 'governador', 'senador', 'deputado', 'federal', 'estadual'].includes(part));
  if (cue.length && office) {
    return candidates.filter((candidate) => names(candidate).some((name) => cue.every((part) => name.split(' ').includes(part))));
  }
  return [];
}

export async function voteOriginAnswer(
  question: string,
  options: { personal: boolean; tenant?: Tenant; prior?: StateElection; year?: number; turn?: number; publicCandidate?: string },
  request = fetch,
): Promise<{ body: string; candidate?: string; scope?: StateElection }> {
  const period = electionPeriod(question);
  const explicitUf = electionUf(question);
  const parsed = stateElectionQuestion(question, options.prior);
  const tenant = options.tenant || {};
  const president = /\bpresiden(?:te|cia|cial)\b/.test(normalized(question));
  const office = options.personal ? Number(tenant.tseOfficeCode) : president ? 1 : parsed?.office ?? options.prior?.office;
  const uf = options.personal && office !== 1 ? String(tenant.tseUf || '').toLowerCase() : explicitUf || parsed?.uf || options.prior?.uf;
  const year = period.year ?? options.year ?? parsed?.year ?? options.prior?.year ?? 2026;
  const turn = period.turn ?? options.turn ?? parsed?.turn ?? options.prior?.turn ?? 1;
  const reply = (body: string) => ({ body });
  if (year !== 2026) return reply(`A distribuição por município ou RA disponível no painel é a da eleição de 2026. Você pediu ${year}.`);
  if (options.personal && (!office || !tenant.tseCandidateNumber || (office !== 1 && !Object.hasOwn(stateNames, uf || '')))) {
    return reply('O candidato do gabinete precisa estar vinculado em Configurações para consultar Meu Resultado.');
  }
  if (!office || !uf || !Object.hasOwn(stateNames, uf)) {
    return reply(office === 1 ? 'De qual estado você quer detalhar os municípios da eleição presidencial?' : 'De qual candidato você quer ver a origem dos votos? Informe nome, cargo e estado. Para o candidato vinculado ao seu gabinete, diga “de quais municípios vieram meus votos?”.');
  }
  if (![1, 3, 5, 6, 7, 8].includes(office)) return reply('A distribuição desta consulta cobre os cargos das eleições gerais de 2026.');
  if (turn === 2 && ![1, 3].includes(office)) return reply('Essa disputa é decidida no primeiro turno.');
  if (uf === 'df' && turn === 2) return reply('O painel disponibiliza o cruzamento por RA do DF para o 1º turno. A distribuição do 2º turno ainda não está disponível.');

  const query: OriginQuery = {
    office, uf, year, turn, personal: options.personal,
    ...(options.personal ? { number: String(tenant.tseCandidateNumber), sequence: tenant.tseCandidateSequence } : { nameQuery: question }),
  };
  const deadline = AbortSignal.timeout(52_000);
  const fetchJson = async (url: string) => {
    const response = await request(url, { signal: AbortSignal.any([deadline, AbortSignal.timeout(7500)]) });
    if (!response.ok) throw new Error(`Fonte HTTP ${response.status}`);
    return response.json();
  };
  try {
    const race = await readRace(office, turn, office === 1 ? 'br' : uf, fetchJson);
    let matches = query.personal
      ? race.candidates.filter((item) => item.number === query.number && (!query.sequence || item.sequence === query.sequence))
      : matchPublicCandidate(race.candidates, query.nameQuery!, office);
    if (!query.personal && !matches.length && options.publicCandidate && /\b(?:os votos|a votacao|dele|dela)\b/.test(normalized(question))) {
      matches = matchPublicCandidate(race.candidates, options.publicCandidate, office);
    }
    if (matches.length !== 1) {
      if (matches.length > 1) return reply(`Encontrei mais de um candidato nesse recorte: ${matches.slice(0, 5).map((item) => `${item.name} (${item.number})`).join(', ')}. Informe o nome de urna completo ou o número.`);
      return reply(query.personal ? 'Não consegui confirmar o candidato vinculado na apuração desse turno.' : 'Não encontrei o candidato nessa disputa. Confira o nome de urna, o cargo, o estado e o turno.');
    }
    const candidate = matches[0];
    const heading = `*${candidate.name} · ${uf.toUpperCase()} · 2026 · ${turn}º turno*`;
    const scope = office === 1 ? undefined : { office: office as StateElection['office'], uf, year, turn, electedOnly: false };
    const origins = await readVoteOrigins(office, turn, uf, candidate, fetchJson, deadline);
    if (uf === 'df') return { body: render(heading, 'Regiões administrativas', origins.rows, 0, origins.total, origins.unmapped,
      `Fonte: TSE por seção, cruzamento por RA do painel · ${origins.sourceUpdatedAt || '1º turno'}`), candidate: candidate.name, scope };
    const rows = origins.rows, cities = { length: origins.total };
    return { body: render(heading, 'Municípios', rows, cities.length - rows.length, cities.length, 0,
      `Fonte: TSE · votos pelo local de votação. Lista completa no detalhe do candidato em Resultados Eleições 2026.\n${race.source}`), candidate: candidate.name, scope };
  } catch {
    return reply('Não consegui carregar a distribuição oficial dos votos agora. Tente novamente ou abra o detalhe do candidato no painel.');
  }
}

function render(heading: string, label: string, rows: Location[], missing: number, total: number, unmapped: number, source: string) {
  if (!rows.length) return `${heading}\nNão consegui confirmar votos por local neste recorte.\n${source}`;
  const ranked = rows.filter((row) => row.votes > 0).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'pt-BR'));
  const sum = rows.reduce((total, row) => total + row.votes, 0);
  const shown: string[] = [];
  let characters = heading.length + source.length + 460;
  for (const [index, row] of ranked.entries()) {
    const line = `${index + 1}. ${row.name} · ${count(row.votes)} votos`;
    characters += line.length + 1;
    if (characters > 3900) break;
    shown.push(line);
  }
  return [
    heading,
    `${label} · ${rows.length} de ${total} locais consultados · ${count(sum)} votos nos locais listados pela fonte.`,
    missing ? `Consulta parcial: ${missing} locais ficaram sem votação confirmada nesta consulta.` : '',
    unmapped ? `${count(unmapped)} votos do DF sem associação a uma RA.` : '',
    ...shown,
    !ranked.length ? 'Sem votos nos locais consultados.' : '',
    shown.length < ranked.length ? `Mostrando os ${shown.length} locais mais votados de ${ranked.length} com votos registrados.` : '',
    source,
  ].filter(Boolean).join('\n');
}

export async function readVoteOrigins(office: number, turn: number, uf: string, candidate: VoteCandidate,
  fetchJson: (url: string) => Promise<any>, deadline: AbortSignal) {
  if (uf === 'df' && turn !== 1) throw Error('Distribuição por RA disponível no primeiro turno.');
  if (uf === 'df') {
      const data = await fetchJson(`${panel}/data/tse-df-ra-2026.json`);
      const item = data.candidates?.[`${office}-${candidate.number}`];
      if (Number(data.turn) !== 1 || !Array.isArray(item?.regions) || normalized(String(item.candidateName || '')) !== normalized(candidate.name)
          && normalized(String(item.candidateName || '')) !== normalized(candidate.legalName)) {
        throw Error('Distribuição por RA não confirmada.');
      }
      const rows: Location[] = item.regions.filter((row: any) => typeof row.ra === 'string' && Number.isFinite(row.votes))
        .map((row: any) => ({ name: row.ra, votes: row.votes }));
      const unmapped = Number(item.unmappedVotes) || 0;
      return { rows, total: rows.length, unmapped, sourceUpdatedAt: data.generatedAt || null, source: `${panel}/data/tse-df-ra-2026.json` };
    }

    const config = await fetchJson(`${base}/6259/config/mun-e006259-cm.json`);
    const rawCities = config.abr?.find((item: any) => String(item.cd).toLowerCase() === uf)?.mu;
    if (!Array.isArray(rawCities) || !rawCities.length) throw new Error('Sem municípios no recorte.');
    const cities: { code: string; name: string }[] = rawCities.filter((city: any) => /^\d{5}$/.test(String(city.cd)) && typeof city.nm === 'string')
      .map((city: any) => ({ code: String(city.cd), name: city.nm }));
    if (!cities.length) throw new Error('Sem municípios válidos.');
    const rows: Location[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(cities.length, 16) }, async () => {
      while (!deadline.aborted && next < cities.length) {
        const city = cities[next++];
        try {
          const result = await readRace(office, turn, uf, fetchJson, city.code);
          const matching = result.candidates.filter((item) => item.number === candidate.number &&
            (!candidate.sequence || item.sequence === candidate.sequence));
          if (matching.length !== 1 || !Number.isFinite(matching[0].votes)) continue;
          rows.push({ name: city.name, votes: matching[0].votes });
        } catch { /* A failed municipality is reported as missing. */ }
      }
    }));

  return { rows, total: cities.length, unmapped: 0, sourceUpdatedAt: null, source: officialRace(office, turn, uf).url };
}
