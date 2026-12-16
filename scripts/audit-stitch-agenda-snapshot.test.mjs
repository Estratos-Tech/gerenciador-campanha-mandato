import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditAgendaSnapshot } from './audit-stitch-agenda-snapshot.mjs';
import { agendaAuditRow } from './firebase-prod-snapshot.mjs';

test('auditoria conta lacunas sem expor documentos e recusa origem não sanitizada', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agenda-audit-'));
  try {
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ policy: { sanitized: true } }));
    await writeFile(join(directory, 'firestore.ndjson'), [
      { path: 'events/one', data: { tenantId: 'tenant', startsAt: { __snapshotType: 'timestamp', value: '2026-12-08T14:00:00Z' },
        address: 'Endereço alterado', churchCommunityId: 'community', churchAddress: 'Endereço antigo',
        latitude: -15.8, longitude: -47.9 } },
      { path: 'events/two', data: { tenantId: 'tenant', latitude: -15.8 } },
      { path: 'people/three', data: { name: 'Pessoa' } },
    ].map(value => JSON.stringify(value)).join('\n'));
    const result = await auditAgendaSnapshot(directory);
    assert.deepEqual(result, { events: 2, people: 1, sources: 0, missingTenant: 0, unindexedStartsAt: 1,
      missingAddress: 1, incompleteCoordinates: 1, invalidCoordinates: 0,
      validCoordinates: 1, coordinatesWithoutCommunity: 0,
      addressDiffersFromCommunity: 1, snapshotHasEvents: true });
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ policy: { sanitized: false } }));
    await assert.rejects(auditAgendaSnapshot(directory), /snapshot sanitizado/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('recorte mínimo da Agenda preserva contagens e remove dados dos documentos', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agenda-audit-projection-'));
  try {
    const secret = Buffer.alloc(32, 7);
    const rows = [
      agendaAuditRow('events', { tenantId: 'tenant-privado', startsAt: { __snapshotType: 'timestamp', value: '2026-12-08T14:00:00Z' },
        address: 'Rua Particular, 1', churchAddress: 'Rua Particular, 1', churchCommunityId: 'comunidade-privada',
        latitude: -15.8, longitude: -47.9, title: 'Nome privado' }, 1, secret),
      agendaAuditRow('events', { title: 'Outro nome', address: 'Rua Particular, 2', latitude: 200, longitude: -47.9 }, 2, secret),
      agendaAuditRow('people', { name: 'Pessoa privada', phone: '5500000000000' }, 1, secret),
      agendaAuditRow('sources', { name: 'Fonte privada' }, 1, secret),
    ];
    const serialized = JSON.stringify(rows);
    assert.doesNotMatch(serialized, /Nome privado|Outro nome|Pessoa privada|Fonte privada|Rua Particular|5500000000000|tenant-privado|comunidade-privada|-15\.8|-47\.9/);
    assert.equal(rows[0].data.address, rows[0].data.churchAddress);
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ policy: { sanitized: true, agendaOnly: true } }));
    await writeFile(join(directory, 'firestore.ndjson'), rows.map(row => JSON.stringify(row)).join('\n'));
    const result = await auditAgendaSnapshot(directory);
    assert.equal(result.events, 2);
    assert.equal(result.people, 1);
    assert.equal(result.sources, 1);
    assert.equal(result.missingTenant, 1);
    assert.equal(result.unindexedStartsAt, 1);
    assert.equal(result.validCoordinates, 1);
    assert.equal(result.invalidCoordinates, 1);
    assert.equal(result.addressDiffersFromCommunity, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
