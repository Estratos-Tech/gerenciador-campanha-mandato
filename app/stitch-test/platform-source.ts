import fixture from './platform.json';
import identities from './identities.json';
import relations from './platform-relations.json';
import { validCpf } from '../../lib/stitch-cpf';
import { V2_PERMISSIONS } from '../../functions/src/mandato-permission-catalog';
const store = { plans: structuredClone(fixture.plans), deployments: structuredClone(fixture.deployments), terms: new Map(fixture.deployments.map(row => [row.tenantId, [{ effectiveCompetence: '2026-01', planId: row.planId, planRevision: row.planRevision, planName: row.planName, monthlyAmountCents: row.monthlyAmountCents, permissionIds: [...(fixture.plans.find(plan => plan.id === row.planId)?.permissionIds ?? [])] }]])), invoices: structuredClone(fixture.invoices), entries: new Map<string, Array<{ id: string; kind: 'payment' | 'reversal'; amountCents: number; paidOn: string; authorUid: string; observation: string; createdAt: string; reversesPaymentId?: string }>>([['fatura-exemplo', [{ id: 'pagamento-exemplo', kind: 'payment', amountCents: 299000, paidOn: '2026-11-09', authorUid: 'test-platform-admin', observation: '', createdAt: '2026-11-09T12:00:00.000Z' }]]]), details: new Map<string, { recipient: string | null; cpf: string | null; baseYear: number; sourceMode: 'public' | 'authenticated'; administratorUid?: string | null; negotiationReason?: string | null; cancellationReason?: string | null; cancelledAt?: string }>(), receipts: new Map<string, { fingerprint: string; result: object }>() };
export type PlatformScenario = 'normal' | 'empty' | 'unavailable' | 'denied' | 'malformed';
export type PlatformRequest = { version: 1; action: 'inspectOperation'; operationId: string } | { version: 1; action: 'previewPlanChange'; tenantId: string; planId: string; planRevision: number; effectiveCompetence: string } | { version: 1; action: 'changePlan'; operationId: string; tenantId: string; expectedRevision: number; planId: string; planRevision: number; effectiveCompetence: string } | { version: 1; action: 'repriceCabinets'; operationId: string; planId: string; planRevision: number; tenantIds: string[]; expectedRevisions: Record<string, number>; reason: string } | { version: 1; action: 'getInvoice'; invoiceId: string } | { version: 1; action: 'generateInvoice'; operationId: string; tenantId: string; competence: string } | { version: 1; action: 'recordPayment'; operationId: string; invoiceId: string; expectedRevision: number; amountCents: number; paidOn: string; observation: string } | { version: 1; action: 'reversePayment'; operationId: string; invoiceId: string; expectedRevision: number; paymentId: string; reason: string } | { version: 1; action: 'configureDeployment'; operationId: string; tenantId: string; expectedRevision: number; baseYear: number; sourceMode: 'public' | 'authenticated'; dueDay: number } | { version: 1; action: 'activateDeployment'; operationId: string; tenantId: string; expectedRevision: number } | { version: 1; action: 'cancelDeployment'; operationId: string; tenantId: string; expectedRevision: number; reason: string } | { version: 1; action: 'listIdentityCatalog'; source: 'camara' | 'senado' } | { version: 1; action: 'getDeployment'; tenantId: string } | { version: 1; action: 'createDeployment'; operationId: string; identity: { source: 'camara' | 'senado'; id: string; cpf: string }; planId: string; planRevision: number; recipient: string; baseYear: number; sourceMode: 'public' | 'authenticated'; dueDay: number; negotiatedAmountCents?: number; negotiationReason?: string } | { version: 1; action: 'reissueAdministratorInvitation'; operationId: string; tenantId: string; expectedRevision: number; recipient: string } | { version: 1; action: 'listDeployments'; status?: 'onboarding' | 'active' | 'paused' | 'cancelled' } | { version: 1; action: 'listPlans' | 'listPermissionCatalog' } | { version: 1; action: 'savePlan'; operationId: string; planId: string; expectedRevision: number | null; status: 'active' | 'archived'; plan: { name: string; description: string; monthlyAmountCents: number; permissionIds: string[] } } | { version: 1; action: 'listInvoices'; fromCompetence: string; toCompetence: string; tenantId?: string; state?: 'pending' | 'partial' | 'paid' | 'overdue' };
const issuedInvitations = new Map<string, { tenantId: string; recipient: string; revision: number; expiresAt: number }>();
const acceptedInvitations = new Map<string, { token: string; uid: string; recipient: string; result: object }>();
const invitedBindings = new Map<string, string>();
const forgetTenantInvitations = (tenantId: string) => { for (const [token, invitation] of issuedInvitations) if (invitation.tenantId === tenantId) issuedInvitations.delete(token); };
const civilDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const civilToday = () => civilDate(new Date());
const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 2000 && Number(value.slice(0, 4)) <= 2100;
const addMonth = (value: string, offset = 1) => {
  const date = new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5)) - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};
