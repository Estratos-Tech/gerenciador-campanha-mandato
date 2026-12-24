import { createHash } from 'node:crypto';
import { archiveMandateCandidate } from './tse-proposal-archive';

export type MyResultBinding = { year: 2018 | 2022 | 2026; office: number; uf: string; number: string; sequence: string };
export type ParliamentarianIdentity = { source: 'camara' | 'senado'; id: string; uf: string; name: string };
export type MyResultDefault = {
  binding: MyResultBinding;
  evidence: { version: 2; identityKey: string; bindingKey: string; identitySource: string; registrationSource: string; registrationUpdatedAt: string | null; checkedAt: string; unavailableYears?: number[] };
};
export const myResultYears = [2026, 2022, 2018].filter(year => year <= new Date().getFullYear());
export const electoralBindingKey = (binding: MyResultBinding) => createHash('sha256').update(JSON.stringify([binding.year, binding.office, binding.uf, binding.number, binding.sequence])).digest('hex');
export const parliamentarianKey = (identity: ParliamentarianIdentity) => createHash('sha256').update(JSON.stringify([identity.source, identity.id, identity.uf])).digest('hex');
export function hasCurrentMandateDefault(tenant: Record<string, any>, identity: ParliamentarianIdentity, binding: MyResultBinding | null, year?: number) {
  const evidence = (year && tenant.myResultElections?.[year]?.evidence) || tenant.myResultIdentityEvidence;
  const age = Date.now() - Date.parse(evidence?.checkedAt);
  return Boolean(binding && evidence?.version === 2 && evidence.identityKey === parliamentarianKey(identity) &&
    evidence.bindingKey === electoralBindingKey(binding) && age >= -300_000 && age < 86_400_000);
}
export function mandateDefaultFields(result: MyResultDefault, revision: number) {
  return { myResultBinding: result.binding, myResultIdentityEvidence: result.evidence, myResultRevision: revision,
    myResultElections: { [result.binding.year]: result },
    tseYear: result.binding.year, tseOfficeCode: String(result.binding.office), tseUf: result.binding.uf,
    tseCandidateNumber: result.binding.number, tseCandidateSequence: result.binding.sequence };
}
export function readParliamentarianIdentity(tenant: Record<string, any>): ParliamentarianIdentity | null {
  const p = tenant.parliamentarian;
  if (!p) return null;
  if (!['camara', 'senado'].includes(p.source) || !/^[1-9]\d{0,8}$/.test(String(p.id)) ||
      typeof p.uf !== 'string' || !/^[a-z]{2}$/i.test(p.uf) || typeof p.name !== 'string' || !p.name.trim()) throw Error('Identidade parlamentar incompleta.');
  return { source: p.source, id: String(p.id), uf: p.uf.toLowerCase(), name: p.name };
}

