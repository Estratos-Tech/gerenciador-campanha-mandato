const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb", storageBucket: "other-project.appspot.com" });
const { getFirestore } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoEventMedia } = require("../lib/mandato-event-media");
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    uid = randomUUID(),
    eventId = randomUUID(),
    registrationId = randomUUID(),
    batch = db.batch();
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role: "admin",
    policyVersion: 1,
    revision: 0,
    profileIds: ["articulacao_territorial"],
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  batch.set(db.doc(`mandatoEvents/${tenant}/events/${eventId}`), {
    schemaVersion: 1,
    active: true,
    rootLeaderId: null,
  });
  const registration = db.doc(
    `mandatoEvents/${tenant}/events/${eventId}/registrations/${registrationId}`,
  );
  batch.set(registration, { state: "registered", consents: { participation: true, photos: true } });
  await batch.commit();
  let puts = 0,
    signs = 0;
  const objects = new Map();
  const store = {
    put: async (path, bytes, mime, hash) => {
      puts++;
      assert.ok(path.startsWith(`mandato-events/${tenant}/${eventId}/`));
      if (objects.has(path)) assert.equal(objects.get(path).hash, hash);
      else objects.set(path, { hash, bytes, mime });
      return { generation: "123" };
    },
    sign: async (path, generation, expiresAt) => {
      signs++;
      assert.equal(generation, "123");
      assert.ok(expiresAt - Date.now() <= 60000);
      return `https://media.example.test/${path}?fixture=temporary`;
    },
  };
  const call = (q) => handleMandatoEventMedia(db, uid, { version: 1, ...q }, true, store);
  const upload = {
    action: "uploadPhoto",
    eventId,
    operationId: randomUUID(),
    base64: Buffer.from([255, 216, 255, 217]).toString("base64"),
    mime: "image/jpeg",
    registrationIds: [registrationId],
    subjectsDeclaration: "listed_participants_only",
  };
  return {
    tenant,
    uid,
    eventId,
    registrationId,
    registration,
    call,
    upload,
    store,
    counts: () => ({ puts, signs }),
  };
}
test("C08 acervo conserva objeto imutável e recusa foto após revogação do consentimento", async () => {
  const f = await setup(),
    first = await f.call(f.upload),
    second = await f.call(f.upload);
  assert.deepEqual(first, second);
  assert.equal(f.counts().puts, 1);
  const link = await f.call({ action: "getPhotoLink", eventId: f.eventId, photoId: first.photoId });
  assert.ok(link.url.startsWith("https://media.example.test/"));
  const metadata = await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/photos/${first.photoId}`)
    .get();
  assert.equal(metadata.get("generation"), "123");
  assert.equal(metadata.get("downloadToken"), undefined);
  assert.equal(metadata.get("url"), undefined);
  assert.equal(
    (await f.call({ action: "listPhotos", eventId: f.eventId })).items[0].subjectEvidence,
    "OPERATOR_DECLARATION",
  );
  const page = await f.call({ action: "listPhotos", eventId: f.eventId });
  assert.equal(page.items[0].subjectCount, 1);
  assert.equal(page.items[0].registrationIds, undefined);
  await f.registration.update({ "consents.photos": false });
  await assert.rejects(
    f.call({ action: "getPhotoLink", eventId: f.eventId, photoId: first.photoId }),
    { code: "failed-precondition" },
  );
  assert.equal(f.counts().signs, 1);
  await assert.rejects(f.call({ ...f.upload, operationId: randomUUID() }), {
    code: "failed-precondition",
  });
});
test("C08 revalida acesso e consentimento depois de operações de Storage", async () => {
  const f = await setup(),
    original = f.store.put;
  f.store.put = async (...args) => {
    const result = await original(...args);
    await f.registration.update({ "consents.photos": false });
    return result;
  };
  await assert.rejects(f.call(f.upload), { code: "failed-precondition" });
  assert.equal(
    (await db.collection(`mandatoEvents/${f.tenant}/events/${f.eventId}/photos`).get()).size,
    0,
  );
  // A private orphan is never published. The same operation can recover after consent is renewed.
  f.store.put = original;
  await f.registration.update({ "consents.photos": true });
  const result = await f.call(f.upload);
  assert.equal(result.status, "completed");
  f.store.sign = async () => {
    await db.doc(`users/${f.uid}`).update({ active: false });
    return "https://media.example.test/withheld";
  };
  await assert.rejects(
    f.call({ action: "getPhotoLink", eventId: f.eventId, photoId: result.photoId }),
    { code: "failed-precondition" },
  );
});
test("C08 não permite escolher bucket, caminho, tenant, reconhecimento ou tipo executável", async () => {
  const f = await setup(),
    other = await setup();
  await assert.rejects(other.call({ ...f.upload }), { code: "not-found" });
  for (const extra of [
    { bucket: "arbitrary" },
    { path: "other" },
    { tenantId: "other" },
    { faceSearch: true },
    { mime: "image/svg+xml" },
    { registrationIds: [], subjectsDeclaration: "listed_participants_only" },
  ])
    await assert.rejects(f.call({ ...f.upload, ...extra }), { code: "invalid-argument" });
  await assert.rejects(
    handleMandatoEventMedia(db, f.uid, { version: 1, action: "listPhotos", eventId: f.eventId }),
    { code: "failed-precondition" },
  );
});

test("C08 recusa bucket de outro ambiente antes de acessar Storage real", async () => {
  const f = await setup();
  await assert.rejects(handleMandatoEventMedia(db, f.uid, { version: 1, ...f.upload }, true), {
    code: "failed-precondition",
  });
  assert.equal(
    (await db.collection(`mandatoEvents/${f.tenant}/events/${f.eventId}/photos`).get()).size,
    0,
  );
});
