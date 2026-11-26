// Manual read-only audit of public official sources. No Firebase or mail transport.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  from: { type: 'string' }, sources: { type: 'string', default: 'dou,executivo-df,executivo-sp' },
  cycles: { type: 'string', default: '2' },
} });
const startedAt = new Date().toISOString();
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const through = dayFormat.format(new Date(startedAt));
const from = values.from;
const fromTime = Date.parse(`${from}T00:00:00-03:00`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !Number.isFinite(fromTime) ||
    dayFormat.format(new Date(fromTime)) !== from || from > through ||
    Date.parse(`${through}T00:00:00-03:00`) - fromTime > 31 * 86400000) {
  throw new Error('Use --from=AAAA-MM-DD, até 31 dias antes da data atual de São Paulo.');
}
const cycles = Number(values.cycles);
if (!/^[1-3]$/.test(values.cycles)) throw new Error('Use --cycles=1, 2 ou 3.');
const ufs = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const req = createRequire(new URL('../functions/package.json', import.meta.url));
const { buildLegislativeSources } = req('./lib/legislative-monitor-sources');
const { matchExpressions, occurrenceIdFor } = req('./lib/legislative-monitor-core');
const registry = new Map(buildLegislativeSources(ufs).sources.map(source => [source.id, source]));
const selected = values.sources === 'all' ? [...registry.keys()] : [...new Set(values.sources.split(',').map(id => id.trim()))];
if (!selected.length || selected.some(id => !registry.has(id))) throw new Error('Fontes inválidas; use IDs do registro ou --sources=all.');

// Even an accidental URL from an adapter cannot reach Firebase, Gmail or metadata servers.
const nativeFetch = globalThis.fetch;
const deadline = Date.now() + 20 * 60 * 1000;
let requests = 0;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname) ||
      !['GET', 'HEAD', 'POST'].includes((init.method || 'GET').toUpperCase())) {
    throw new Error('A auditoria permite somente consultas HTTPS a fontes oficiais gov.br/leg.br.');
  }
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Orçamento global encerrado; cobertura continua parcial.');
  requests++;
  const signals = [AbortSignal.timeout(Math.min(remaining, 120000))];
  if (init.signal) signals.push(init.signal);
  return nativeFetch(input, { ...init, redirect: 'error', signal: AbortSignal.any(signals) });
};

const terms = ['saúde mental', 'orçamento', 'SUS', 'crédito suplementar'];
const sha = value => createHash('sha256').update(value).digest('hex');
const reports = [];
try {
  for (const sourceId of selected) {
    const distinct = new Map();
    let state = { baselineAt: new Date(fromTime - 1).toISOString() };
    const rounds = [];
    for (let cycle = 1; cycle <= cycles && Date.now() < deadline; cycle++) {
      let response;
      try { response = await registry.get(sourceId).collect({ state, now: new Date().toISOString(), cursor: state.cursor }); }
      catch { response = { status: 'error', events: [], error: 'Consulta não concluída.' }; }
      let undated = 0;
      for (const event of response.events) {
        const day = event.occurredOn || (event.occurredAt && dayFormat.format(new Date(event.occurredAt)));
        if (!day) { undated++; continue; }
        if (day < from || day > through) continue;
        const id = occurrenceIdFor({ sourceId, subjectId: event.subjectId, sourceEventId: event.sourceEventId });
        const matches = distinct.get(id) || new Set();
        for (const term of matchExpressions(terms, [event.title, event.summary, event.body, event.content])) matches.add(term);
        distinct.set(id, matches);
      }
      rounds.push({ cycle, status: response.status, returnedEvents: response.events.length,
        undatedEvents: undated, sourceDocuments: response.documents?.length || 0,
        hasCoverageWarning: !!response.warning, hasError: !!response.error,
        checkpointSha256: response.sourceCheckpoint ? sha(response.sourceCheckpoint) : null });
      if (response.status !== 'error') state = { ...state,
        ...(response.sourceCheckpoint !== undefined ? { sourceCheckpoint: response.sourceCheckpoint } : {}),
        ...(response.status === 'ok' && response.nextCursor !== undefined ? { cursor: response.nextCursor } : {}),
      };
      // Retained checkpoints, event identifiers and source bodies never leave this process.
      if (response.status === 'error') break;
    }
    reports.push({ sourceId, rounds, distinctEventsInPeriod: distinct.size,
      matchingEventsInPeriod: [...distinct.values()].filter(matches => matches.size).length,
      matchesByTerm: Object.fromEntries(terms.map(term => [term, [...distinct.values()].filter(matches => matches.has(term)).length])) });
  }
} finally {
  globalThis.fetch = nativeFetch;
}
const summary = { startedAt, finishedAt: new Date().toISOString(), from, through, timeZone: 'America/Sao_Paulo',
  mode: 'public-official-sources-read-only', requests, selectedSources: selected, reports,
  incompleteRun: reports.length !== selected.length || reports.some(report => report.rounds.length !== cycles || report.rounds.some(round => round.status !== 'ok')),
  coverageCertified: false, databaseAccess: false, emailsSent: false, rawBodiesExported: false,
  note: 'Contagens de observações; não certificam cobertura integral, cronologia de extras ou entrega de boletins.' };
const output = resolve('.local/monitor-fontes-reais/summary.json');
await mkdir(resolve('.local/monitor-fontes-reais'), { recursive: true });
await writeFile(output, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ output, requests, sources: reports.length, incompleteRun: summary.incompleteRun, coverageCertified: false }));
if (reports.length !== selected.length || reports.some(report => !report.rounds.length || report.rounds.some(round => round.status === 'error'))) process.exitCode = 1;