const dueOn = (month: string, dueDay: number) => {
  const [year, index] = month.split('-').map(Number);
  return `${month}-${String(Math.min(dueDay, new Date(Date.UTC(year, index, 0)).getUTCDate())).padStart(2, '0')}`;
};
const effectiveTerms = (tenantId: string, month: string) => [...(store.terms.get(tenantId) ?? [])].filter(term => term.effectiveCompetence <= month).sort((a, b) => a.effectiveCompetence.localeCompare(b.effectiveCompetence)).at(-1);
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value && validMonth(value.slice(0, 7));
const invitationDto = (invitation: (typeof store.deployments)[number]['invitation']) => ({ ...invitation, state: invitation.state === 'pending' && Date.parse(invitation.expiresAt) <= Date.now() ? 'expired' : invitation.state });
const invoiceDto = (invoice: (typeof store.invoices)[number]) => ({ ...invoice, balanceCents: invoice.dueCents - invoice.paidCents, state: invoice.dueCents === invoice.paidCents ? 'paid' : civilToday() > invoice.dueOn ? 'overdue' : invoice.paidCents > 0 ? 'partial' : 'pending' });
export function createTestPlatformSource(scenario: PlatformScenario) {
  return { async request(input: PlatformRequest): Promise<unknown> {
    if (scenario === 'unavailable') throw { code: 'functions/unavailable' };
    if (scenario === 'denied') throw { code: 'functions/permission-denied' };
    if (scenario === 'malformed') return { version: 999, items: [] };
    if (input.version !== 1) throw { code: 'functions/invalid-argument' };
    if (input.action === 'inspectOperation') {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) throw { code: 'functions/invalid-argument' };
      return structuredClone(store.receipts.get(input.operationId)?.result ?? { version: 1, operationId: input.operationId, status: 'unknown' });
    }
    if (input.action === 'listDeployments') return { version: 1, items: scenario === 'empty' ? [] : structuredClone(store.deployments.filter(item => !input.status || item.status === input.status).map(item => { const term = effectiveTerms(item.tenantId, civilToday().slice(0, 7)); if (!term) throw { code: 'functions/failed-precondition', details: { reason: 'POLICY_UNAVAILABLE' } }; return { ...item, planId: term.planId, planRevision: term.planRevision, planName: term.planName, monthlyAmountCents: term.monthlyAmountCents, invitation: invitationDto(item.invitation) }; })) };
    if (input.action === 'listIdentityCatalog') return { version: 1, source: input.source, items: structuredClone(identities.filter(item => item.source === input.source)) };
    if (input.action === 'getDeployment') {
      const row = store.deployments.find(item => item.tenantId === input.tenantId);
      if (!row) throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNAVAILABLE' } };
      const extra = store.details.get(input.tenantId) ?? { recipient: null, cpf: null, baseYear: 2026, sourceMode: 'public' as const };
      return { version: 1, tenantId: row.tenantId, revision: row.revision, status: row.status, identity: { ...row.identity, cpf: extra.cpf }, baseYear: extra.baseYear, sourceMode: extra.sourceMode, dueDay: row.dueDay, terms: structuredClone(store.terms.get(row.tenantId) ?? []), activatedAt: row.activatedAt, administratorUid: row.administratorLinked ? extra.administratorUid ?? 'test-admin' : null, initialProfiles: [{ id: 'plan_administrator', name: 'Administrador do plano', permissionIds: [...(store.terms.get(row.tenantId)?.[0]?.permissionIds ?? [])] }], negotiationReason: extra.negotiationReason ?? null, cancellationReason: extra.cancellationReason ?? null, invitation: { ...invitationDto(row.invitation), recipient: extra.recipient }, requirements: [{ code: 'official_identity', status: 'ready' }, { code: 'configuration', status: 'ready' }, { code: 'plan', status: 'ready' }, { code: 'initial_administrator_invitation', status: row.invitation.state === 'accepted' || (row.invitation.state === 'pending' && Date.parse(row.invitation.expiresAt) > Date.now()) ? 'ready' : 'pending' }] };
    }
    if (input.action === 'configureDeployment' || input.action === 'activateDeployment' || input.action === 'cancelDeployment') {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) throw { code: 'functions/invalid-argument' };
      const fingerprint = JSON.stringify(input), previous = store.receipts.get(input.operationId);
      if (previous) { if (previous.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(previous.result); }
      const row = store.deployments.find(item => item.tenantId === input.tenantId);
      if (!row || row.status === 'cancelled') throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNAVAILABLE' } };
      if (row.revision !== input.expectedRevision) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
      const extra = store.details.get(row.tenantId) ?? { recipient: null, cpf: null, baseYear: 2026, sourceMode: 'public' as const };
      if (input.action === 'configureDeployment') {
        if (row.status !== 'onboarding' || !Number.isInteger(input.baseYear) || input.baseYear < 2000 || input.baseYear > 2100 || !['public', 'authenticated'].includes(input.sourceMode) || !Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31) throw { code: 'functions/invalid-argument' };
        store.details.set(row.tenantId, { ...extra, baseYear: input.baseYear, sourceMode: input.sourceMode }); row.dueDay = input.dueDay;
      } else if (input.action === 'activateDeployment') {
        const validInvitation = row.invitation.state === 'accepted' || (row.invitation.state === 'pending' && Date.parse(row.invitation.expiresAt) > Date.now());
        if (row.status !== 'onboarding' || !validInvitation || !extra.baseYear || !extra.sourceMode || !row.planId) throw { code: 'functions/failed-precondition', details: { reason: 'ONBOARDING_INCOMPLETE' } };
        row.status = 'active'; row.activatedAt = new Date().toISOString();
      } else {
        if (!input.reason.trim() || input.reason.length > 500) throw { code: 'functions/invalid-argument' };
        store.details.set(row.tenantId, { ...extra, cancellationReason: input.reason.trim(), cancelledAt: civilToday() });
        row.status = 'cancelled'; if (row.invitation.state === 'pending') row.invitation.state = 'revoked'; forgetTenantInvitations(row.tenantId);
      }
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: row.tenantId, revision: ++row.revision };
      store.receipts.set(input.operationId, { fingerprint, result }); return structuredClone(result);
    }
    if (input.action === 'createDeployment' || input.action === 'reissueAdministratorInvitation') {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recipient.trim())) throw { code: 'functions/invalid-argument' };
      const fingerprintBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(input)));
      const fingerprint = Array.from(new Uint8Array(fingerprintBytes), byte => byte.toString(16).padStart(2, '0')).join('');
      const oldReceipt = store.receipts.get(input.operationId);
      if (oldReceipt) { if (oldReceipt.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(oldReceipt.result); }
      let row: (typeof store.deployments)[number];
      let recipient: string;
      if (input.action === 'createDeployment') {
        const official = identities.find(item => item.source === input.identity.source && item.id === input.identity.id);
        const plan = store.plans.find(item => item.id === input.planId && item.revision === input.planRevision && item.status === 'active');
        if (!official || !plan || !validCpf(input.identity.cpf) || !Number.isInteger(input.baseYear) || input.baseYear < 2000 || input.baseYear > 2100 || !['public', 'authenticated'].includes(input.sourceMode) || !Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31 || (input.negotiatedAmountCents !== undefined && (!Number.isSafeInteger(input.negotiatedAmountCents) || input.negotiatedAmountCents < 0 || input.negotiatedAmountCents > 100000000000 || !input.negotiationReason?.trim()))) throw { code: 'functions/invalid-argument' };
        if (store.deployments.some(item => item.identity.source === official.source && item.identity.id === official.id && item.status !== 'cancelled')) throw { code: 'functions/already-exists', details: { reason: 'OFFICIAL_IDENTITY_ALREADY_BOUND' } };
        const base = official.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '-mandato';
        let tenantId = base, suffix = 2;
        while (store.deployments.some(item => item.tenantId === tenantId)) tenantId = `${base}-${suffix++}`;
        if (store.deployments.length >= 200) throw { code: 'functions/resource-exhausted', details: { reason: 'RESOURCE_LIMIT' } };
        recipient = input.recipient.trim().toLowerCase();
        row = { tenantId, revision: 1, status: 'onboarding', identity: { ...official, uf: official.uf.toUpperCase() }, planId: plan.id, planRevision: plan.revision, planName: plan.name, monthlyAmountCents: input.negotiatedAmountCents ?? plan.monthlyAmountCents, dueDay: input.dueDay, activatedAt: null, administratorLinked: false, invitation: { revision: 1, state: 'pending', expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() } };
        store.deployments.push(row);
        store.terms.set(tenantId, [{ effectiveCompetence: civilToday().slice(0, 7), planId: plan.id, planRevision: plan.revision, planName: plan.name, monthlyAmountCents: row.monthlyAmountCents, permissionIds: [...plan.permissionIds] }]);
        store.details.set(tenantId, { recipient, cpf: input.identity.cpf.replace(/\D/g, ''), baseYear: input.baseYear, sourceMode: input.sourceMode, negotiationReason: input.negotiationReason?.trim() ?? null });
      } else {
        const found = store.deployments.find(item => item.tenantId === input.tenantId);
        if (!found || found.status === 'cancelled' || found.administratorLinked) throw { code: 'functions/failed-precondition', details: { reason: 'INVITATION_UNAVAILABLE' } };
        if (found.revision !== input.expectedRevision) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
        row = found; recipient = input.recipient.trim().toLowerCase();
        forgetTenantInvitations(row.tenantId); row.revision++; row.invitation = { revision: row.invitation.revision + 1, state: 'pending', expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() };
        const extra = store.details.get(row.tenantId) ?? { recipient: null, cpf: null, baseYear: 2026, sourceMode: 'public' as const };
        store.details.set(row.tenantId, { ...extra, recipient });
      }
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
      issuedInvitations.set(token, { tenantId: row.tenantId, recipient, revision: row.invitation.revision, expiresAt: Date.parse(row.invitation.expiresAt) });
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: row.tenantId, revision: row.revision, invitationRevision: row.invitation.revision, expiresAt: row.invitation.expiresAt };
      store.receipts.set(input.operationId, { fingerprint, result });
      return { ...result, token };
    }
    if (input.action === 'listPlans') return { version: 1, items: scenario === 'empty' ? [] : structuredClone(store.plans) };
    if (input.action === 'listPermissionCatalog') return { version: 1, items: structuredClone(V2_PERMISSIONS) };
    if (input.action === 'savePlan') {
      const ids = new Set<string>(V2_PERMISSIONS.map(p => p.id));
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId) || !/^[A-Za-z0-9_-]{1,128}$/.test(input.planId) || !['active', 'archived'].includes(input.status) || !input.plan.name.trim() || input.plan.name.length > 80 || input.plan.description.length > 1000 || !Number.isSafeInteger(input.plan.monthlyAmountCents) || input.plan.monthlyAmountCents < 0 || input.plan.monthlyAmountCents > 100000000000 || new Set(input.plan.permissionIds).size !== input.plan.permissionIds.length || !input.plan.permissionIds.every(id => ids.has(id))) throw { code: 'functions/invalid-argument' };
      const normalized = { ...input, plan: { ...input.plan, name: input.plan.name.trim(), permissionIds: [...input.plan.permissionIds].sort() } };
      const fingerprint = JSON.stringify(normalized), oldReceipt = store.receipts.get(input.operationId);
      if (oldReceipt) { if (oldReceipt.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(oldReceipt.result); }
      const index = store.plans.findIndex(plan => plan.id === input.planId), previous = store.plans[index];
      if (previous ? previous.revision !== input.expectedRevision : input.expectedRevision !== null) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
      if (!previous && store.plans.length >= 200) throw { code: 'functions/resource-exhausted', details: { reason: 'RESOURCE_LIMIT' } };
      const revision = previous ? previous.revision + 1 : 1;
      const next = { id: input.planId, revision, status: input.status, ...normalized.plan };
      if (index < 0) store.plans.push(next); else store.plans[index] = next;
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: input.planId, revision };
      store.receipts.set(input.operationId, { fingerprint, result });
      return structuredClone(result);
    }
    if (input.action === 'previewPlanChange' || input.action === 'changePlan') {
      if (input.action === 'changePlan') { const prior = store.receipts.get(input.operationId); if (prior) { if (prior.fingerprint !== JSON.stringify(input)) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(prior.result); } }
      const row = store.deployments.find(item => item.tenantId === input.tenantId);
      const plan = store.plans.find(item => item.id === input.planId && item.revision === input.planRevision && item.status === 'active');
      const terms = store.terms.get(input.tenantId), month = civilToday().slice(0, 7);
      if (!row || row.status === 'cancelled' || !plan || !terms || terms.length >= 120 || !validMonth(input.effectiveCompetence) || input.effectiveCompetence <= month || terms.some(term => term.effectiveCompetence >= input.effectiveCompetence) || store.invoices.some(invoice => invoice.tenantId === row.tenantId && invoice.competence >= input.effectiveCompetence)) throw { code: 'functions/failed-precondition', details: { reason: 'SCHEDULE_CONFLICT' } };
      const previous = effectiveTerms(row.tenantId, input.effectiveCompetence);
      if (!previous || previous.planId === plan.id) throw { code: 'functions/failed-precondition', details: { reason: 'SCHEDULE_CONFLICT' } };
      const removedPermissionIds = previous.permissionIds.filter(id => !plan.permissionIds.includes(id));
      const related = (relations as Record<string, { profiles: Array<{ id: string; permissionIds: string[] }>; users: Array<{ uid: string; profileIds: string[] }> }>)[row.tenantId];
      const affectedProfiles = (related?.profiles ?? []).map(profile => ({ id: profile.id, removedPermissionIds: profile.permissionIds.filter(id => removedPermissionIds.includes(id)) })).filter(profile => profile.removedPermissionIds.length);
      const affectedUsers = (related?.users ?? []).map(user => ({ uid: user.uid, removedPermissionIds: [...new Set(affectedProfiles.filter(profile => user.profileIds.includes(profile.id)).flatMap(profile => profile.removedPermissionIds))] })).filter(user => user.removedPermissionIds.length);
      if (input.action === 'previewPlanChange') return { version: 1, effectiveCompetence: input.effectiveCompetence, removedPermissionIds, affectedProfiles, affectedUsers };
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) throw { code: 'functions/invalid-argument' };
      const fingerprint = JSON.stringify(input), old = store.receipts.get(input.operationId);
      if (old) { if (old.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(old.result); }
      if (row.revision !== input.expectedRevision) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
      terms.push({ effectiveCompetence: input.effectiveCompetence, planId: plan.id, planRevision: plan.revision, planName: plan.name, monthlyAmountCents: plan.monthlyAmountCents, permissionIds: [...plan.permissionIds] });
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: row.tenantId, revision: ++row.revision };
      store.receipts.set(input.operationId, { fingerprint, result }); return structuredClone(result);
    }
    if (input.action === 'repriceCabinets') {
      const fingerprint = JSON.stringify(input), old = store.receipts.get(input.operationId);
      if (old) { if (old.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(old.result); }
      const plan = store.plans.find(item => item.id === input.planId && item.revision === input.planRevision && item.status === 'active');
      if (!plan || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId) || !input.reason.trim() || input.reason.length > 500 || !input.tenantIds.length || input.tenantIds.length > 50 || new Set(input.tenantIds).size !== input.tenantIds.length || Object.keys(input.expectedRevisions).length !== input.tenantIds.length) throw { code: 'functions/invalid-argument' };
      const currentMonth = civilToday().slice(0, 7), updates = input.tenantIds.map(tenantId => {
        const row = store.deployments.find(item => item.tenantId === tenantId), terms = store.terms.get(tenantId), current = effectiveTerms(tenantId, currentMonth);
        if (!row || row.status === 'cancelled' || !row.activatedAt || row.revision !== input.expectedRevisions[tenantId] || !terms || !current || current.planId !== plan.id) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
        if (terms.length >= 120 || terms.some(term => term.effectiveCompetence > currentMonth)) throw { code: 'functions/failed-precondition', details: { reason: 'SCHEDULE_CONFLICT' } };
        const first = addMonth(civilDate(new Date(row.activatedAt)).slice(0, 7));
        let next = currentMonth < first ? first : currentMonth;
        if (dueOn(next, row.dueDay) <= civilToday()) next = addMonth(next);
        const effectiveCompetence = addMonth(next);
        if (store.invoices.some(invoice => invoice.tenantId === tenantId && invoice.competence >= effectiveCompetence)) throw { code: 'functions/failed-precondition', details: { reason: 'SCHEDULE_CONFLICT' } };
        return { row, terms, current, effectiveCompetence };
      });
      const items = updates.map(({ row, terms, current, effectiveCompetence }) => {
        terms.push({ ...current, effectiveCompetence, monthlyAmountCents: plan.monthlyAmountCents, priceRevision: plan.revision, priceChangeReason: input.reason.trim(), priceChangedAt: new Date().toISOString() } as typeof current);
        return { tenantId: row.tenantId, revision: ++row.revision, effectiveCompetence };
      });
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: plan.id, revision: plan.revision, items };
      store.receipts.set(input.operationId, { fingerprint, result }); return structuredClone(result);
    }
    if (input.action === 'getInvoice') {
      const invoice = store.invoices.find(item => item.id === input.invoiceId);
      if (!invoice) throw { code: 'functions/failed-precondition', details: { reason: 'INVOICE_NOT_ELIGIBLE' } };
      return { version: 1, invoice: invoiceDto(invoice), entries: structuredClone(store.entries.get(invoice.id) ?? []) };
    }
    if (input.action === 'generateInvoice' || input.action === 'recordPayment' || input.action === 'reversePayment') {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) throw { code: 'functions/invalid-argument' };
      const fingerprint = JSON.stringify(input), old = store.receipts.get(input.operationId);
      if (old) { if (old.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(old.result); }
      let result: { version: 1; operationId: string; status: 'completed'; resourceId: string; revision: number; entryId?: string };
      if (input.action === 'generateInvoice') {
        const office = store.deployments.find(item => item.tenantId === input.tenantId);
        const cancellation = office && store.details.get(office.tenantId)?.cancelledAt;
        const first = office?.activatedAt ? civilDate(new Date(office.activatedAt)).slice(0, 7) : '';
        const next = first ? `${Number(first.slice(5)) === 12 ? Number(first.slice(0, 4)) + 1 : first.slice(0, 4)}-${String(Number(first.slice(5)) % 12 + 1).padStart(2, '0')}` : '';
        if (!office || !validMonth(input.competence) || !first || input.competence < next || input.competence > civilToday().slice(0, 7) || (cancellation && input.competence > cancellation.slice(0, 7))) throw { code: 'functions/failed-precondition', details: { reason: 'INVOICE_NOT_ELIGIBLE' } };
        let invoice = store.invoices.find(item => item.tenantId === office.tenantId && item.competence === input.competence);
        if (!invoice) {
          const [year, month] = input.competence.split('-').map(Number);
          const day = Math.min(office.dueDay, new Date(Date.UTC(year, month, 0)).getUTCDate());
          const term = effectiveTerms(office.tenantId, input.competence);
          if (!term) throw { code: 'functions/failed-precondition', details: { reason: 'POLICY_UNAVAILABLE' } };
          invoice = { id: crypto.randomUUID(), tenantId: office.tenantId, competence: input.competence, revision: 1, dueOn: `${input.competence}-${String(day).padStart(2, '0')}`, planId: term.planId, planRevision: term.planRevision, planName: term.planName, monthlyAmountCents: term.monthlyAmountCents, dueCents: term.monthlyAmountCents, paidCents: 0, balanceCents: term.monthlyAmountCents, state: 'pending' };
          store.invoices.push(invoice);
        }
        result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: invoice.id, revision: invoice.revision };
      } else {
        const invoice = store.invoices.find(item => item.id === input.invoiceId);
        if (!invoice) throw { code: 'functions/failed-precondition', details: { reason: 'INVOICE_NOT_ELIGIBLE' } };
        if (invoice.revision !== input.expectedRevision) throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } };
        const entries = store.entries.get(invoice.id) ?? [];
        if (entries.length >= 500) throw { code: 'functions/resource-exhausted', details: { reason: 'RESOURCE_LIMIT' } };
        const entryId = crypto.randomUUID();
        if (input.action === 'recordPayment') {
          if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || input.amountCents > 100000000000 || !validDate(input.paidOn) || input.paidOn > civilToday() || input.observation.length > 500) throw { code: 'functions/invalid-argument' };
          if (input.amountCents > invoice.dueCents - invoice.paidCents) throw { code: 'functions/failed-precondition', details: { reason: 'PAYMENT_EXCEEDS_BALANCE' } };
          entries.push({ id: entryId, kind: 'payment', amountCents: input.amountCents, paidOn: input.paidOn, authorUid: 'test-platform-admin', observation: input.observation, createdAt: new Date().toISOString() }); invoice.paidCents += input.amountCents;
        } else {
          const original = entries.find(entry => entry.id === input.paymentId && entry.kind === 'payment');
          if (!input.reason.trim() || input.reason.length > 500) throw { code: 'functions/invalid-argument' };
          if (!original || entries.some(entry => entry.reversesPaymentId === input.paymentId)) throw { code: 'functions/failed-precondition', details: { reason: 'SCHEDULE_CONFLICT' } };
          entries.push({ id: entryId, kind: 'reversal', amountCents: -original.amountCents, paidOn: civilToday(), authorUid: 'test-platform-admin', observation: input.reason.trim(), createdAt: new Date().toISOString(), reversesPaymentId: input.paymentId }); invoice.paidCents -= original.amountCents;
        }
        store.entries.set(invoice.id, entries);
        result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: invoice.id, revision: ++invoice.revision, entryId };
      }
      store.receipts.set(input.operationId, { fingerprint, result }); return structuredClone(result);
    }
    if (input.action === 'listInvoices') {
      if (!validMonth(input.fromCompetence) || !validMonth(input.toCompetence)) throw { code: 'functions/invalid-argument' };
      const index = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
      if (index(input.fromCompetence) > index(input.toCompetence) || index(input.toCompetence) - index(input.fromCompetence) > 11) throw { code: 'functions/invalid-argument' };
      if (input.state !== undefined && !['pending', 'partial', 'paid', 'overdue'].includes(input.state)) throw { code: 'functions/invalid-argument' };
      const candidates = scenario === 'empty' ? [] : store.invoices.filter(item => item.competence >= input.fromCompetence && item.competence <= input.toCompetence && (!input.tenantId || item.tenantId === input.tenantId));
      if (candidates.length > 1000) throw { code: 'functions/resource-exhausted', details: { reason: 'RESOURCE_LIMIT' } };
      const items = structuredClone(candidates.map(invoiceDto).filter(item => !input.state || item.state === input.state));
      const totals = items.reduce((sum, item) => ({ dueCents: sum.dueCents + item.dueCents, paidCents: sum.paidCents + item.paidCents, balanceCents: sum.balanceCents + item.balanceCents }), { dueCents: 0, paidCents: 0, balanceCents: 0 });
      return { version: 1, items, totals };
    }
    throw { code: 'functions/invalid-argument' };
  } };
}

