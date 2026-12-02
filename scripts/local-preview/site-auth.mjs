const denied = (httpStatus = 403) => Object.assign(Error(httpStatus === 401 ? 'Entre com uma conta da homologação.' : 'A consulta exige administração do próprio cliente ativo.'), { httpStatus });

/** Uses the browser's identity and Firestore rules; never uses Admin credentials or database writes. */
export function createSiteResearchAuthorization({ projectId, apiKey, fetcher = fetch }) {
  if (projectId !== 'campanha-ulissis-lima-hml' || !apiKey) throw Error('A prévia integrada exige configuração real de homologação.');
  return async (req, data) => {
    try {
    const authorization = req.headers.authorization;
    if (typeof authorization !== 'string' || !/^Bearer [^\s]{1,16000}$/.test(authorization)) throw denied(401);
    if (typeof data.tenantId !== 'string' || !/^[-\w]{1,100}$/.test(data.tenantId)) throw denied();
    const response = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: authorization.slice(7) }),
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) { await response.body?.cancel(); throw denied(401); }
    const uid = (await response.json()).users?.[0]?.localId;
    if (typeof uid !== 'string' || !/^[-\w]{1,128}$/.test(uid)) throw denied(401);
    const owner = `${data.tenantId}:${uid}`;
    if (data.researchAction === 'officialClose') return owner;
    const read = async path => {
      const result = await fetcher(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
        method: 'GET', headers: { Authorization: authorization }, redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (!result.ok) { await result.body?.cancel(); throw denied(); }
      return (await result.json()).fields || {};
    };
    const profile = await read(`users/${uid}`);
    if (profile.active?.booleanValue !== true || profile.role?.stringValue !== 'admin' ||
        profile.accessScope?.stringValue === 'territory_agenda' || profile.tenantId?.stringValue !== data.tenantId) throw denied();
    const tenant = await read(`tenants/${data.tenantId}`);
    if (tenant.status?.stringValue !== 'active') throw denied();
    return owner;
    } catch (error) {
      if ([401, 403].includes(error?.httpStatus)) throw error;
      throw denied();
    }
  };
}
