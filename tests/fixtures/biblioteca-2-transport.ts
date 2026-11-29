/** In-memory fixtures only. No Firebase SDK, fetch, messages or external writes. */
import { fixtureAmendment } from './biblioteca-2-data';
export const auth = { currentUser: { uid: 'biblioteca-2-fixture' } };
export const functions = {};
export const db = {};
export const useFunctionsEmulator = false;
const scenario = () => new URLSearchParams(location.search).get('scenario') || 'default';
const code = '202699990001';
const notes: { id: string; text: string; authorName: string; createdAt: string }[] = [];
let tracked = true;
let fields = { stage: 'queue', priority: 'normal', ownerLabel: '', nextReviewDate: null as string | null };
const metric = (amount: number | null, coverage = amount === null ? 'unavailable' : 'confirmed') => ({ amount, coverage, note: 'Valor demonstrativo do recorte. Etapas independentes.' });
const amendmentEvents = [{ id: 'b2-amendment', title: 'Atualização fictícia de emenda', read: false, createdAt: '2026-11-28T15:00:00Z', row: { amendment: code, source: 'siop', detail: 'Registro demonstrativo para revisão visual.', status: 'Em análise', rp: 'RP6', sourcePublishedAt: '2026-11-28' } }];
const publicationEvents = [{ id: 'b2-publication', source: 'camara', category: 'official', title: 'Publicação oficial fictícia', summary: 'Resumo demonstrativo, sem coleta externa.', relation: 'Identidade fictícia', evidence: 'Fonte demonstrativa', url: 'https://example.test/fixture', publishedAt: '2026-11-28T12:00:00Z', observedAt: '2026-11-28T15:00:00Z', read: false, baseline: false }];
let preferences = { emailOfficial: false, emailNews: false };
const currentPublications = () => scenario() === 'empty' ? [] : publicationEvents;
const currentAmendments = () => scenario() === 'empty' ? [] : amendmentEvents;
const mandateState = () => ({ unread: currentPublications().filter(event => !event.read).length, preferences, events: currentPublications(), emailDeliveries: [], sources: [{ source: 'camara', status: scenario() === 'partial' ? 'partial' : 'complete', baselineComplete: true, lastSuccessAt: '2026-11-28T15:00:00Z', message: 'Cobertura demonstrativa', warnings: [], unavailable: [] }] });
const amendmentState = () => ({ settings: { sourceMode: 'public', enabled: true }, sources: [], notifications: currentAmendments(), programNotifications: [], unreadCounts: { amendments: currentAmendments().filter(event => !event.read).length, programs: 0, total: currentAmendments().filter(event => !event.read).length } });