/** TEST-only support checks use the current simulated tenant state. */
export function testPlatformOfficeActive(tenantId: string) {
  return store.deployments.some(item => item.tenantId === tenantId && item.status === 'active');
}

/** Shared TEST state for platform-issued invitations within this browser session. */
export function inspectTestPlatformInvitation(token: string, recipient?: string) {
  const invite = issuedInvitations.get(token), row = invite && store.deployments.find(item => item.tenantId === invite.tenantId);
  if (!invite || !row || row.status === 'cancelled' || row.administratorLinked || row.invitation.revision !== invite.revision || row.invitation.state !== 'pending' || invite.expiresAt <= Date.now() || (recipient !== undefined && recipient.trim().toLowerCase() !== invite.recipient)) return { version: 1, state: 'unavailable' };
  return { version: 1, state: 'available', recipient: invite.recipient };
}
export function acceptTestPlatformInvitation(token: string, operationId: string, actor: { uid: string; email: string; verified: boolean }) {
  const key = JSON.stringify([actor.uid, operationId]), previous = acceptedInvitations.get(key);
  if (previous) { if (!actor.verified || actor.email.trim().toLowerCase() !== previous.recipient) throw { code: 'functions/permission-denied', details: { reason: 'INVITATION_IDENTITY_MISMATCH' } }; if (previous.token !== token) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } }; return structuredClone(previous.result); }
  const invite = issuedInvitations.get(token), row = invite && store.deployments.find(item => item.tenantId === invite.tenantId);
  if (!actor.verified || !invite || actor.email.trim().toLowerCase() !== invite.recipient) throw { code: 'functions/permission-denied', details: { reason: 'INVITATION_IDENTITY_MISMATCH' } };
  if (inspectTestPlatformInvitation(token).state !== 'available' || !row) throw { code: 'functions/failed-precondition', details: { reason: 'INVITATION_UNAVAILABLE' } };
  if (invitedBindings.has(actor.uid)) throw { code: 'functions/failed-precondition', details: { reason: 'IDENTITY_ALREADY_BOUND' } };
  const data = store.details.get(row.tenantId);
  if (!data || !effectiveTerms(row.tenantId, civilToday().slice(0, 7))) throw { code: 'functions/failed-precondition', details: { reason: 'POLICY_UNAVAILABLE' } };
  row.administratorLinked = true; row.invitation.state = 'accepted'; row.revision++;
  store.details.set(row.tenantId, { ...data, administratorUid: actor.uid });
  if (row.status === 'onboarding') { row.status = 'active'; row.activatedAt = new Date().toISOString(); }
  invitedBindings.set(actor.uid, row.tenantId);
  const result = { version: 1, operationId, status: 'completed', resourceId: row.tenantId, revision: row.revision, tenantStatus: row.status };
  acceptedInvitations.set(key, { token, uid: actor.uid, recipient: invite.recipient, result });
  return structuredClone(result);
}
export function getTestInvitedAccess(uid: string) {
  const tenantId = invitedBindings.get(uid), row = tenantId && store.deployments.find(item => item.tenantId === tenantId);
  if (!tenantId || !row || row.status !== 'active') throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNAVAILABLE' } };
  return { version: 1, uid, linkedTenantId: tenantId, platformAdmin: false, legacy: { role: 'admin', accessScope: 'full' }, capabilities: ['workspace.enter'], workspace: { tenantId, systemMode: 'mandate', authorizationMode: 'c02-v2' } };
}
export function getTestInvitedNavigation(tenantId: string) {
  const row = store.deployments.find(item => item.tenantId === tenantId), term = effectiveTerms(tenantId, civilToday().slice(0, 7));
  if (!row || row.status !== 'active' || !term) throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNAVAILABLE' } };
  const permissions = [...term.permissionIds];
  return { version: 2, tenantId, policyRevision: row.revision, memberRevision: 1, destinationIds: [permissions.includes('gabinete.equipe.read') || permissions.includes('gabinete.perfis.read') ? 'office.team' : null, permissions.includes('gabinete.integracoes.read') ? 'office.integrations' : null, permissions.includes('gabinete.perfil.self.read') ? 'office.self' : null, permissions.includes('politica.liderancas.read') ? 'political.leaders' : null].filter((id): id is string => !!id), effectivePermissionIds: permissions };
}
export function testInvitedEmailMatches(uid: string, email: string) {
  const tenantId = invitedBindings.get(uid), data = tenantId && store.details.get(tenantId);
  return !!data?.recipient && data.recipient === email.trim().toLowerCase();
}
export function getTestOfficeLabel(tenantId: string) {
  return store.deployments.find(item => item.tenantId === tenantId)?.identity.name ?? 'Gabinete TEST';
}
