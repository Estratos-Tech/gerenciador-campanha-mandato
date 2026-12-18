import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const validPoint = (row) => typeof row.latitude === 'number' && Number.isFinite(row.latitude) &&
  row.latitude >= -90 && row.latitude <= 90 && typeof row.longitude === 'number' &&
  Number.isFinite(row.longitude) && row.longitude >= -180 && row.longitude <= 180;

export function inspectAgendaRow(row, counts) {
  if (row && /^people\/[^/]+$/.test(row.path ?? '')) { counts.people++; return; }
  if (row && /^sources\/[^/]+$/.test(row.path ?? '')) { counts.sources++; return; }
  if (!row || !/^events\/[^/]+$/.test(row.path ?? '')) return;
  const data = row.data ?? {};
  counts.events++;
  if (typeof data.tenantId !== 'string' || !data.tenantId.trim()) counts.missingTenant++;
  if (!data.startsAt || data.startsAt.__snapshotType !== 'timestamp' ||
      !Number.isFinite(Date.parse(data.startsAt.value))) counts.unindexedStartsAt++;
  if (typeof data.address !== 'string' || !data.address.trim()) counts.missingAddress++;
  const hasLatitude = data.latitude != null, hasLongitude = data.longitude != null;
  if (hasLatitude !== hasLongitude) counts.incompleteCoordinates++;
  if (hasLatitude && hasLongitude && !validPoint(data)) counts.invalidCoordinates++;
  if (validPoint(data)) {
    counts.validCoordinates++;
    if (!data.churchCommunityId) counts.coordinatesWithoutCommunity++;
  }
  if (data.churchCommunityId && data.address && data.churchAddress &&
      data.address.trim() !== data.churchAddress.trim()) counts.addressDiffersFromCommunity++;
}

export async function auditAgendaSnapshot(directory) {
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
  if (manifest.policy?.sanitized !== true) throw Error('Use somente snapshot sanitizado.');
  const counts = { events: 0, people: 0, sources: 0, missingTenant: 0, unindexedStartsAt: 0, missingAddress: 0,
    incompleteCoordinates: 0, invalidCoordinates: 0, validCoordinates: 0,
    coordinatesWithoutCommunity: 0, addressDiffersFromCommunity: 0 };
  const stream = createReadStream(resolve(directory, 'firestore.ndjson'), { encoding: 'utf8' });
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    if (line) inspectAgendaRow(JSON.parse(line), counts);
  }
  return { ...counts, snapshotHasEvents: counts.events > 0 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = process.argv[2];
  if (!directory || process.argv.length !== 3) throw Error('Uso: node scripts/audit-stitch-agenda-snapshot.mjs <diretório-sanitizado>');
  const result = await auditAgendaSnapshot(directory);
  console.log(JSON.stringify(result, null, 2));
}
