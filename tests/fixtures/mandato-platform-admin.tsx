import { BrowserRouter } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import type { MandatoAccessContext } from '../../lib/mandato-access-contract';
import type { PlatformConsoleSource } from '../../lib/mandato-platform-design';
import type { BillingRequest, PlatformBillingSource } from '../../lib/mandato-platform-billing-design';
import { PlatformAdmin } from '../../app/platform/platform-admin';
import '../../app/globals.css';

const identity = { source: 'camara' as const, id: '900101', name: 'Parlamentar Exemplo', uf: 'sp', party: 'EX' };
const required = ['gabinete.equipe.read','gabinete.equipe.invite','gabinete.equipe.update','gabinete.equipe.deactivate','gabinete.perfis.read','gabinete.perfis.create','gabinete.perfis.update','gabinete.perfis.archive','gabinete.perfis.assign'];
const permissions = [...required, 'legislativo.proposicoes.read'].map(id => ({ id, areaId: id.startsWith('legislativo') ? 'legislative' : 'office', resource: id.split('.').slice(0,-1).join('.'), label: id }));
const plan = { id: 'plano-fixture', revision: 2, status: 'active' as const, name: 'Plano Essencial', description: 'Plano sintético para testes visuais.', monthlyAmountCents: 125000, permissionIds: required };
const invoice = { id: 'c10-fixture-2026-11', tenantId: 'gabinete-fixture', competence: '2026-11', revision: 2, dueOn: '2026-11-10', planId: plan.id, planRevision: 2, planName: plan.name, monthlyAmountCents: 125000, dueCents: 125000, paidCents: 25000, balanceCents: 100000, state: 'overdue' as const };
const slowReads = new URLSearchParams(location.search).has("slowReads");
const pendingInvitation = new URLSearchParams(location.search).has("pendingInvitation");
const readCounts: Record<string, number> = {};
let invitationRevision = 1;
async function trackRead(action: string) {
  readCounts[action] = (readCounts[action] || 0) + 1;
  document.body.dataset.platformReads = JSON.stringify(readCounts);
  if (slowReads) await new Promise(resolve => setTimeout(resolve, 300));
}
const billingSource: PlatformBillingSource = {
  async listPlans() { await trackRead("listPlans"); return [plan]; },
  async call<T>(request: BillingRequest) {
    await trackRead(request.action);
    const actions: Record<string, unknown> = {
      listPermissionCatalog: { version: 1, items: permissions },
      listDeployments: { version: 1, items: [{ tenantId: 'gabinete-fixture', revision: 4, status: pendingInvitation ? 'onboarding' : 'active', identity, planId: plan.id, planRevision: plan.revision, planName: plan.name, monthlyAmountCents: plan.monthlyAmountCents, dueDay: 10, activatedAt: pendingInvitation ? null : '2026-10-14T12:00:00.000Z', administratorLinked: !pendingInvitation, invitation: { revision: invitationRevision, state: pendingInvitation ? 'pending' : 'accepted', expiresAt: '2026-12-13T12:00:00.000Z' } }] },
      getDeployment: { version: 1, tenantId: 'gabinete-fixture', revision: 4, status: pendingInvitation ? 'onboarding' : 'active', identity: { ...identity, cpf: '52998224725' }, baseYear: 2026, sourceMode: 'public', dueDay: 10, terms: [{ effectiveCompetence: '2026-10', planId: plan.id, planRevision: 2, planName: plan.name, monthlyAmountCents: plan.monthlyAmountCents, permissionIds: required }], activatedAt: pendingInvitation ? null : '2026-10-14T12:00:00.000Z', administratorUid: pendingInvitation ? null : 'synthetic-admin', invitation: { revision: invitationRevision, state: pendingInvitation ? 'pending' : 'accepted', expiresAt: '2026-12-13T12:00:00.000Z', recipient: 'fixture@example.test' }, requirements: [] },
      listInvoices: { version: 1, items: [invoice], totals: { dueCents: invoice.dueCents, paidCents: invoice.paidCents, balanceCents: invoice.balanceCents } },
      getInvoice: { version: 1, invoice, entries: [{ id: 'payment-fixture', kind: 'payment', amountCents: 25000, paidOn: '2026-11-04', authorUid: 'synthetic-admin', observation: 'Parcela registrada em fixture.', createdAt: '2026-11-04T12:00:00.000Z' }] },
      previewPlanChange: { version: 1, effectiveCompetence: '2027-01', removedPermissionIds: ['legislativo.proposicoes.read'], affectedProfiles: [{ id: 'perfil-fixture', removedPermissionIds: ['legislativo.proposicoes.read'] }], affectedUsers: [] },
      inspectOperation: { version: 1, status: 'unknown' },
    };
    if (request.action === 'savePlan' || request.action === 'createDeployment' || request.action === 'recordPayment' || request.action === 'reversePayment' || request.action === 'changePlan' || request.action === 'repriceCabinets' || request.action === 'generateInvoice' || request.action === 'cancelDeployment' || request.action === 'activateDeployment' || request.action === 'configureDeployment' || request.action === 'reissueAdministratorInvitation') {
      if (request.action === 'reissueAdministratorInvitation') invitationRevision += 1;
      return { version: 1, operationId: request.operationId, status: 'completed', resourceId: 'gabinete-fixture', revision: 5, ...(request.action === 'createDeployment' || request.action === 'reissueAdministratorInvitation' ? { token: 'A'.repeat(43), invitationRevision: invitationRevision, expiresAt: '2026-12-13T12:00:00.000Z' } : {}) } as T;
    }
    return actions[request.action] as T;
  },
};
const platformSource = {
  async loadIdentityCatalog(source: 'camara'|'senado') { return [{ ...identity, source }]; },
  async listTenants() { return { items: [], nextCursor: null }; },
  async getTenantActivation() { throw new Error('Not used in C10 fixture'); },
  async mutate() { throw new Error('Not used in C10 fixture'); },
  async inspectOperation() { return { version: 1, status: 'unknown' }; },
} as unknown as PlatformConsoleSource;
const access: MandatoAccessContext = { version: 1, uid: 'synthetic-platform-user', linkedTenantId: null, platformAdmin: true, legacy: { role: 'admin', accessScope: 'full' }, capabilities: ['platform.enter'], workspace: null };
const denied = new URLSearchParams(location.search).has('denied');
const root = createRoot(document.getElementById('root')!);
root.render(<BrowserRouter><PlatformAdmin access={denied ? null : access} uid={denied ? 'ordinary-user' : access.uid} billingSource={billingSource} platformSource={platformSource} showSupportAccess={false}/></BrowserRouter>);