export function httpsCallable<Request, Response>(_functions: unknown, _name: string, _options?: unknown) {
  return async (request: Request): Promise<{ data: Response }> => {
    const input = request as Record<string, any>;
    const mode = scenario();
    if (mode === 'error') throw new Error('Fonte fictícia temporariamente indisponível.');
    const response = (data: unknown) => ({ data: structuredClone(data) as Response });
    const branding = { displayName: 'Cliente fictício', shortName: 'Cliente fictício', publicTheme: 'generic' };
    if (_name === 'getInvitation') return response({ active: input.inviterSlug === 'fixture-a', inviterName: 'Equipe fictícia', tenantId: 'b2-fixture', branding });
    if (_name === 'registerPublic' && input.action === 'getSupporterCompletion') return response({ name: 'Pessoa fictícia', completed: false, missing: { phone: true, neighborhood: true, church: true }, branding });
    if (_name === 'manageBbPixSandbox') {
      if (input.action === 'status') return response({ environment: 'sandbox', configured: false, missing: ['Configuração fictícia não cadastrada'] });
      if (input.action === 'list') return response({ batches: [] });
      if (input.action === 'payables') return response({ expenses: [] });
      throw new Error('Operação bancária bloqueada na prévia visual.');
    }
    if (_name === 'manageBbBankSettings' && input.action === 'settingsGet') return response({ configurationState: 'not_configured', version: null, ready: false, stored: {}, account: {} });
    if (_name === 'bootstrapAdmin' && input.namespace === 'strategy') {
      if (input.action === 'bootstrap') return response({ profile: null, strategies: [], overviewMessages: [], intelligence: null });
      if (input.action === 'strategyPosts') return response({ posts: [] });
    }
    if (_name === 'bootstrapAdmin' && input.namespace === 'instagram' && input.action === 'status') return response({ connected: false });
    if (input.action === 'reimbursements' && input.reimbursementAction === 'list') return response({ rows: [], limited: false });
    if (input.action === 'whatsappAssistant' && input.assistantAction === 'state') return response({ profiles: [], contacts: [], modules: [], enabled: false, platform: false, integration: null, deliveries: [] });
    if (input.action === 'legislativeResearch' && input.researchAction === 'history') return response({ history: [] });
    if (_name === 'manageMandateAlerts') {
      if (input.action === 'publicationPage') return { data: { events: mode === 'empty' || input.archive || (input.category && input.category !== 'official') ? [] : publicationEvents, nextCursor: null } as Response };
      if (input.action === 'searchLogs') return { data: { logs: [] } as Response };
      if (input.action === 'backfillPeriod') return { data: { queued: false } as Response };
      if (input.action === 'savePreferences') preferences = { emailOfficial: input.emailOfficial, emailNews: input.emailNews };
      if (input.action === 'read' || input.action === 'readAll') for (const event of publicationEvents) if (input.action === 'readAll' || event.id === input.id) event.read = true;
      if (!['state', 'read', 'readAll', 'savePreferences'].includes(input.action)) throw new Error('Ação indisponível na fixture de publicações.');
      return { data: structuredClone(mandateState()) as Response };
    }
    let data: unknown;
    switch (input.action) {
      case 'unifiedSearch': { const year = input.filter.year; const rows = mode === 'empty' ? [] : [fixtureAmendment(year)]; data = { rows, page: 1, hasMore: false, total: rows.length, partial: mode === 'partial', sources: [{ source: 'parcerias', year, status: mode === 'partial' ? 'partial' : 'ok', message: 'Dados fictícios' }], programFilterVersion: 1, programKey: 'all', programCatalogAvailable: false, conflictCount: 0, conflicts: [], cacheStatus: 'fresh', stale: false, generatedAt: 1795878000000, lastAttemptAt: 1795878000000, lastSuccessAt: 1795878000000, nextScheduledRefreshAt: null, cacheAgeMs: 0, contentHash: `fixture-${year}`, schemaVersion: 1 }; break; }
      case 'housePosition': data = { status: 'unavailable', coverage: 'unavailable' }; break;
      case 'unifiedDetails': { const row = fixtureAmendment(input.year || 2026); data = { row, rows: row.rows, sources: row.financial?.sourceCoverage || [], financialFacts: [] }; break; }
      case 'collectiveSearch': data = { rows: [], partial: false, sources: [] }; break;
      case 'state': data = amendmentState(); break;
      case 'read': case 'readAll': for (const event of amendmentEvents) if (input.action === 'readAll' || event.id === input.id) event.read = true; data = amendmentState(); break;
      case 'notificationPage': data = { items: mode === 'empty' || input.kind === 'programs' ? [] : amendmentEvents, hasMore: false, nextCursor: null }; break;
      case 'programAlerts': data = { programsUf: 'RO', programs: [], programNotifications: [] }; break;
      case 'context': data = { name: 'Parlamentar fictício', years: [2026, 2025] }; break;
      case 'beneficiaryProfile': data = { cnpj: input.cnpj, year: input.year, company: null, companyStatus: 'unavailable', companyMessage: 'Cadastro empresarial não confirmado na fixture.', scopeStatus: 'materialized', scopePartial: mode === 'partial', scopeGeneratedAt: '2026-11-28T15:00:00Z', summary: { indicated: mode === 'empty' ? metric(null) : metric(600000, mode === 'partial' ? 'partial' : 'confirmed'), proposals: metric(mode === 'empty' ? null : 300000), committed: metric(null), transfers: metric(null), paid: metric(mode === 'empty' ? null : 0), received: metric(null) }, amendments: mode === 'empty' ? [] : [{ amendment: String(input.year) + '99990001', year: input.year, records: [{ id: 'fixture-record', source: 'siop', role: 'indication', name: 'Entidade fictícia', proposalNumber: null, status: 'Indicada', object: 'indication', municipality: null, date: '2026-11-28', amount: 600000, amountLabel: 'Indicado' }] }] }; break;
      case 'trackedList': { const items = tracked && mode !== 'empty' ? [{ amendment: code, year: 2026, ...fields, noteCount: notes.length, latestNote: notes[0]?.text || null, latestNoteAt: notes[0]?.createdAt || null, latestNoteBy: notes[0]?.authorName || null, updatedAt: '2026-11-28T15:00:00Z', row: null }] : []; data = { items, total: items.length, unavailableYears: mode === 'partial' ? [2025] : [] }; break; }
      case 'trackedNotes': data = { notes, next: null }; break;
      case 'moveTrackedAmendment': fields = { ...fields, stage: input.stage }; data = {}; break;
      case 'updateTrackedAmendment': fields = { ...fields, ...input.fields }; data = {}; break;
      case 'trackAmendment': tracked = input.active; data = {}; break;
      case 'addTrackedNote': if (!notes.some(note => note.id === input.noteId)) notes.unshift({ id: input.noteId, text: input.text, authorName: 'Equipe fictícia', createdAt: '2026-11-28T15:00:00Z' }); data = {}; break;
      default: throw new Error(`Ação não disponível na fixture: ${input.action}`);
    }
    return { data: structuredClone(data) as Response };
  };
}
