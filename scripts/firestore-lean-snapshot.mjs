import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const SOURCE = firebaseEnvironments.producao.projectId;
const DESTINATION = firebaseEnvironments.homologacao.projectId;
const ROOTS = new Set(['sources', 'people', 'groups', 'engagements', 'events', 'communityNotes', 'campaignExpenses', 'fuelEntries', 'campaignVehicles', 'financeContractors', 'financeDuplicateReviews', 'financeSettings', 'music_event_candidates', 'music_venues', 'sunday_mass_schedules', 'sunday_mobilizations', 'weekday_mass_schedules', 'campaignStrategies', 'instagramFollowerSnapshots']);
const KEYED = new Set(['amendmentMonitors', 'legislativeResearchClients', 'reimbursementClients', 'campaignAiProfiles', 'candidateAiChats', 'strategyOverviewAiChats']);
const SECRET = /authorization|cookie|token|secret|password|senha|certificate|certificado|private.?key|api.?key|credential|credencial|encrypted|ciphertext|portalKey|siopCpf|siopLogin|sectorAccess|providerData|customClaims|salt|hashAlgorithm/i;
const PRIVATE = /cpf|cnpj|tax.?id|documentNumber|documento|phone|telefone|celular|whatsapp|email|e-mail|address|endereco|logradouro|cep|postal|bairro|complemento|agencia|conta.?bancaria|pix.?key|chave.?pix|bank.?account|routing|latitude|longitude|birth|nascimento/i;
const IDENTIFIER = /^(?:id|tenantId|uid|.*Id|.*Ids|ancestorIds|.*Code|.*Codes|.*Number|.*Sequence|.*Scope|scope|scopeHash|hash|version|year|uf|.*Uf|office|party|candidateNumber)$/;
const CATEGORY = /^(?:role|platformRole|accessScope|status|state|type|source|kind|systemMode|personType|paymentMethod|participation|collaboration|churchType|publicTheme|primaryColor|accentColor|electionYear|date|.*Date|.*At|.*Until|time|.*Time)$/;
const GOVERNMENT_HOST = /(?:^|\.)(?:gov\.br|leg\.br|jus\.br)$/i;
const root = project => `projects/${project}/databases/(default)/documents`;
const sha = value => createHash('sha256').update(value).digest('hex');
const canonical = value => JSON.stringify(sortObject(value));
function sortObject(value) {
  if (Array.isArray(value)) return value.map(sortObject);
  return value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortObject(value[key])])) : value;
}
export function sameFields(left, right) {
  function normalize(value) {
    if (!value || typeof value !== 'object') return value;
    if ('arrayValue' in value) return { arrayValue: { values: (value.arrayValue.values ?? []).map(normalize) } };
    if ('mapValue' in value) return { mapValue: { fields: normalize(value.mapValue.fields ?? {}) } };
    if (Array.isArray(value)) return value.map(normalize);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]));
  }
  return canonical(normalize(left)) === canonical(normalize(right));
}
const string = value => value?.stringValue;
const valueNumber = value => Number(value?.integerValue ?? value?.doubleValue);

