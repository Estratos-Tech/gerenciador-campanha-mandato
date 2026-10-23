export const TSE_BASE_URL = 'https://resultados.tse.jus.br/oficial';
export const TSE_CYCLE = 'ele2026';
export const TSE_FIRST_ROUND = '1';

export type TseOffice = {
  code: string;
  label: string;
  electionCode: '6257' | '6259';
};

export const TSE_OFFICES: TseOffice[] = [
  { code: '1', label: 'Presidente', electionCode: '6257' },
  { code: '3', label: 'Governador', electionCode: '6259' },
  { code: '5', label: 'Senador', electionCode: '6259' },
  { code: '6', label: 'Deputado Federal', electionCode: '6259' },
  { code: '7', label: 'Deputado Estadual', electionCode: '6259' },
  { code: '8', label: 'Deputado Distrital', electionCode: '6259' },
];

export const BRAZIL_STATES = [
  ['ac', 'Acre'], ['al', 'Alagoas'], ['ap', 'Amapá'], ['am', 'Amazonas'],
  ['ba', 'Bahia'], ['ce', 'Ceará'], ['df', 'Distrito Federal'], ['es', 'Espírito Santo'],
  ['go', 'Goiás'], ['ma', 'Maranhão'], ['mt', 'Mato Grosso'], ['ms', 'Mato Grosso do Sul'],
  ['mg', 'Minas Gerais'], ['pa', 'Pará'], ['pb', 'Paraíba'], ['pr', 'Paraná'],
  ['pe', 'Pernambuco'], ['pi', 'Piauí'], ['rj', 'Rio de Janeiro'], ['rn', 'Rio Grande do Norte'],
  ['rs', 'Rio Grande do Sul'], ['ro', 'Rondônia'], ['rr', 'Roraima'], ['sc', 'Santa Catarina'],
  ['sp', 'São Paulo'], ['se', 'Sergipe'], ['to', 'Tocantins'],
] as const;

export type TseMunicipality = {
  code: string;
  ibgeCode: string;
  name: string;
  uf: string;
};

export type TseCandidateResult = {
  number: string;
  sequence: string;
  name: string;
  ballotName: string;
  party: string;
  votes: number;
  percent: number;
  status?: string;
  elected: boolean;
};

export type TseResultPayload = {
  generatedAt: string;
  totalized: boolean;
  countingStarted: boolean;
  scopeType: 'br' | 'uf' | 'municipality';
  scopeCode: string;
  scopeName: string;
  candidates: TseCandidateResult[];
  statistics: {
    eligibleVoters: number;
    turnout: number;
    abstentions: number;
    blankVotes: number;
    nullVotes: number;
    validVotes: number;
  };
};

type RawObject = Record<string, any>;
const jsonCache = new Map<string, Promise<any>>();

async function fetchJson(url: string) {
  if (!jsonCache.has(url)) {
    jsonCache.set(url, fetch(url, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error(`O TSE respondeu com erro ${response.status}.`);
      return response.json();
    }).catch((error) => {
      jsonCache.delete(url);
      throw error;
    }));
  }
  return jsonCache.get(url)!;
}

function padded(value: string | number, size: number) {
  return String(value).padStart(size, '0');
}

function candidatesFrom(raw: RawObject): TseCandidateResult[] {
  const office = Array.isArray(raw?.carg) ? raw.carg[0] : undefined;
  const results: TseCandidateResult[] = [];
  for (const alliance of Array.isArray(office?.agr) ? office.agr : []) {
    for (const party of Array.isArray(alliance?.par) ? alliance.par : []) {
      const candidates = Array.isArray(party?.cand) ? party.cand : [];
      for (const candidate of candidates) {
        results.push({
          number: String(candidate?.n || ''),
          sequence: String(candidate?.sqcand || ''),
          name: String(candidate?.nm || ''),
          ballotName: String(candidate?.nmu || candidate?.nm || ''),
          party: String(party?.sg || alliance?.com || ''),
          votes: Number(candidate?.vap || 0),
          percent: Number(String(candidate?.pvapn ?? candidate?.pvap ?? '0').replace(',', '.')),
          status: candidate?.st ? String(candidate.st) : undefined,
          elected: String(candidate?.e || '').toLowerCase() === 's',
        });
      }
    }
  }
  return results.sort((a, b) => b.votes - a.votes || a.ballotName.localeCompare(b.ballotName, 'pt-BR'));
}

