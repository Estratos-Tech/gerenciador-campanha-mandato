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
  clearAmendmentsCachePrefix,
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

test("marcação global invalida todas as páginas de alerta somente no usuário e tenant alvo", () => {
  writeAmendmentsCache("notification-page",["user-a","tenant-a","amendments",""],{items:[1]});
  writeAmendmentsCache("notification-page",["user-a","tenant-a","programs","cursor"],{items:[2]});
  writeAmendmentsCache("notification-page",["user-b","tenant-a","amendments",""],{items:[3]});
  clearAmendmentsCachePrefix("notification-page",["user-a","tenant-a"]);
  assert.equal(peekAmendmentsCache("notification-page",["user-a","tenant-a","amendments",""]),undefined);
  assert.equal(peekAmendmentsCache("notification-page",["user-a","tenant-a","programs","cursor"]),undefined);
  assert.deepEqual(peekAmendmentsCache("notification-page",["user-b","tenant-a","amendments",""]),{items:[3]});
});

test("invalidação do perfil remove também a cópia da sessão após recarga", async () => {
  const values=new Map();
  globalThis.window={sessionStorage:{
    getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key),key:index=>[...values.keys()][index]??null,
    get length(){return values.size;},
  }};
  try{
    writeAmendmentsCache("beneficiary-profile",["u","tenant",2026,"04092680000171"],{cnpj:"04092680000171"});
    assert.equal(values.size,1);
    const reloaded=await server.ssrLoadModule("/app/amendments-dashboard-cache.ts?profile-reload=1");
    reloaded.clearAmendmentsCachePrefix("beneficiary-profile",["u","tenant",2026]);
    assert.equal(values.size,0);
  }finally{delete globalThis.window;}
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
      rows: [{ amendment: "202699990001",stateFinancials:[],municipalFinancials:[],municipalIndications:[] }],result:{stateFinancialVersion:1,municipalFinancialVersion:1},
    });
    const reloaded = await server.ssrLoadModule(
      "/app/amendments-dashboard-cache.ts?session-reload=1",
    );
    assert.deepEqual(reloaded.peekAmendmentsCache("snapshot", ["usuario-a", "tenant-a", 2026]), {
      rows: [{ amendment: "202699990001",stateFinancials:[],municipalFinancials:[],municipalIndications:[] }],result:{stateFinancialVersion:1,municipalFinancialVersion:1},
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

test("resposta antiga sem DTO municipal não permanece no cache novo",async()=>{
 const scope=['legacy-user','tenant',2026];
 await cachedAmendmentsRead('snapshot',scope,async()=>({rows:[{amendment:'202699990001'}],result:{}}));
 await Promise.resolve();assert.equal(peekAmendmentsCache('snapshot',scope),undefined);
 writeAmendmentsCache('snapshot',scope,{rows:[],result:{stateFinancialVersion:1,municipalFinancialVersion:1}});
 assert.ok(peekAmendmentsCache('snapshot',scope));
});

test('cache estadual recusa resposta municipal antiga sem contrato estadual',async()=>{
 const scope=['legacy-state-user','tenant',2026];
 await cachedAmendmentsRead('snapshot',scope,async()=>({rows:[{municipalFinancials:[],municipalIndications:[]}],result:{municipalFinancialVersion:1}}));
 await Promise.resolve();assert.equal(peekAmendmentsCache('snapshot',scope),undefined);
});