export function assertDestination(project) {
  if (project !== DESTINATION || project === SOURCE || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Only the registered remote homologacao destination is writable.');
}

export function allowedPath(path, tenantId) {
  const parts = String(path).split('/');
  if (parts.length % 2 || parts.some(part => !part || part === '.' || part === '..')) return false;
  if (parts.length === 2) return parts[0] === 'tenants' ? parts[1] === tenantId : parts[0] === 'users' || ROOTS.has(parts[0]) || (KEYED.has(parts[0]) && parts[1] === tenantId);
  if (parts[0] === 'legislativeResearchClients') return parts.length === 4 && parts[1] === tenantId && parts[2] === 'searches';
  if (parts[0] !== 'amendmentMonitors' || parts[1] !== tenantId) return false;
  return parts.length === 4 ? ['sources', 'notifications', 'paymentDates', 'programNotifications', 'scopes'].includes(parts[2]) : parts.length === 6 && parts[2] === 'scopes' && ['amendments', 'sources'].includes(parts[4]);
}

export function validateRow(row, tenantId) {
  if (!allowedPath(row.path, tenantId)) throw new Error('Snapshot contains an excluded path.');
  const parts = row.path.split('/');
  const scopedByPath = parts[0] === 'tenants' || KEYED.has(parts[0]);
  if ((!scopedByPath || row.fields.tenantId) && string(row.fields.tenantId) !== tenantId) throw new Error('Snapshot contains a cross-tenant document.');
}

/** Sanitize REST values before they reach disk; no credentials or raw bodies. */
export function createFieldSanitizer({ tenantId, source = SOURCE, destination = DESTINATION, knownPaths = new Set(), salt = randomBytes(32) }) {
  const token = value => createHmac('sha256', salt).update(String(value)).digest('hex').slice(0, 12);
  function field(key, value, context = '') {
    if (SECRET.test(key)) return undefined; // Drop entire secret objects, not only their leaves.
    if (PRIVATE.test(key)) return /email/i.test(key) ? { stringValue: `homolog+${token(context)}@example.invalid` } : undefined;
    if ('bytesValue' in value || 'geoPointValue' in value) return undefined;
    if ('referenceValue' in value) {
      const prefix = `${root(source)}/`;
      const path = value.referenceValue.startsWith(prefix) ? value.referenceValue.slice(prefix.length) : '';
      return allowedPath(path, tenantId) && knownPaths.has(path) ? { referenceValue: `${root(destination)}/${path}` } : undefined;
    }
    if ('mapValue' in value) return { mapValue: { fields: fields(value.mapValue.fields ?? {}, context) } };
    if ('arrayValue' in value) return { arrayValue: { values: (value.arrayValue.values ?? []).map(v => field(key, v, context)).filter(v => v !== undefined) } };
    if ('stringValue' in value) {
      const text = value.stringValue;
      if (IDENTIFIER.test(key) || CATEGORY.test(key)) {
        if (/@|https?:|gs:\/\/|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(text)) return { stringValue: `sanitized-${token(text)}` };
        return value;
      }
      if (/url$/i.test(key)) {
        try { const url = new URL(text); if (url.protocol === 'https:' && GOVERNMENT_HOST.test(url.hostname) && !url.username && !url.password && !url.search && !url.hash) return value; } catch { /* Non-public URL is excluded. */ }
        return undefined;
      }
      return { stringValue: text ? `Sanitizado ${token(text)}` : '' };
    }
    return value; // Typed numeric values, booleans, nulls and timestamps stay typed.
  }
  function fields(input, context) { return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, field(key, value, context)]).filter(([, value]) => value !== undefined)); }
  return (input, path) => {
    const result = fields(input, path);
    // The official parliamentary identity is public and defines this tenant's
    // source scope. Keep only its declared public fields, never tenant contacts.
    if (path === `tenants/${tenantId}` && input.parliamentarian?.mapValue?.fields) {
      const identity = input.parliamentarian.mapValue.fields;
      const approved = ['source', 'id', 'name', 'uf', 'officeCode', 'party', 'status', 'electionYear', 'candidateNumber', 'budgetAuthorCode'];
      result.parliamentarian = { mapValue: { fields: Object.fromEntries(approved.filter(key => identity[key]).map(key => [key, identity[key]])) } };
    }
    if (path.startsWith('users/')) {
      delete result.platformRole; // Never import a cross-tenant platform grant.
      result.email = { stringValue: `homolog+${token(path)}@example.invalid` };
    }
    if (path === `amendmentMonitors/${tenantId}`) { result.enabled = { booleanValue: false }; delete result.lockUntil; delete result.lockOwner; }
    return result;
  };
}

export function leanSource(document, year) {
  const id = document.name.split('/').at(-1);
  if (id !== 'programas-transferegov') return valueNumber(document.fields?.year) === year ? document : null;
  const rows = document.fields?.rows?.arrayValue?.values ?? [];
  const selected = rows.filter(row => ['open', 'closing'].includes(string(row.mapValue?.fields?.status)));
  return { ...document, fields: { ...document.fields, rows: { arrayValue: { values: selected } } } };
}

export function authImportUser(user) {
  if (!user?.localId || !user.email || user.tenantId) throw new Error('Selected Auth user must be a project-level email account.');
  return { localId: user.localId, email: user.email, emailVerified: user.emailVerified === true, disabled: user.disabled === true };
}

async function privateJson(path, value) { await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 }); await chmod(path, 0o600); }

async function client(accountIndex) {
  const auth = createRequire(import.meta.url)('firebase-tools/lib/auth');
  const account = auth.getAllAccounts()[accountIndex];
  if (!account?.tokens?.access_token) throw new Error('Select an authenticated Firebase CLI account by index.');
  const tokens = account.tokens;
  const token = Number(tokens.expires_at) > Date.now() + 60000 ? tokens.access_token : (await auth.getAccessToken(tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'])).access_token;
  return async (url, body, { allow404 = false } = {}) => {
    const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(45000), redirect: 'error' });
    const result = await response.json();
    if (!response.ok) {
      if (allow404 && response.status === 404 && result.error?.status === 'NOT_FOUND') return null;
      // Error text/URLs may contain identities; expose only service, status and enum.
      const status = /^[A-Z_]+$/.test(result.error?.status ?? '') ? result.error.status : 'REQUEST_FAILED';
      throw new Error(`${new URL(url).hostname}: HTTP ${response.status} ${status}`);
    }
    return result;
  };
}