/** The browser never supplies the identity, election year, civil name or birth date. */
export async function resolveMandateDefault(
  identity: ParliamentarianIdentity,
  request: typeof fetch = fetch,
  selectedYear?: number,
  registration: typeof archiveMandateCandidate = archiveMandateCandidate,
): Promise<MyResultDefault | null> {
  const deadline = AbortSignal.timeout(45_000);
  const archiveRequest: typeof fetch = (url, init) => request(url, { ...init, signal: AbortSignal.any([deadline, ...(init?.signal ? [init.signal] : [])]) });
  const json = async (url: string) => {
    const response = await request(url, { signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]) });
    if (!response.ok) throw Error('Identidade oficial indisponível.');
    return response.json();
  };
  let legalName: string, birthDate: string, identitySource: string;
  if (identity.source === 'camara') {
    identitySource = `https://dadosabertos.camara.leg.br/api/v2/deputados/${identity.id}`;
    const p = (await json(identitySource)).dados;
    if (String(p?.id) !== identity.id || String(p?.ultimoStatus?.siglaUf || '').toLowerCase() !== identity.uf) throw Error('Identidade divergente.');
    legalName = p.nomeCivil;
    birthDate = p.dataNascimento;
  } else {
    identitySource = `https://legis.senado.leg.br/dadosabertos/senador/${identity.id}.json`;
    const [detail, roster] = await Promise.all([json(identitySource), json('https://legis.senado.leg.br/dadosabertos/senador/lista/atual.json')]);
    const p = detail.DetalheParlamentar?.Parlamentar;
    const members = roster.ListaParlamentarEmExercicio?.Parlamentares?.Parlamentar;
    if (!Array.isArray(members)) throw Error('Mandato indisponível.');
    const matches = members.filter((row: any) => String(row.IdentificacaoParlamentar?.CodigoParlamentar) === identity.id && String(row.Mandato?.UfParlamentar || '').toLowerCase() === identity.uf);
    if (String(p?.IdentificacaoParlamentar?.CodigoParlamentar) !== identity.id || matches.length !== 1) throw Error('Identidade divergente.');
    // A suplente does not inherit the titular's number or nominal vote total.
    if (matches[0].Mandato.DescricaoParticipacao !== 'Titular') return null;
    legalName = p.IdentificacaoParlamentar.NomeCompletoParlamentar;
    birthDate = p.DadosBasicosParlamentar?.DataNascimento;
  }
  if (selectedYear !== undefined && !myResultYears.includes(selectedYear) || typeof legalName !== 'string' || !legalName.trim() || typeof birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw Error('Identidade eleitoral não confirmada.');
  const unavailableYears: number[] = [];
  for (const year of selectedYear === undefined ? myResultYears : [selectedYear]) {
    let result;
    try { result = await registration({ year, uf: identity.uf, office: [5, 6], legalName, birthDate }, archiveRequest); }
    catch (error) { if (selectedYear !== undefined) throw error; unavailableYears.push(year); continue; }
    if (!result) continue;
    if (result.binding.year !== year || result.binding.uf !== identity.uf || ![5, 6].includes(result.binding.office)) throw Error('Cadastro eleitoral divergente.');
    return {
      binding: result.binding as MyResultBinding,
      evidence: { version: 2, identityKey: parliamentarianKey(identity), bindingKey: electoralBindingKey(result.binding as MyResultBinding), identitySource, registrationSource: result.source,
        registrationUpdatedAt: result.sourceUpdatedAt, checkedAt: new Date().toISOString(), unavailableYears },
    };
  }
  return null;
}

/** Historical elected-candidate projection produced from the official TSE archives. */
export async function readMandateHistoricalResult(binding: MyResultBinding, fetchJson: (url: string) => Promise<any>) {
  const url = `https://gerenciador-campanha-mandato.web.app/data/mandate-history/${binding.year}/${binding.uf}.json`;
  const data = await fetchJson(url);
  if (data.year !== binding.year || !Array.isArray(data.rows)) throw Error('Recorte histórico divergente.');
  const office = binding.office === 6 ? 'Deputado federal' : binding.office === 5 ? 'Senador' : '';
  const matches = data.rows.filter((row: any) => row.id === binding.sequence && row.year === binding.year && row.uf === binding.uf && row.office === office);
  if (matches.length !== 1) throw Error('Candidatura histórica não confirmada.');
  const row = matches[0];
  const source = `https://cdn.tse.jus.br/estatistica/sead/odsele/votacao_candidato_munzona/votacao_candidato_munzona_${binding.year}.zip`;
  if (row.voteYear !== binding.year || row.voteTurn !== 1 || row.voteType !== 'nominal' || row.voteSource !== source || !Number.isSafeInteger(row.votes) || row.votes < 0 || typeof row.name !== 'string' || !row.name.trim()) throw Error('Votação histórica não confirmada.');
  return { candidate: { name: row.name, legalName: '', number: binding.number, sequence: binding.sequence, party: String(row.party || ''), votes: row.votes, percent: null, status: String(row.status || '') },
    source, projectionSource: url, sourceUpdatedAt: data.generatedAt || null };
}
