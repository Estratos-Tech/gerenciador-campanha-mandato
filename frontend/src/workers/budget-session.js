import { deleteApp, initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence, connectAuthEmulator } from "firebase/auth";

const params = new URL(self.location.href).searchParams;
let pendingIdentity;
function documentIdentity() {
  // Restore the current persisted account for each navigation, including immediately after logout.
  if (!pendingIdentity) pendingIdentity = (async () => {
    const app = initializeApp({ apiKey: params.get("key"), projectId: params.get("project"), appId: params.get("app") });
    try {
      const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
      if (params.has("emulator")) connectAuthEmulator(auth, params.get("emulator"), { disableWarnings: true });
      await auth.authStateReady();
      return await auth.currentUser?.getIdToken();
    } finally { await deleteApp(app); }
  })().finally(() => { pendingIdentity = undefined; });
  return pendingIdentity;
}
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.mode !== "navigate" || req.method !== "GET" || url.origin !== self.location.origin ||
      req.headers.get("purpose") === "prefetch" || req.headers.get("sec-purpose")?.includes("prefetch") ||
      (url.pathname !== "/" && !/^\/(dashboard(?:-executivo)?|consulta-emendas)\/?$/.test(url.pathname))) return;
  event.respondWith((async () => {
    let token, timer;
    try {
      token = await Promise.race([documentIdentity(), new Promise(resolve => { timer = setTimeout(resolve, 2500); })]);
    } catch { /* The browser can still restore the ordinary interactive route. */ }
    finally { clearTimeout(timer); }
    if (!token) return fetch(req);
    const headers = new Headers(req.headers);
    headers.set("Authorization", "Bearer " + token);
    return fetch(req.url, { headers, credentials: "same-origin", cache: "no-store", redirect: "error" });
  })());
});
