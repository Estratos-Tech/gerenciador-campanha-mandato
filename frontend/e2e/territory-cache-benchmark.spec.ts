import { expect, test } from "@playwright/test";

test.skip(!process.env.BENCH_TERRITORY, "Piloto local com o índice público de municípios.");

test("compara a consulta IBGE–TSE com HTTP aquecido, memória e IndexedDB", async ({ page }) => {
  // Use a clean same-origin document without the app, auth or request interception.
  await page.goto("/data/mandate-history/manifest.json");
  const sample = await page.evaluate(async () => {
    type Reference = { uf: string; tse: string };
    const path = "/data/mandate-history/municipalities.json";
    async function read() {
      const response = await fetch(path, { cache: "force-cache" });
      if (!response.ok) throw Error("Índice indisponível");
      return await response.json() as Record<string, Reference>;
    }
    const data = await read();
    const id = "3509502";
    const name = "pilot-" + crypto.randomUUID();
    function open() {
      return new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("codes");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
    }
    const start = performance.now();
    const db = await open();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("codes", "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore("codes");
        for (const [code, { uf, tse }] of Object.entries(data)) store.put({ uf, tse }, code);
      });
    } finally { db.close(); }
    const setupMs = performance.now() - start;
    const times = { http: [] as number[], indexedDB: [] as number[], memory: [] as number[] };
    try {
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const cached = data[id];
        const t1 = performance.now();
        const fromHttp = (await read())[id];
        const t2 = performance.now();
        const connection = await open();
        let value: Reference;
        try {
          value = await new Promise<Reference>((resolve, reject) => {
            const request = connection.transaction("codes").objectStore("codes").get(id);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        } finally { connection.close(); }
        times.memory.push(t1 - t0);
        times.http.push(t2 - t1);
        times.indexedDB.push(performance.now() - t2);
        if (!value || value.tse !== cached.tse || value.uf !== cached.uf || fromHttp.tse !== value.tse)
          throw Error("Resultado divergente");
      }
      const p75 = (values: number[]) => values.sort((a, b) => a - b)[Math.ceil(values.length * .75) - 1];
      const resources = performance.getEntriesByName(new URL(path, location.href).href) as PerformanceResourceTiming[];
      return { setupMs, count: Object.keys(data).length, httpHits: resources.slice(1).filter(r => !r.transferSize).length,
        p75Ms: { http: p75(times.http), indexedDB: p75(times.indexedDB), memory: p75(times.memory) } };
    } finally { indexedDB.deleteDatabase(name); }
  });
  expect(sample.httpHits).toBe(30);
  console.log("TERRITORY", JSON.stringify(sample));
});
