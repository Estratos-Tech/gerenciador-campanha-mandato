import { FieldPath, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import communityCoordinates from './catholic-community-coordinates.json';
import { catholicCommunities } from './catholic-communities-data';

type Point = { latitude: number; longitude: number };
const coordinates = communityCoordinates as Record<string, Point & { quality?: string }>;
const communities = new Map(catholicCommunities.map(item => [item.id, item]));
const text = (value: unknown, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
function point(value: Record<string, unknown>): Point | null {
  const latitude = value.latitude, longitude = value.longitude;
  return typeof latitude === 'number' && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
    typeof longitude === 'number' && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
    ? { latitude, longitude } : null;
}
function distanceKm(a: Point, b: Point) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude), dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export async function suggestAgendaMobilization(db: Firestore, tenantId: string, event: DocumentSnapshot,
  quantity: number, collaborationFilter: 'all' | 'paid' | 'volunteer', contacts: boolean,
  revalidate: () => Promise<void>) {
  const data = event.data() ?? {};
  const eventCommunityId = text(data.churchCommunityId, 100);
  const community = communities.get(eventCommunityId);
  const address = text(data.address, 400) || text(data.churchAddress, 400);
  const catalogAddressMatches = !!community && address === community.address;
  const eventCoordinates = catalogAddressMatches ? coordinates[eventCommunityId] : undefined;
  const eventPoint = point(data) ?? point(eventCoordinates ?? {});
  if (!eventPoint) throw new HttpsError('failed-precondition', 'Localização indisponível.', { reason: 'EVENT_LOCATION_UNAVAILABLE' });
  const rows: Array<{ personType: 'leader' | 'supporter'; personId: string; name: string; communityId: string;
    collaborationType: 'paid' | 'volunteer'; phone?: string | null }> = [];
  let incomplete = !point(data) && !!eventCoordinates && eventCoordinates.quality !== 'address';
  for (const [collection, personType] of [['sources', 'leader'], ['people', 'supporter']] as const) {
    const snapshot = await db.collection(collection).where('tenantId', '==', tenantId)
      .orderBy(FieldPath.documentId()).limit(2001).get();
    await revalidate();
    if (snapshot.size > 2000) throw new HttpsError('resource-exhausted', 'Elenco excede limite de consulta.', { reason: 'ROSTER_SCAN_LIMIT' });
    for (const doc of snapshot.docs) {
      const row = doc.data();
      if (row.tenantId !== tenantId) throw new HttpsError('unavailable', 'Dados incompatíveis.', { reason: 'DATA_INCOMPATIBLE' });
      const eligible = personType === 'leader' ? row.type === 'leader' && row.active === true :
        row.participation === 'supporter' && row.status === 'active';
      if (!eligible || (collaborationFilter !== 'all' && row.collaborationType !== collaborationFilter)) continue;
      if (row.collaborationType !== 'paid' && row.collaborationType !== 'volunteer') { incomplete = true; continue; }
      const name = text(row.name), communityId = text(row.churchCommunityId, 100);
      if (!name || typeof row.name !== 'string' || row.name.length > 200 || !communityId ||
          !communities.has(communityId)) { incomplete = true; continue; }
      rows.push({ personType, personId: doc.id, name, communityId, collaborationType: row.collaborationType,
        ...(contacts ? { phone: text(row.phone, 40) || null } : {}) });
    }
  }
  const located = rows.flatMap(row => {
    const community = communities.get(row.communityId)!;
    const location = point(coordinates[row.communityId] ?? {});
    if (!location) { incomplete = true; return []; }
    if (coordinates[row.communityId].quality !== 'address') incomplete = true;
    return [{ ...row, community, location, distanceKm: distanceKm(eventPoint, location) }];
  });
  const selected = located.sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name, 'pt-BR') ||
    a.personId.localeCompare(b.personId)).slice(0, quantity);
  const grouped = new Map<string, { id: string; name: string; type: 'parish' | 'chapel'; address: string; region: string;
    latitude: number; longitude: number; distanceKm: number; volunteers: Array<Record<string, unknown>> }>();
  for (const item of selected) {
    const current = grouped.get(item.communityId) ?? { id: item.communityId, name: item.community.name,
      type: item.community.type === 'chapel' ? 'chapel' as const : 'parish' as const,
      address: item.community.address, region: item.community.region, ...item.location,
      distanceKm: item.distanceKm, volunteers: [] };
    current.volunteers.push({ personType: item.personType, personId: item.personId, name: item.name,
      profile: item.personType === 'leader' ? 'Líder' : 'Apoiador', collaborationType: item.collaborationType,
      distanceKm: item.distanceKm, ...(contacts ? { phone: item.phone } : {}) });
    grouped.set(item.communityId, current);
  }
  await revalidate();
  return { event: { id: event.id, title: text(data.title), address, ...eventPoint },
    communities: [...grouped.values()].map(item => ({ ...item, volunteerCount: item.volunteers.length })),
    volunteerCount: rows.length, requestedQuantity: quantity, foundQuantity: selected.length,
    searchedCommunityCount: new Set(rows.map(item => item.communityId)).size, collaborationFilter,
    coverage: incomplete ? 'partial' : 'complete', coverageReason: incomplete ? 'UNLOCATED_OR_INVALID_LEGACY_ROW' : null,
    warnings: incomplete ? ['Parte do elenco não tem dados de localidade suficientes.'] : [] };
}
