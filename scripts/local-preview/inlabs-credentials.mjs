/** Operator-only local test configuration. No serialization, disk, browser storage or database. */
export function createLocalInlabsCredentials({ now = Date.now } = {}) {
  let current;
  function status() {
    if (current && current.until <= now()) current = undefined;
    return { configured: !!current, expiresAt: current ? new Date(current.until).toISOString() : null };
  }
  return {
    status,
    configure(value) {
      current = undefined;
      if (!value || typeof value.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.email.length > 254 ||
          typeof value.password !== 'string' || !value.password || value.password.length > 1024) throw Error('Dados de acesso inválidos.');
      current = { email: value.email.trim(), password: value.password, until: now() + 30 * 60_000 };
      return status();
    },
    async get() {
      if (!status().configured) throw Error('Acesso INLABS não configurado ou expirou neste processo local.');
      return { email: current.email, password: current.password };
    },
    clear() { current = undefined; },
  };
}