async function collections(request, project) {
  const value = await request(`https://firestore.googleapis.com/v1/${root(project)}:listCollectionIds`, { pageSize: 1000 });
  if (value.nextPageToken) throw new Error('Collection inventory exceeds the safety limit.');
  return value.collectionIds ?? [];
}

async function query(request, collection, { parent = root(SOURCE), tenantId, limit = 101, year, orderBy } = {}) {
  const filters = [];
  if (tenantId) filters.push({ fieldFilter: { field: { fieldPath: 'tenantId' }, op: 'EQUAL', value: { stringValue: tenantId } } });
  if (year) filters.push({ fieldFilter: { field: { fieldPath: 'year' }, op: 'EQUAL', value: { integerValue: String(year) } } });
  const response = await request(`https://firestore.googleapis.com/v1/${parent}:runQuery`, { structuredQuery: { from: [{ collectionId: collection }], ...(filters.length ? { where: filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } } } : {}), ...(orderBy ? { orderBy: [{ field: { fieldPath: orderBy }, direction: 'DESCENDING' }] } : {}), limit } });
  return response.filter(value => value.document).map(value => value.document);
}

async function authUsers(request, project, uids) {
  if (!uids.length) return [];
  const result = await request(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup?fields=users(localId,email,emailVerified,disabled,tenantId)`, { localId: uids });
  return (result.users ?? []).map(authImportUser);
}

async function readDoc(request, project, path) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return request(`https://firestore.googleapis.com/v1/${root(project)}/${encoded}`, null, { allow404: true });
}

async function assertRemoteProjects(request) {
  for (const [environment, expected] of Object.entries(firebaseEnvironments)) {
    const project = await request(`https://firebase.googleapis.com/v1beta1/projects/${expected.projectId}`);
    if (project.projectId !== expected.projectId || project.projectNumber !== expected.projectNumber || project.state !== 'ACTIVE') throw new Error(`Unexpected ${environment} project identity.`);
  }
}

async function plan(request, directory, tenantId, year) {
  await assertRemoteProjects(request);
  const tenant = await readDoc(request, SOURCE, `tenants/${tenantId}`);
  if (!tenant) throw new Error('Selected tenant does not exist.');
  const available = new Set(await collections(request, SOURCE));
  const documents = [tenant]; const truncated = [];
  const profiles = await query(request, 'users', { tenantId, limit: 1001 });
  if (!profiles.length || profiles.length > 1000) throw new Error('Selected tenant must have 1–1000 profiles.');
  documents.push(...profiles);
  const users = await authUsers(request, SOURCE, profiles.map(d => d.name.split('/').at(-1)));
  if (users.length !== profiles.length) throw new Error('A selected profile has no corresponding Auth account.');
  for (const collection of [...ROOTS].sort()) {
    if (!available.has(collection)) continue;
    const rows = await query(request, collection, { tenantId });
    if (rows.length > 100) truncated.push(collection);
    documents.push(...rows.slice(0, 100));
  }
  for (const collection of KEYED) {
    if (!available.has(collection)) continue;
    const document = await readDoc(request, SOURCE, `${collection}/${tenantId}`);
    if (!document) continue;
    if (document.fields?.tenantId && string(document.fields.tenantId) !== tenantId) throw new Error('Cross-tenant keyed document.');
    documents.push(document);
    if (collection === 'legislativeResearchClients') documents.push(...await query(request, 'searches', { parent: document.name, limit: 2 }));
    if (collection !== 'amendmentMonitors') continue;
    for (const [child, limit] of [['sources', 1001], ['notifications', 40], ['paymentDates', 12], ['programNotifications', 20], ['scopes', 101]]) {
      let rows = await query(request, child, { parent: document.name, limit });
      if ((child === 'sources' || child === 'scopes') && rows.length === limit) throw new Error('Monitor inventory exceeds the safety limit.');
      if (child === 'sources') rows = rows.map(row => leanSource(row, year)).filter(Boolean);
      if (child === 'scopes') rows = rows.filter(row => valueNumber(row.fields?.year) === year);
      documents.push(...rows);
      if (child === 'scopes') for (const scope of rows) {
        for (const [name, cap] of [['amendments', 100], ['sources', 25]]) {
          const children = await query(request, name, { parent: scope.name, limit: cap + 1 });
          if (children.length > cap) truncated.push(`amendmentMonitors/scopes/${name}`);
          documents.push(...children.slice(0, cap));
        }
      }
    }
  }
  const selectedPaths = new Set(documents.map(document => document.name.slice(`${root(SOURCE)}/`.length)));
  const sanitize = createFieldSanitizer({ tenantId, knownPaths: selectedPaths }); const paths = new Set();
  const rows = documents.map(document => {
    const path = document.name.slice(`${root(SOURCE)}/`.length);
    if (paths.has(path)) throw new Error('Duplicate snapshot path.');
    paths.add(path); const row = { path, fields: sanitize(document.fields ?? {}, path) };
    validateRow(row, tenantId); return row;
  }).sort((a, b) => a.path.localeCompare(b.path));
  const data = `${rows.map(row => JSON.stringify(row)).join('\n')}\n`;
  const counts = {};
  for (const row of rows) { const parts = row.path.split('/'); const key = parts.filter((_, index) => index % 2 === 0).join('/'); counts[key] = (counts[key] ?? 0) + 1; }
  const manifest = { version: 1, createdAt: new Date().toISOString(), source: SOURCE, destination: DESTINATION, tenantId, year, documents: rows.length, authUsers: users.length, authUidHashes: users.map(user => sha(user.localId)).sort(), sha256: sha(data), counts, cappedCollections: truncated, policy: { sanitized: true, productionReadOnly: true, createOnly: true, authIncluded: true, authPersonalFields: ['uid', 'loginEmail', 'emailVerified', 'disabled'], passwordsCopied: false, authPayloadPersisted: false, externalIntegrationsCopied: false, rawPayloadsCopied: false, attachmentsCopied: false } };
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(resolve(directory, 'firestore.ndjson'), data, { mode: 0o600 });
  await privateJson(resolve(directory, 'manifest.json'), manifest);
  console.log(JSON.stringify({ phase: 'planned', documents: rows.length, authUsers: users.length, counts, cappedCollections: truncated, sha256: manifest.sha256 }));
}

export async function applySnapshot(request, directory) {
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
  assertDestination(manifest.destination);
  const data = await readFile(resolve(directory, 'firestore.ndjson'), 'utf8');
  if (manifest.version !== 1 || manifest.source !== SOURCE || manifest.policy?.sanitized !== true || manifest.sha256 !== sha(data)) throw new Error('Snapshot manifest/content validation failed.');
  const rows = data.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  if (rows.length !== manifest.documents || new Set(rows.map(row => row.path)).size !== rows.length) throw new Error('Snapshot count/path mismatch.');
  rows.forEach(row => validateRow(row, manifest.tenantId));
  await assertRemoteProjects(request);
  const services = await request(`https://cloudfunctions.googleapis.com/v2/projects/${DESTINATION}/locations/-/functions`);
  if (services.functions?.length || services.unreachable?.length || services.nextPageToken) throw new Error('Destination has active/unknown triggers; a separate effect review is required before importing.');
  const release = await request(`https://firebaserules.googleapis.com/v1/projects/${DESTINATION}/releases/cloud.firestore`, null, { allow404: true });
  if (release) {
    const ruleset = await request(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
    const files = ruleset.source?.files ?? [];
    if (files.length !== 1 || files[0].content !== await readFile('firestore.rules', 'utf8')) throw new Error('Destination rules differ from the reviewed tenant isolation policy; review them before copying data.');
  } // No release means the default deny policy, not permission to publish rules.
  const profileUids = rows.filter(row => row.path.startsWith('users/')).map(row => row.path.split('/')[1]);
  const sourceUsers = await authUsers(request, SOURCE, profileUids);
  if (canonical(sourceUsers.map(user => sha(user.localId)).sort()) !== canonical(manifest.authUidHashes)) throw new Error('Auth membership changed after planning.');
  const pending = []; const identical = [];
  for (const row of rows) {
    const existing = await readDoc(request, DESTINATION, row.path);
    if (!existing) pending.push(row);
    else if (sameFields(existing.fields ?? {}, row.fields)) identical.push(row.path);
    else throw new Error('Destination contains conflicting data; nothing has been overwritten.');
  }
  const progress = { startedAt: new Date().toISOString(), source: SOURCE, destination: DESTINATION, snapshotSha256: manifest.sha256, documentsCreated: 0, identicalDocuments: identical.length, verifiedDocuments: 0, authCreated: 0, authExisting: 0, authPending: sourceUsers.length, authError: null, complete: false };
  const save = () => privateJson(resolve(directory, 'result.json'), progress);
  await save();
  // Accounts require an initialized Auth project. A missing service does not
  // prevent the explicitly requested Firestore copy, and never enables billing.
  try {
    await request(`https://identitytoolkit.googleapis.com/admin/v2/projects/${DESTINATION}/config`);
    const existingUsers = await authUsers(request, DESTINATION, sourceUsers.map(user => user.localId));
    const existing = new Map(existingUsers.map(user => [user.localId, user]));
    for (const user of sourceUsers) if (existing.has(user.localId) && existing.get(user.localId).email.toLowerCase() !== user.email.toLowerCase()) throw new Error('Destination Auth identity conflict; no account was overwritten.');
    const newUsers = sourceUsers.filter(user => !existing.has(user.localId));
    if (newUsers.length) {
      const result = await request(`https://identitytoolkit.googleapis.com/v1/projects/${DESTINATION}/accounts:batchCreate`, { users: newUsers, sanityCheck: true, allowOverwrite: false });
      progress.authCreated = newUsers.length - (result.error?.length ?? 0);
      await save();
      if (result.error?.length) throw new Error(`Auth import reported ${result.error.length} account errors; existing accounts were not overwritten.`);
    }
    const verified = await authUsers(request, DESTINATION, sourceUsers.map(user => user.localId));
    if (verified.length !== sourceUsers.length || verified.some(user => !sourceUsers.some(source => source.localId === user.localId && source.email.toLowerCase() === user.email.toLowerCase()))) throw new Error('Auth verification mismatch.');
    progress.authExisting = existingUsers.length; progress.authPending = 0;
  } catch (error) {
    // Only an absent Auth service is a resumable infrastructure dependency.
    if (!/^identitytoolkit\.googleapis\.com: HTTP 404 NOT_FOUND$/.test(error.message)) { progress.authError = error.message; await save(); throw error; }
    progress.authError = error.message;
  }
  await save();
  const batches = []; let batch = [], size = 0;
  for (const row of pending) {
    const write = { update: { name: `${root(DESTINATION)}/${row.path}`, fields: row.fields }, currentDocument: { exists: false } };
    const bytes = Buffer.byteLength(JSON.stringify(write));
    if (bytes > 950000) throw new Error('A snapshot document exceeds the safe Firestore size.');
    if (batch.length && (batch.length >= 200 || size + bytes > 3000000)) { batches.push(batch); batch = []; size = 0; }
    batch.push(write); size += bytes;
  }
  if (batch.length) batches.push(batch);
  for (const writes of batches) {
    // No blind retries: a timeout leaves the manifest and result for inspection.
    await request(`https://firestore.googleapis.com/v1/projects/${DESTINATION}/databases/(default)/documents:commit`, { writes });
    progress.documentsCreated += writes.length; await save();
  }
  for (const row of rows) {
    const existing = await readDoc(request, DESTINATION, row.path);
    if (!existing || !sameFields(existing.fields ?? {}, row.fields)) throw new Error('Imported document verification failed.');
    progress.verifiedDocuments++; // Values are checked in memory, never logged.
  }
  progress.finishedAt = new Date().toISOString(); progress.complete = progress.authPending === 0; await save();
  console.log(JSON.stringify(progress));
}

async function main() {
  const [mode, ...args] = process.argv.slice(2); const options = Object.fromEntries(args.map(arg => arg.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
  if (!['plan', 'apply'].includes(mode) || !options.out || options['account-index'] === undefined) throw new Error('Use plan|apply --out=.local/NAME --account-index=N; plan also requires --tenant=ID [--year=2026].');
  const directory = resolve(options.out);
  if (!directory.startsWith(`${resolve('.local')}/`)) throw new Error('Snapshot artifacts must stay inside ignored .local/.');
  assertDestination(DESTINATION);
  const request = await client(Number(options['account-index']));
  if (mode === 'plan') {
    if (!options.tenant || !/^[a-zA-Z0-9_-]+$/.test(options.tenant)) throw new Error('An explicit tenant ID is required.');
    try { await readFile(resolve(directory, 'manifest.json')); throw new Error('An existing snapshot cannot be replaced.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const year = Number(options.year ?? 2026); if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('Invalid operational year.');
    await plan(request, directory, options.tenant, year);
  } else await applySnapshot(request, directory);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
