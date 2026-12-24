import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { contentQuery } from './mandate-content';

type Query = (input: Record<string, string>) => Promise<unknown>;
const officeCodes = new Set(['1', '3', '5', '6', '7', '8', '11', '13']);
const invalid = (): never => { throw new HttpsError('invalid-argument', 'Consulta eleitoral inválida.'); };

/** The browser supplies only a public TSE selection, never a tenant or authority. */
export function parseElectoralPlansInput(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  const q = input as Record<string, unknown>;
  if (q.version !== 1 || !['proposalCities', 'proposalCandidates', 'proposalDocument'].includes(String(q.action))) invalid();
  const fields = q.action === 'proposalCities' ? ['version', 'action', 'uf'] :
    q.action === 'proposalDocument' ? ['version', 'action', 'office', 'territory', 'id'] :
      ['version', 'action', 'office', 'territory'];
  if (Object.keys(q).some(key => !fields.includes(key))) invalid();
  if (q.action === 'proposalCities') {
    if (typeof q.uf !== 'string' || !/^[a-z]{2}$/.test(q.uf)) invalid();
    return { action: 'proposalCities', uf: q.uf as string };
  }
  if (typeof q.office !== 'string' || !officeCodes.has(q.office)) invalid();
  if (typeof q.territory !== 'string' || !/^(?:[A-Z]{2}|\d{5})$/.test(q.territory)) invalid();
  if (['11', '13'].includes(q.office as string) !== /^\d{5}$/.test(q.territory as string)) invalid();
  if (q.office === '1' && q.territory !== 'BR') invalid();
  if (q.action === 'proposalDocument' && (typeof q.id !== 'string' || !/^\d{1,18}$/.test(q.id))) invalid();
  return { action: q.action as string, office: q.office as string, territory: q.territory as string,
    ...(q.action === 'proposalDocument' ? { id: q.id as string } : {}) };
}

export async function handleMandatoElectoralPlans(
  db: Firestore, uid: string | undefined, input: unknown, enabled = false, query: Query = contentQuery,
) {
  if (!enabled) throw new HttpsError('failed-precondition', 'Planos eleitorais indisponíveis.', { reason: 'POLICY_UNAVAILABLE' });
  const selection = parseElectoralPlansInput(input);
  if (!uid) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  async function authorize() {
    try {
      await db.runTransaction(async tx => {
        const context = await readMandatoAuthorization(db, tx, uid);
        if (context.actor.policyVersion !== 2) throw new HttpsError('permission-denied', 'Operação indisponível para este vínculo.');
        assertMandatoOperationalAction(context.actor, 'legislativo.planos-eleitorais.read', context.tenantId);
      }, { readOnly: true });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  await authorize();
  const result = await query(selection);
  await authorize(); // Revocation during an external TSE request must not return its result.
  return result;
}
