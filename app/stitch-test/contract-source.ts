import leaders from './leaders.json';
import type { ContractSource, Leader } from '../../lib/mandato-workbench';
import { stateByIbgeCode } from '../../functions/src/amendment-territory';

type Scope = { permissions: readonly string[]; tenantId?: string; actorId?: string; rootLeaderId?: string | null; scenario?: 'normal' | 'unavailable' | 'malformed' };
type Entry = { leader: Leader; tenantId: string; rootLeaderId: string; contacts: { phone: string | null; email: string | null } };
export function createTestStore() {
  const records: Entry[] = (structuredClone(leaders) as Leader[]).map(leader => ({ leader, tenantId: 'gabinete-test', rootLeaderId: leader.id, contacts: { phone: null, email: null } }));
  return { records, receipts: new Map<string, { fingerprint: string; result: object }>() };
}

/** Isolated TEST implementation of the C07 directory read. */
export function createTestContractSource(scope: Scope, store = createTestStore()): ContractSource {
  const tenantId = scope.tenantId ?? 'gabinete-test';
  const visible = () => store.records.filter(item => item.tenantId === tenantId && (!scope.rootLeaderId || item.rootLeaderId === scope.rootLeaderId));
  return {
    async request(service, input) {
      const reject = (code: string): never => { throw Object.assign(new Error(code), { code }); };
      if (service !== 'political' || input.version !== 1) return reject('invalid-argument');
      if (scope.scenario === 'unavailable') return reject('unavailable');
      if (scope.scenario === 'malformed') return { version: 999 }; 
      if (input.action === 'createLeader') {
        if (Object.keys(input).some(key => !['version', 'action', 'operationId', 'fields'].includes(key))) return reject('invalid-argument');
        if (!scope.permissions.includes('politica.liderancas.write')) return reject('permission-denied');
        if (typeof input.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) return reject('invalid-argument');
        const fields = input.fields;
        if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return reject('invalid-argument');
        const f = fields as Record<string, unknown>;
        const permittedFields = ['name', 'active', 'officeDeclared', 'partyDeclared', 'uf', 'municipalityCodeDeclared', 'municipalityNameDeclared', 'phone', 'email'];
        if (Object.keys(f).some(key => !permittedFields.includes(key)) || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 200 || typeof f.active !== 'boolean') return reject('invalid-argument');
        const offices = ['mayor', 'vice_mayor', 'councillor', 'deputy', 'community', 'other'];
        const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
        if ((f.officeDeclared != null && (typeof f.officeDeclared !== 'string' || !offices.includes(f.officeDeclared))) ||
            (f.partyDeclared != null && (typeof f.partyDeclared !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(f.partyDeclared))) ||
            (f.uf != null && (typeof f.uf !== 'string' || !states.includes(f.uf))) ||
            (f.municipalityCodeDeclared != null && (typeof f.municipalityCodeDeclared !== 'string' || !/^\d{7}$/.test(f.municipalityCodeDeclared) || stateByIbgeCode[f.municipalityCodeDeclared.slice(0, 2)] !== f.uf)) ||
            (f.phone != null && (typeof f.phone !== 'string' || !/^\+?\d{10,15}$/.test(f.phone))) ||
            (f.email != null && (typeof f.email !== 'string' || f.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email))) ||
            (f.municipalityNameDeclared != null && (typeof f.municipalityNameDeclared !== 'string' || !f.municipalityNameDeclared.trim() || f.municipalityNameDeclared.length > 120))) return reject('invalid-argument');
        const fingerprint = JSON.stringify({ name: f.name.trim(), active: f.active, officeDeclared: f.officeDeclared ?? null, partyDeclared: f.partyDeclared ?? null, uf: f.uf ?? null, municipalityCodeDeclared: f.municipalityCodeDeclared ?? null, municipalityNameDeclared: f.municipalityNameDeclared ?? null, ...(Object.hasOwn(f, 'phone') ? { phone: f.phone } : {}), ...(Object.hasOwn(f, 'email') ? { email: f.email } : {}) });
        const receiptKey = JSON.stringify([tenantId, scope.actorId ?? 'test-assessor', input.operationId.toLowerCase()]);
        const existing = store.receipts.get(receiptKey);
        if (existing) {
          if (existing.fingerprint !== fingerprint) return reject('aborted');
          if (!visible().some(item => item.leader.id === (existing.result as { resourceId: string }).resourceId)) return reject('not-found');
          return structuredClone(existing.result);
        }
        const hashBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(receiptKey));
        const id = Array.from(new Uint8Array(hashBytes), byte => byte.toString(16).padStart(2, '0')).join('');
        const concurrent = store.receipts.get(receiptKey);
        if (concurrent) {
          if (concurrent.fingerprint !== fingerprint) return reject('aborted');
          if (!visible().some(item => item.leader.id === (concurrent.result as { resourceId: string }).resourceId)) return reject('not-found');
          return structuredClone(concurrent.result);
        }
        const item: Leader = { id, name: f.name.trim(), active: f.active, revision: 1, officeDeclared: (f.officeDeclared ?? null) as Leader['officeDeclared'], partyDeclared: (f.partyDeclared ?? null) as string | null, uf: (f.uf ?? null) as string | null, municipalityCodeDeclared: (f.municipalityCodeDeclared ?? null) as string | null, municipalityNameDeclared: (f.municipalityNameDeclared ?? null) as string | null, provenance: 'CABINET_DECLARATION', updatedAt: new Date().toISOString() };
        const result = { version: 1, status: 'completed', operationId: input.operationId, resourceId: id, recordId: id, revision: 1 };
        store.records.push({ leader: item, tenantId, rootLeaderId: scope.rootLeaderId ?? id, contacts: { phone: (f.phone ?? null) as string | null, email: (f.email ?? null) as string | null } });
        store.receipts.set(receiptKey, { fingerprint, result });
        return structuredClone(result);
      }
      if (input.action !== 'listLeaders') return reject('invalid-argument');
      if (!scope.permissions.includes('politica.liderancas.read')) return reject('permission-denied');
      const permitted = ['version', 'action', 'limit', 'afterId', 'active', 'officeDeclared', 'partyDeclared', 'uf', 'municipalityCodeDeclared'];
      if (Object.keys(input).some(key => !permitted.includes(key))) return reject('invalid-argument');
      const offices = ['mayor', 'vice_mayor', 'councillor', 'deputy', 'community', 'other'];
      const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
      if (
        (input.active !== undefined && typeof input.active !== 'boolean') ||
        (input.officeDeclared !== undefined && !offices.includes(String(input.officeDeclared))) ||
        (input.partyDeclared !== undefined && (typeof input.partyDeclared !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(input.partyDeclared))) ||
        (input.uf !== undefined && !states.includes(String(input.uf))) ||
        (input.municipalityCodeDeclared !== undefined && (typeof input.municipalityCodeDeclared !== 'string' || !/^\d{7}$/.test(input.municipalityCodeDeclared))) ||
        (input.afterId !== undefined && (typeof input.afterId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.afterId)))
      ) return reject('invalid-argument');
      const limit = input.limit ?? 20;
      if (!Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 20) return reject('invalid-argument');
      const active = input.active ?? true;
      const allLeaders = structuredClone(visible().map(item => item.leader));
      if (input.afterId !== undefined && !allLeaders.some(item => item.id === input.afterId && item.active === active)) return reject('invalid-argument');
      const sorted = allLeaders.filter(item => item.active === active).sort((a, b) => a.id.localeCompare(b.id));
      const start = input.afterId === undefined ? 0 : sorted.findIndex(item => item.id === input.afterId) + 1;
      if (input.afterId !== undefined && start === 0) return reject('invalid-argument');
      const filters = ['active', 'officeDeclared', 'partyDeclared', 'uf', 'municipalityCodeDeclared'] as const;
      const window = sorted.slice(start, start + 100);
      const matches = window.filter(item => filters.every(key => input[key] === undefined || item[key] === input[key]));
      const items = matches.slice(0, Number(limit));
      const more = matches.length > items.length || start + window.length < sorted.length;
      const anchor = matches.length > items.length ? items.at(-1)?.id : window.at(-1)?.id;
      return { version: 1, items, nextAfterId: more ? anchor ?? null : null, filterScope: 'SCAN_WINDOW', scanned: window.length, total: null };
    },
  };
}
