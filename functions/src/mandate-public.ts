import {contentQuery} from './mandate-content';
import { cachedWebNewsQuery } from './mandate-web-news-cache';
import photoElections from './data/mandate-photo-elections.json';
import elected2022 from './data/mandate-elected-2022.json';
import currentVotes from './data/mandate-votes-current.json';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { parliamentarianCatalog } from './parliamentarians';
import { requireLegacyMandatoBoundary } from './mandato-authorization';
import { isMandatoPlatformAdmin } from './mandato-access';
const photoCache = new Map<string, { until: number; data: any }>();
const cache = new Map<string, { until: number; data: any }>();
const pendingReads = new Map<string, Promise<any>>();
async function read(url: string) {
  const c = cache.get(url);
  if (c && c.until > Date.now()) return c.data;
  const pending = pendingReads.get(url);
  if (pending) return pending;
  const request = (async () => {
    const r = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Error(`A fonte oficial respondeu HTTP ${r.status}.`);
    const data = await r.json();
    if (cache.size >= 512) cache.delete(cache.keys().next().value!);
    cache.set(url, { until: Date.now() + 300000, data });
    return data;
  })();
  pendingReads.set(url, request);
  try { return await request; }
  finally { pendingReads.delete(url); }
}
const arr = (v: any): any[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const normalizedName = (value: unknown) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/gi, '')
    .toUpperCase();
