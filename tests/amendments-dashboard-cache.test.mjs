import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  cacheDir: ".local/amendments-dashboard-cache-test",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const {
  cachedAmendmentsRead,
  clearAmendmentsCache,
  peekAmendmentsCache,
  sharedAmendmentsMap,
  writeAmendmentsCache,
} = await server.ssrLoadModule("/app/amendments-dashboard-cache.ts");

test("cache deduplica leituras do mesmo tenant sem compartilhar outro tenant", async () => {
  let calls = 0;
  const load = async () => ({ value: ++calls });
  const first = cachedAmendmentsRead("snapshot-test", ["tenant-a", 2026], load);
  const simultaneous = cachedAmendmentsRead("snapshot-test", ["tenant-a", 2026], load);
  assert.equal(first, simultaneous);
  assert.deepEqual(await first, { value: 1 });
  assert.deepEqual(await cachedAmendmentsRead("snapshot-test", ["tenant-a", 2026], load), {
    value: 1,
  });
  assert.deepEqual(await cachedAmendmentsRead("snapshot-test", ["tenant-b", 2026], load), {
    value: 2,
  });
});

test("cache pode ser atualizado e invalidado explicitamente", async () => {
  writeAmendmentsCache("state-test", ["tenant-a"], { version: "2" });
  assert.deepEqual(peekAmendmentsCache("state-test", ["tenant-a"]), { version: "2" });
  clearAmendmentsCache("state-test", ["tenant-a"]);
  assert.equal(peekAmendmentsCache("state-test", ["tenant-a"]), undefined);
});

test("mapa de detalhes é compartilhado somente dentro do mesmo escopo", () => {
  const first = sharedAmendmentsMap("details-test", ["tenant-a", 2026, "hash-a"]);
  first.set("emenda", Promise.resolve({ id: "detalhe" }));
  assert.equal(
    sharedAmendmentsMap("details-test", ["tenant-a", 2026, "hash-a"]).get("emenda"),
    first.get("emenda"),
  );
  assert.equal(
    sharedAmendmentsMap("details-test", ["tenant-a", 2026, "hash-b"]).has("emenda"),
    false,
  );
});

test("retrato da sessão sobrevive ao reload e permanece isolado por usuário e tenant", async () => {
  const values = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  };
  try {
    writeAmendmentsCache("snapshot", ["usuario-a", "tenant-a", 2026], {
      rows: [{ amendment: "202699990001" }],
    });
    const reloaded = await server.ssrLoadModule(
      "/app/amendments-dashboard-cache.ts?session-reload=1",
    );
    assert.deepEqual(reloaded.peekAmendmentsCache("snapshot", ["usuario-a", "tenant-a", 2026]), {
      rows: [{ amendment: "202699990001" }],
    });
    assert.equal(
      reloaded.peekAmendmentsCache("snapshot", ["usuario-b", "tenant-a", 2026]),
      undefined,
    );
    assert.equal(
      reloaded.peekAmendmentsCache("snapshot", ["usuario-a", "tenant-b", 2026]),
      undefined,
    );
  } finally {
    delete globalThis.window;
  }
});
