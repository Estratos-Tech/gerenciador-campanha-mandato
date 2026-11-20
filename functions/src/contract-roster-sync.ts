import { HttpsError } from 'firebase-functions/v2/https';
import environments from './firebase-environments.json';
import { runtimeProjectId } from './runtime-environment';

const rosterPath = '/api/integrations/campaign/roster-sync';

export function contractRosterSyncEndpoint(env: NodeJS.ProcessEnv = process.env): string {
  const project = runtimeProjectId(env);
  const target = Object.values(environments).find(value => value.projectId === project);
  const configured = env.CONTRACT_ROSTER_SYNC_URL;
  const reject = () => new HttpsError('failed-precondition', 'Configure o endpoint de contratos autorizado para este ambiente.');
  if (!target || !configured || configured !== configured.trim()) throw reject();
  let url: URL;
  try { url = new URL(configured); } catch { throw reject(); }
  const allowed = [
    ...target.hostingSites.flatMap(site => [`https://${site}.web.app`, `https://${site}.firebaseapp.com`]),
    ...target.contractRosterExternalOrigins,
  ];
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      url.pathname !== rosterPath || !allowed.includes(url.origin)) throw reject();
  return url.href;
}

export async function postContractRosterSync(
  requestedBy: string,
  readToken: () => string,
  options: { env?: NodeJS.ProcessEnv; request?: typeof fetch } = {},
): Promise<Response> {
  // Validate before reading any secret or issuing a request. Redirects cannot
  // transfer the POST or its credentials to another environment.
  const endpoint = contractRosterSyncEndpoint(options.env);
  return (options.request ?? fetch)(endpoint, {
    method: 'POST',
    headers: { authorization: `Bearer ${readToken()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ requestedBy }),
    signal: AbortSignal.timeout(280_000),
    redirect: 'error',
  });
}