function currentVoteFor(person: any) {
  const officeCode = String(person.officeCode || '');
  const matches = currentVotes.rows.filter(
    (vote) =>
      vote.uf === person.uf &&
      vote.officeCode === officeCode &&
      [vote.name, vote.fullName].some(
        (name) => normalizedName(name) === normalizedName(person.name),
      ),
  );
  const sameParty = matches.filter((vote) => vote.party === person.party);
  const selected = (sameParty.length ? sameParty : matches).sort(
    (a, b) => b.year - a.year,
  )[0];
  return selected
    ? {
        votes: selected.votes,
        voteYear: selected.year,
        voteTurn: selected.turn,
        voteType: selected.voteType,
        voteSource: selected.voteSource,
      }
    : {};
}
export function senateSessions(raw: any) {
  return arr(raw.AgendaPlenario?.Sessoes?.Sessao).map((s) => ({
    id: String(s.CodigoSessao),
    title: String(s.TipoSessao || 'Sessão do Senado').trim(),
    start: `${s.Data}T${s.Hora || '00:00'}`,
    place: s.LocalSessao || '',
    status: s.SituacaoSessao || '',
    url: 'https://www25.senado.leg.br/web/atividade/sessao-plenaria',
    source: 'Senado — Plenário',
  }));
}
export function senateMeetings(raw: any) {
  return arr(raw.AgendaReuniao?.reunioes?.reuniao)
    .filter(
      (r) =>
        String(r.secreta) !== 'true' && String(r.isExibirNoPortal) !== 'false',
    )
    .map((r) => ({
      id: `comissao-${r.codigo}`,
      title: `${r.colegiadoCriador?.sigla || ''} · ${r.titulo || r.descricao || 'Reunião'}`,
      start: r.dataInicio || '',
      place: r.local || '',
      status: r.situacao || '',
      url:
        r.urlUltimaPautaSimplesPublicada ||
        'https://legis.senado.leg.br/atividade/comissoes/',
      source: 'Senado — Comissões',
    }));
}
function brazilianDateTime(value: unknown) {
  const match = String(value || '').match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  return match
    ? `${match[3]}-${match[2]}-${match[1]}T${match[4] || '00'}:${match[5] || '00'}`
    : '';
}
type StfAgendaRow = {
  id: string;
  title: string;
  start: string;
  place: string;
  status: string;
  detail: string;
  relator: string;
  ministerView: string;
  url: string;
  source: string;
};
export function stfSessions(raw: any): StfAgendaRow[] {
  return arr(raw?.colegiados).flatMap((colegiado) =>
    arr(colegiado?.sessoes).flatMap((sessao) => {
      const start = brazilianDateTime(sessao?.dataInicio || raw?.data);
      const incidents = arr(sessao?.incidentes);
      if (!incidents.length)
        return [{
          id: `stf-${sessao?.id || `${raw?.data}-${colegiado?.codigo}`}`,
          title: sessao?.observacao || `Sessão do ${colegiado?.descricao || 'STF'}`,
          start,
          place: colegiado?.descricao || 'Supremo Tribunal Federal',
          status: 'Sessão publicada',
          detail: '',
          relator: '',
          ministerView: '',
          url: 'https://portal.stf.jus.br/pauta/pesquisarCalendario.asp?aba=processo',
          source: 'STF — Pauta de julgamentos',
        }];
      return incidents.map((incident, index) => ({
        id: `stf-${sessao?.id || raw?.data}-${incident?.idInformacaoPautaProcesso || index}`,
        title: [incident?.classe, incident?.numero, incident?.cadeia]
          .filter(Boolean)
          .join(' · '),
        start,
        place: colegiado?.descricao || 'Supremo Tribunal Federal',
        status: incident?.situacaoProcessoSessao || 'Na pauta',
        detail: incident?.resumoTema || sessao?.observacao || '',
        relator: incident?.relator || '',
        ministerView: incident?.ministroVista || '',
        url:
          incident?.classe && incident?.numero
            ? `https://portal.stf.jus.br/processos/listarProcessos.asp?classe=${encodeURIComponent(incident.classe)}&numeroProcesso=${encodeURIComponent(incident.numero)}`
            : 'https://portal.stf.jus.br/pauta/pesquisarCalendario.asp?aba=processo',
        source: 'STF — Pauta de julgamentos',
      }));
    }),
  );
}
export function electedRows(
  raw: any,
  office: string,
  year: number,
  url: string,
  photoElection?: string,
) {
  const uf = url.match(/\/dados\/([a-z]{2})\//)?.[1];
  const photo = (id: unknown) =>
    uf && /^\d+$/.test(String(id))
      ? `https://resultados.tse.jus.br/oficial/ele${year}/${photoElection || (year === 2024 ? '619' : office === 'Presidente' ? '6257' : '6259')}/fotos/${uf}/${id}.jpeg`
      : '';
  const vote = (candidate: any, type: 'nominal' | 'ticket' = 'nominal') => ({
    votes: Number(candidate.vap || 0),
    votePercent: Number(
      String(candidate.pvapn ?? candidate.pvap ?? '0').replace(',', '.'),
    ),
    voteYear: year,
    voteTurn: Number(raw.t || 1),
    voteType: type,
    voteSource: url,
  });
  return arr(raw.carg).flatMap((c) =>
    arr(c.agr).flatMap((a) =>
      arr(a.par).flatMap((p) =>
        arr(p.cand)
          .filter((v) => v.e === 's' && (!v.st || /^eleit/i.test(String(v.st))))
          .flatMap((v) => [
            {
              id: String(v.sqcand),
              name: v.nmu || v.nm,
              party: p.sg,
              office,
              status: `Eleito em ${year}`,
              url,
              photoUrl: photo(v.sqcand),
              photoYear: year,
              photoTerritory:
                url.match(/\/dados\/[a-z]{2}\/[a-z]{2}(\d{5})-/)?.[1] || uf,
              ...vote(v),
            },
            ...(['Prefeito', 'Governador', 'Presidente'].includes(office)
              ? arr(v.vs).map((w) => ({
                  id: String(w.sqcand),
                  name: w.nmu || w.nm,
                  party: w.sgp || '',
                  office: `Vice-${office.toLowerCase()}`,
                  status: `Eleito em ${year}`,
                  url,
                  photoUrl: photo(w.sqcand),
                  photoYear: year,
                  photoTerritory:
                    url.match(/\/dados\/[a-z]{2}\/[a-z]{2}(\d{5})-/)?.[1] || uf,
                  ...vote(v, 'ticket'),
                }))
              : []),
          ]),
      ),
    ),
  );
}
export const mandatePublicData = onCall(
  {
    region: 'southamerica-east1',
    cors: true,
    // Domain Restricted Sharing: Cloud Run uses invokerIamDisabled;
    // Firebase Auth and the registered-user check below remain mandatory.
    invoker: 'private',
    serviceAccount:
      'firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com',
    timeoutSeconds: 120,
    memory: '512MiB',
  },
  async (request) => {
    if (!request.auth)
      throw new HttpsError('unauthenticated', 'Entre no sistema.');
    const user = await getFirestore()
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (!user.exists)
      throw new HttpsError('permission-denied', 'Acesso não cadastrado.');
    const data = { ...(request.data || {}) };
    if (data.action === 'politicians' || data.action === 'photo')
      return handleMandateTerritoryPublic(getFirestore(), request.auth.uid, user.data()?.tenantId, data);
    if (['proposalCandidates', 'proposalDocument', 'proposalCities'].includes(data.action))
      await requireLegacyMandatoBoundary(getFirestore(), request.auth.uid, user.data()?.tenantId);
    if (data.action === 'webNews') {
      const profile = user.data()!;
      const tenantId = data.tenantId ?? profile.tenantId;
      if (typeof tenantId !== 'string' || !/^[\w-]{1,100}$/.test(tenantId) ||
          profile.active !== true || profile.role !== 'admin' || profile.accessScope === 'territory_agenda' ||
          (!isMandatoPlatformAdmin(profile) && profile.tenantId !== tenantId))
        throw new HttpsError('permission-denied', 'Cliente não autorizado.');
      const tenant = (await getFirestore().collection('tenants').doc(tenantId).get()).data();
      if (tenant?.status !== 'active' || tenant.systemMode !== 'mandate')
        throw new HttpsError('failed-precondition', 'Disponível para clientes ativos no modo Mandato.');
      if (!tenant.parliamentarian?.name)
        throw new HttpsError('failed-precondition', 'Selecione o parlamentar no cadastro do cliente.');
      return cachedWebNewsQuery({ tenantId, start: data.start, end: data.end, identity: tenant.parliamentarian });
    }
    if (data.action === 'communication') {
      const profile = user.data()!;
      const tenantId = String(data.tenantId || profile.tenantId || '');
      if (
        !/^[\w-]{1,100}$/.test(tenantId) ||
        !profile.active ||
        profile.tenantId !== tenantId
      )
        throw new HttpsError('permission-denied', 'Cliente não autorizado.');
      const tenant = (await getFirestore().collection('tenants').doc(tenantId).get()).data();
      if (!tenant?.parliamentarian?.name) throw new HttpsError('failed-precondition', 'Selecione o parlamentar no cadastro do cliente.');
      data.name = tenant.parliamentarian.name;
      data.identity = tenant.parliamentarian;
    }
    return queryMandatePublicData(data);
  },
);
/** Preserve the legacy endpoint while fencing C02 territory reads on both sides of an external query. */
export async function handleMandateTerritoryPublic(
  db: Firestore,
  uid: string,
  tenantId: string | undefined,
  data: Record<string, unknown>,
  query: (input: Record<string, unknown>) => Promise<unknown> = queryMandatePublicData,
) {
  await requireLegacyMandatoBoundary(db, uid, tenantId, 'politica.territorio.read');
  const result = await query(data);
  await requireLegacyMandatoBoundary(db, uid, tenantId, 'politica.territorio.read');
  return result;
}
export async function queryMandatePublicData(data: any) {
  const { action, source, date, uf, municipality, period } = data;
  try {
    if (['communication','votes','laws','proposalCandidates','proposalDocument','proposalCities'].includes(action)) return await contentQuery(data);
    if (action === 'photo') {
      const { id, year } = data;
      if (
        !/^\d{1,18}$/.test(String(id)) ||
        !/^[a-z]{2}$/.test(uf || '') ||
        !photoElections.some((e) => e.year === year)
      )
        throw new HttpsError(
          'invalid-argument',
          'Identificador de foto inválido.',
        );
      const territory = String(data.territory || uf).toUpperCase();
      if (!/^(?:[A-Z]{2}|\d{5})$/.test(territory))
        throw new HttpsError(
          'invalid-argument',
          'Território de foto inválido.',
        );
      const elections = photoElections
        .filter((e) => e.year === year)
        .sort(
          (a, b) =>
            Number(b.name.endsWith(' - AP') && uf === 'ap') -
            Number(a.name.endsWith(' - AP') && uf === 'ap'),
        );
      const key = `photo:${year}:${territory}:${id}`;
      const cached = photoCache.get(key);
      if (cached && cached.until > Date.now()) return cached.data;
      let response: Response | undefined;
      for (const election of elections) {
        const candidate = await fetch(
          `https://divulgacandcontas.tse.jus.br/divulga/rest/arquivo/img/${election.id}/${id}/${territory}`,
          {
            headers: {
              Referer: 'https://divulgacandcontas.tse.jus.br/',
              'User-Agent': 'Mozilla/5.0',
            },
            signal: AbortSignal.timeout(15000),
          },
        );
        if (
          candidate.ok &&
          candidate.headers.get('content-type')?.startsWith('image/')
        ) {
          response = candidate;
          break;
        }
        if (candidate.status >= 500 || candidate.status === 429)
          throw new HttpsError(
            'unavailable',
            'Fonte de fotos temporariamente indisponível.',
          );
      }
      if (!response)
        throw new HttpsError('not-found', 'Foto não disponibilizada pelo TSE.');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 1500000)
        throw new HttpsError(
          'resource-exhausted',
          'Foto excede o limite de tamanho.',
        );
      const result = {
        photoUrl: `data:${response.headers.get('content-type')};base64,${bytes.toString('base64')}`,
      };
      if (photoCache.size >= 64)
        photoCache.delete(photoCache.keys().next().value!);
      photoCache.set(key, { until: Date.now() + 3600000, data: result });
      return result;
    }
    if (action === 'agenda' && data.days === 7) {
      const start = new Date(date+'T12:00:00Z');
      if(!Number.isFinite(start.getTime()))throw new HttpsError('invalid-argument','Data inválida.');
      const results:any[]=[];
      for(let i=0;i<7;i+=3){
        const chunk=await Promise.allSettled(Array.from({length:Math.min(3,7-i)},(_,j)=>queryMandatePublicData({...data,days:1,date:new Date(start.getTime()+(i+j)*86400000).toISOString().slice(0,10)})));
        results.push(...chunk);
      }
      if(results.every(r=>r.status==='rejected'))throw new HttpsError('unavailable','Agenda indisponível.');
      return {rows:results.flatMap(r=>r.status==='fulfilled'?r.value.rows:[]),scope:'Agenda oficial para os 7 dias a partir da data selecionada',warnings:results.flatMap((r,i)=>r.status==='rejected'?[`Consulta do dia ${i+1} indisponível.`]:r.value.warnings||[]),checkedAt:new Date().toISOString()};
    }
    if (action === 'agenda') {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date ||
        !['camara', 'senado', 'stf'].includes(source)
      )
        throw new HttpsError(
          'invalid-argument',
          'Selecione uma data e fonte válidas.',
        );
      if (source === 'stf') {
        const formatted = date.split('-').reverse().join('/');
        const raw = await read(
          `https://portal.stf.jus.br/pauta/services/calendario-service.asp?dados=sessao-presencial&data=${encodeURIComponent(formatted)}`,
        );
        return {
          rows: stfSessions(raw).sort((a, b) => a.start.localeCompare(b.start)),
          scope: 'Pauta oficial de julgamentos presenciais do STF',
          checkedAt: new Date().toISOString(),
        };
      }
      if (source === 'senado') {
        const day = date.replaceAll('-', '');
        const results = await Promise.allSettled([
          read(
            `https://legis.senado.leg.br/dadosabertos/plenario/agenda/dia/${day}.json`,
          ),
          read(
            `https://legis.senado.leg.br/dadosabertos/comissao/agenda/${day}.json`,
          ),
        ]);
        if (results.every((r) => r.status === 'rejected'))
          throw Error('Agenda do Senado indisponível.');
        const rows = results
          .flatMap((r, i) =>
            r.status === 'fulfilled'
              ? i === 0
                ? senateSessions(r.value)
                : senateMeetings(r.value)
              : [],
          )
          .sort((a, b) => a.start.localeCompare(b.start));
        return {
          rows,
          scope: 'Plenário e comissões do Senado e Congresso',
          warnings: results.flatMap((r, i) =>
            r.status === 'rejected'
              ? [
                  `${i === 0 ? 'Plenário' : 'Comissões'} indisponível; agenda parcial.`,
                ]
              : [],
          ),
          checkedAt: new Date().toISOString(),
        };
      }
      let rows: any[] = [];
      for (let page = 1; page <= 20; page++) {
        const r = await read(
          `https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=${date}&dataFim=${date}&itens=100&pagina=${page}`,
        );
        rows.push(
          ...arr(r.dados).map((e) => ({
            id: String(e.id),
            title: e.descricao || e.descricaoTipo,
            start: e.dataHoraInicio,
            place: e.localCamara?.nome || e.localExterno || '',
            status: e.situacao,
            url: `https://www.camara.leg.br/evento-legislativo/${e.id}`,
            source: 'Câmara dos Deputados',
          })),
        );
        if (!r.links?.some((l: any) => l.rel === 'next'))
          return {
            rows,
            scope: 'Agenda pública da Câmara',
            checkedAt: new Date().toISOString(),
          };
      }
      throw Error('A agenda ultrapassou o limite de consulta. Refine a data.');
    }
    if (action === 'politicians') {
      if (
        !/^(br|ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)$/.test(
          uf || '',
        )
      )
        throw new HttpsError('invalid-argument', 'UF inválida.');
      const rows: any[] = [];
      const warnings: string[] = [];
      if (municipality) {
        if (uf === 'df' || !/^\d{7}$/.test(municipality))
          throw new HttpsError('invalid-argument', 'Município inválido.');
        const config = await read(
          'https://resultados.tse.jus.br/oficial/ele2024/619/config/mun-e000619-cm.json',
        );
        const city = arr(config.abr)
          .find((s) => s.cd === uf)
          ?.mu?.find((m: any) => m.cdi === municipality);
        if (!city)
          throw Error('Município não encontrado no catálogo eleitoral.');
        for (const [code, label] of [
          ['11', 'Prefeito'],
          ['13', 'Vereador'],
        ]) {
          const base = (e: string) =>
            `https://resultados.tse.jus.br/oficial/ele2024/${e}/dados/${uf}/${uf}${city.cd}-c${code.padStart(4, '0')}-e${e.padStart(6, '0')}-u.json`;
          try {
            let url = base('619'),
              raw = await read(url);
            if (code === '11' && !electedRows(raw, label, 2024, url).length) {
              url = base('620');
              raw = await read(url);
            }
            rows.push(...electedRows(raw, label, 2024, url));
          } catch {
            warnings.push(
              `Não foi possível consultar ${label.toLowerCase()} no TSE.`,
            );
          }
        }
        return {
          rows,
          warnings,
          note: 'Eleitos em 2024 segundo o TSE. Suplências, afastamentos e eleições suplementares podem alterar quem exerce o cargo.',
          checkedAt: new Date().toISOString(),
        };
      }
      if (!period || period === 'current')
        for (const src of ['camara', 'senado'])
          try {
            const r = await parliamentarianCatalog(src);
            rows.push(
              ...r.rows
                .filter((p) => p.uf === uf)
                .map((p) => ({
                  ...p,
                  office: src === 'camara' ? 'Deputado federal' : 'Senador',
                  url: p.officialUrl,
                  ...currentVoteFor(p),
                })),
            );
          } catch {
            warnings.push(`Catálogo do ${src} indisponível.`);
          }
      if (!period || period === 'current') {
        rows.push(...elected2022.rows.filter((p) => p.uf === uf));
        return {
          rows,
          warnings,
          note: `Câmara e Senado: em exercício. Governo e assembleia: eleitos em 2022 para 2023–2026 (TSE, ${elected2022.generatedAt}). Afastamentos e substituições não estão incluídos nessa base eleitoral.`,
          checkedAt: new Date().toISOString(),
        };
      }
      const year = Number(period);
      if (!Number.isInteger(year) || year < 2026 || year % 4 !== 2 || year > new Date().getFullYear())
        throw new HttpsError('invalid-argument', 'Ano de eleição geral inválido.');
      const catalog = await read('https://resultados.tse.jus.br/oficial/comum/config/ele-c.json');
      const election = arr(catalog.pl).find((p) => p.c === `ele${year}`);
      const offices = uf === 'br'
        ? [['1', 'Presidente']]
        : [['3', 'Governador'], ['5', 'Senador'], ['6', 'Deputado federal'],
           [uf === 'df' ? '8' : '7', uf === 'df' ? 'Deputado distrital' : 'Deputado estadual']];
      const results = await Promise.all(offices.map(async ([code, label]) => {
        const selected = arr(election?.e).find((e) => String(e.t) === '1' &&
          arr(e.abr).some((a) => arr(a.cp).some((c) => String(c.cd) === code)));
        if (!selected || !/^\d+$/.test(String(selected.cd)))
          return { rows: [], warning: `${label}: eleição de ${year} ainda não disponível no catálogo do TSE.` };
        const urlFor = (id: string) => `https://resultados.tse.jus.br/oficial/ele${year}/${id}/dados/${uf}/${uf}-c${code.padStart(4, '0')}-e${id.padStart(6, '0')}-u.json`;
        try {
          let url = urlFor(String(selected.cd));
          let raw = await read(url);
          let elected = electedRows(raw, label, year, url, String(selected.cd));
          if (!elected.length && ['1', '3'].includes(code) && /^\d+$/.test(String(selected.cdt2))) {
            url = urlFor(String(selected.cdt2));
            try { raw = await read(url); elected = electedRows(raw, label, year, url, String(selected.cd)); }
            catch { return { rows: [], warning: `${label}: resultado do segundo turno de ${year} ainda indisponível.` }; }
          }
          return { rows: elected, warning: elected.length ? '' : `${label}: nenhum eleito definido pela fonte de ${year} neste recorte.` };
        } catch (e) {
          return { rows: [], warning: `${label}: resultado eleitoral indisponível. ${e instanceof Error ? e.message : ''}` };
        }
      }));
      for (const result of results) {
        rows.push(...result.rows);
        if (result.warning) warnings.push(result.warning);
      }
      return {
        rows, warnings,
        note: `Eleitos nas eleições gerais de ${year} · TSE. Inclui o segundo turno quando o cargo não foi definido no primeiro. Resultado eleitoral não confirma exercício atual do cargo.`,
        checkedAt: new Date().toISOString(),
      };
    }
    throw new HttpsError('invalid-argument', 'Consulta inválida.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError(
      'unavailable',
      e instanceof Error ? e.message : 'Fonte indisponível.',
    );
  }
}
