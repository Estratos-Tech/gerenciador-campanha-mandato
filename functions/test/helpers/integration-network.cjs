// Preload only in integration tests. Real network is limited to loopback/Unix
// fixtures. An unexpected external attempt fails the file even if code catches it.
// Google SDKs probe GCE metadata even when Firestore uses an emulator. Disable
// discovery before any SDK import; explicit metadata access is still denied.
process.env.METADATA_SERVER_DETECTION = 'none';
const net = require('node:net');
const dns = require('node:dns');
const violations = new Set();
function loopback(host) {
  const value = String(host).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return value === 'localhost' || value === '::1' ||
    (net.isIP(value) === 4 && value.startsWith('127.'));
}
function deny(kind, host) {
  const label = /^[a-z0-9.:[\]-]+$/i.test(String(host)) ? String(host) : 'invalid-host';
  violations.add(`${kind}:${label}`);
  throw new Error(`Unmocked external network request blocked (${kind}:${label}).`);
}
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  let url;
  try { url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url); }
  catch { return deny('fetch', 'invalid-address'); }
  if (!['http:', 'https:'].includes(url.protocol) || !loopback(url.hostname)) return deny('fetch', url.hostname);
  // Local fixtures may return manual redirects, but cannot automatically forward
  // a request to an external service through the native Fetch implementation.
  const redirect = init?.redirect ?? (typeof input === 'object' ? input.redirect : undefined);
  return originalFetch(input, { ...init, redirect: redirect === 'manual' ? 'manual' : 'error' });
};
const originalConnect = net.Socket.prototype.connect;
function connectionHost(args) {
  const first = args[0];
  if (Array.isArray(first)) return connectionHost(first);
  if (first && typeof first === 'object') return first.path ? null : first.host ?? first.hostname ?? 'localhost';
  if (typeof first === 'string' && !/^\d+$/.test(first)) return null; // Unix fixture
  return typeof args[1] === 'string' ? args[1] : 'localhost';
}
net.Socket.prototype.connect = function (...args) {
  const host = connectionHost(args);
  if (host !== null && !loopback(host)) return deny('socket', host);
  return Reflect.apply(originalConnect, this, args);
};
for (const api of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const name of ['lookup','resolve','resolve4','resolve6','resolveAny','resolveCname','resolveMx','resolveNaptr','resolveNs','resolvePtr','resolveSoa','resolveSrv','resolveTxt','reverse']) {
    if (typeof api[name] !== 'function') continue;
    const original = api[name];
    api[name] = function (host, ...args) {
      if (!loopback(host)) return deny('dns', host);
      return Reflect.apply(original, this, [host, ...args]);
    };
  }
}
let reported = false;
process.on('beforeExit', () => {
  if (reported || !violations.size) return;
  reported = true;
  console.error(`Integration network violations: ${[...violations].join(', ')}`);
  process.exitCode ||= 1;
});