export async function loadMunicipalities(uf: string): Promise<TseMunicipality[]> {
  const raw = await fetchJson(`${TSE_BASE_URL}/${TSE_CYCLE}/6259/config/mun-e006259-cm.json`);
  const state = (raw?.abr || []).find((item: RawObject) => String(item?.cd).toLowerCase() === uf.toLowerCase());
  return (state?.mu || []).map((city: RawObject) => ({
    code: String(city.cd),
    ibgeCode: String(city.cdi || ''),
    name: String(city.nm),
    uf: uf.toLowerCase(),
  }));
}

export async function loadTseResult({
  office,
  uf,
  municipality,
  turn = 1,
}: {
  office: TseOffice;
  uf?: string;
  municipality?: TseMunicipality;
  turn?: 1 | 2;
}): Promise<TseResultPayload> {
  if(turn===2&&!['1','3'].includes(office.code))throw new Error('Este cargo não tem segundo turno.');
  const election = turn===2 ? (office.code==='1'?'6258':'6260') : office.electionCode;
  const officeCode = padded(office.code, 4);
  let segment = 'br/br';
  let scopeType: TseResultPayload['scopeType'] = 'br';
  let scopeCode = 'br';
  let scopeName = 'Brasil';
  if (municipality && uf) {
    segment = `${uf}/${uf}${municipality.code}`;
    scopeType = 'municipality';
    scopeCode = municipality.code;
    scopeName = `${municipality.name}/${uf.toUpperCase()}`;
  } else if (uf) {
    segment = `${uf}/${uf}`;
    scopeType = 'uf';
    scopeCode = uf;
    scopeName = BRAZIL_STATES.find(([code]) => code === uf)?.[1] || uf.toUpperCase();
  }
  const url = `${TSE_BASE_URL}/${TSE_CYCLE}/${election}/dados/${segment}-c${officeCode}-e${padded(election, 6)}-u.json`;
  const raw = await fetchJson(url);
  return {
    generatedAt: `${raw?.dg || ''} ${raw?.hg || ''}`.trim(),
    totalized: String(raw?.and || '').toLowerCase() === 'f',
    countingStarted: Number(raw?.s?.st || 0)>0 || String(raw?.and || '').toLowerCase()==='f',
    scopeType,
    scopeCode,
    scopeName,
    candidates: candidatesFrom(raw),
    statistics: {
      eligibleVoters: Number(raw?.e?.te || 0),
      turnout: Number(raw?.e?.c || 0),
      abstentions: Number(raw?.e?.a || 0),
      blankVotes: Number(raw?.v?.vb || 0),
      nullVotes: Number(raw?.v?.tvn || raw?.v?.vn || 0),
      validVotes: Number(raw?.v?.vv || 0),
    },
  };
}

export function officialResultUrl(turn:1|2=1) {
  if(turn===2)return 'https://resultados.tse.jus.br/oficial/app/index.html#/m/eleicao;e=e6258;uf=br;ufbu=br;mubu=br;tipo=1;turno=2';
  return 'https://resultados.tse.jus.br/oficial/app/index.html#/m/eleicao;e=e6257;uf=br;ufbu=br;mubu=br;tipo=1;turno=1';
}

export function candidatePhotoUrl({
  office,
  uf,
  sequence,
}: {
  office: TseOffice;
  uf: string;
  sequence: string;
}) {
  if (!sequence) return '';
  const scope = office.code === '1' || uf === 'br' ? 'br' : uf.toLowerCase();
  return `${TSE_BASE_URL}/${TSE_CYCLE}/${office.electionCode}/fotos/${scope}/${sequence}.jpeg`;
}

// A personal dashboard must never fall back to a different candidate.
export function linkedCandidate(candidates:TseCandidateResult[],number?:string,sequence?:string){
  if(!number)return undefined;
  return candidates.find(c=>c.number===number&&(!sequence||c.sequence===sequence));
}
