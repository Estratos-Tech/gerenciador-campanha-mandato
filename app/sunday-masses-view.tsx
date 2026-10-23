'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { Church, Download, ExternalLink, LoaderCircle, MapPinned, Pencil, Plus, RefreshCw, Search, Trash2, UserPlus, UsersRound, X } from 'lucide-react';
import { db, functions } from '@/lib/firebase';
import { catholicCommunities } from '@/lib/catholic-communities-data';
import type { CampaignSource, Person, UserProfile } from '@/lib/campaign-types';
import coordinatesData from '@/lib/catholic-community-coordinates.json';
import regionsData from '@/lib/df-administrative-regions.json';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Schedule = {
  id: string; communityId: string; communityName: string; communityType: 'parish' | 'chapel';
  region: string; address: string; parentParishName?: string; sundayTimes?: string[];
  sourceType?: 'instagram' | 'archdiocese' | 'manual'; sourceUrl?: string; status?: 'verified' | 'pending';
  latitude?: number; longitude?: number;
};
type Assignment = { personId: string; personType: 'leader' | 'supporter' | 'external'; name: string; phone?: string; collaborationType: 'paid' | 'volunteer' | 'unconfirmed'; team: 'ulissis' | 'tatu' | 'joao_cardoso' };
type Mobilization = { id: string; communityId: string; assignments: Assignment[] };
type RosterPerson = Assignment & { churchCommunityId?: string; churchName?: string; churchRegion?: string };
type CollaborationFilter = 'all' | 'paid' | 'volunteer';
type Coordinate = number[];
type RegionFeature = { properties: { ra_nome: string }; geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: Coordinate[][] | Coordinate[][][] } };

const regionFeatures = regionsData.features as unknown as RegionFeature[];
const communityCoordinates = coordinatesData as Record<string, { latitude: number; longitude: number }>;
const communityById = new Map(catholicCommunities.map((community) => [community.id, community]));
const width = 1200;
const height = 720;
const padding = 55;
const normalize = (value = '') => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const rings = (feature: RegionFeature) => feature.geometry.type === 'Polygon' ? feature.geometry.coordinates as Coordinate[][] : (feature.geometry.coordinates as Coordinate[][][]).flat();
const bounds = (feature: RegionFeature) => rings(feature).flat().reduce((box, [x, y]) => ({ minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
const allBounds = regionFeatures.reduce((box, feature) => { const next = bounds(feature); return { minX: Math.min(box.minX, next.minX), maxX: Math.max(box.maxX, next.maxX), minY: Math.min(box.minY, next.minY), maxY: Math.max(box.maxY, next.maxY) }; }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
function point([x, y]: Coordinate, box = allBounds) { const scale = Math.min((width - padding * 2) / (box.maxX - box.minX), (height - padding * 2) / (box.maxY - box.minY)); const rw = (box.maxX - box.minX) * scale; const rh = (box.maxY - box.minY) * scale; return { x: (width - rw) / 2 + (x - box.minX) * scale, y: (height - rh) / 2 + (box.maxY - y) * scale }; }
function path(feature: RegionFeature, box = allBounds) { const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates as Coordinate[][]] : feature.geometry.coordinates as Coordinate[][][]; return polygons.map((polygon) => polygon.map((ring) => ring.map((coordinate, index) => { const p = point(coordinate, box); return `${index ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ') + ' Z').join(' ')).join(' '); }
function center(feature: RegionFeature) { const box = bounds(feature); return [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2] as Coordinate; }
function regionMatches(left = '', right = '') { const a = normalize(left); const b = normalize(right); return a === b || a.includes(b) || b.includes(a); }
function pointInsideRing([x, y]: Coordinate, ring: Coordinate[]) { let inside = false; for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) { const [xi, yi] = ring[current]; const [xj, yj] = ring[previous]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; }
function pointInsideFeature(coordinate: Coordinate, feature: RegionFeature) { const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates as Coordinate[][]] : feature.geometry.coordinates as Coordinate[][][]; return polygons.some((polygon) => pointInsideRing(coordinate, polygon[0]) && !polygon.slice(1).some((hole) => pointInsideRing(coordinate, hole))); }
function mainRing(feature: RegionFeature) {
  return rings(feature).reduce((largest, ring) => {
    const ringBox = ring.reduce((box, [x, y]) => ({ minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    const largestBox = largest.reduce((box, [x, y]) => ({ minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    return (ringBox.maxX - ringBox.minX) * (ringBox.maxY - ringBox.minY) > (largestBox.maxX - largestBox.minX) * (largestBox.maxY - largestBox.minY) ? ring : largest;
  });
}
function schematicPointsInside(feature: RegionFeature, total: number) {
  if (!total) return [];
  const ring = mainRing(feature);
  const box = bounds(feature);
  const candidates: Coordinate[] = [];
  const columns = Math.max(5, Math.ceil(Math.sqrt(total * 3)));
  const rowsCount = Math.max(5, Math.ceil(total * 1.8 / columns));
  for (let row = 1; row <= rowsCount; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const candidate: Coordinate = [
        box.minX + ((column + (row % 2) * .35) / (columns + 1)) * (box.maxX - box.minX),
        box.minY + (row / (rowsCount + 1)) * (box.maxY - box.minY),
      ];
      if (pointInsideRing(candidate, ring)) candidates.push(candidate);
    }
  }
  if (candidates.length < total) return [...candidates, ...Array.from({ length: total - candidates.length }, () => center(feature))];
  const step = candidates.length / total;
  return Array.from({ length: total }, (_, index) => candidates[Math.floor(index * step)]);
}
function spreadNearbyPoints(feature: RegionFeature, basePoints: Coordinate[]) {
  const ring = mainRing(feature);
  const placed: Coordinate[] = [];
  return basePoints.map((base, index) => {
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const layer = Math.floor(attempt / 8) + 1;
      const angle = ((attempt % 8) / 8) * Math.PI * 2 + index * .37;
      const radius = attempt === 0 ? 0 : .0017 * layer;
      const candidate: Coordinate = [base[0] + Math.cos(angle) * radius, base[1] + Math.sin(angle) * radius];
      const hasSpace = placed.every(([x, y]) => Math.hypot(candidate[0] - x, candidate[1] - y) > .0024);
      if (hasSpace && pointInsideRing(candidate, ring)) {
        placed.push(candidate);
        return candidate;
      }
    }
    placed.push(base);
    return base;
  });
}
const regionAliases: Record<string, string[]> = {
  'plano piloto': ['asa norte', 'asa sul', 'vila planalto', 'granja do torto'],
  guara: ['guara i', 'guara ii'],
  'sudoeste/octogonal': ['setor sudoeste', 'octogonal'],
  scia: ['cidade estrutural'],
  'sol nascente e por do sol': ['sol nascente'],
  arniqueira: ['arniqueira', 'areal'],
  'jardim botanico': ['jardim botanico', 'jardins mangueiral'],
  gama: ['gama', 'enjenho das lajes'],
  'sao sebastiao': ['sao sebastiao', 'nucleo rural nova betania'],
  'park way': ['park way', 'parkway'],
  'riacho fundo': ['riacho fundo', 'riacho fundo i'],
  'sobradinho ii': ['sobradinho ii', 'grande colorado'],
};
function officialFeature(region: string) { return regionFeatures.find((feature) => normalize(feature.properties.ra_nome) === normalize(region)); }
function scheduleMatchesRegion(schedule: Schedule, officialRegion: string) {
  const normalizedOfficial = normalize(officialRegion);
  const accepted = regionAliases[normalizedOfficial] ?? [normalizedOfficial];
  const canonicalCommunity = communityById.get(schedule.communityId || schedule.id);
  return accepted.includes(normalize(canonicalCommunity?.region || schedule.region));
}
function displayRegionName(value: string) { return value.toLocaleLowerCase('pt-BR').replace(/(^|[\s/])\p{L}/gu, (letter) => letter.toLocaleUpperCase('pt-BR')); }
function distanceKm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) { const radians = (degrees: number) => degrees * Math.PI / 180; const latitudeDelta = radians(to.latitude - from.latitude); const longitudeDelta = radians(to.longitude - from.longitude); const value = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2; return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value)); }
const teamLabel = { ulissis: 'Ulissis Lima', tatu: 'Tatu (distrital)', joao_cardoso: 'João Cardoso (distrital)' } as const;
const collaborationLabel = (value: Assignment['collaborationType']) => value === 'paid' ? 'Pago' : value === 'volunteer' ? 'Voluntário' : 'Não informado';

function callMusic(musicAction: string, data: Record<string, unknown> = {}) {
  return httpsCallable(functions, 'createPerson')({ action: 'music', musicAction, ...data });
}

export function SundayMassesView({ canManage, onBack, people, sources, staff, tenantId }: { canManage: boolean; onBack: () => void; people: Person[]; sources: CampaignSource[]; staff: UserProfile[]; tenantId: string }) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [mobilizations, setMobilizations] = useState<Mobilization[]>([]);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [type, setType] = useState<'all' | 'parish' | 'chapel'>('all');
  const [collaborationFilter, setCollaborationFilter] = useState<CollaborationFilter>('all');
  const [selected, setSelected] = useState<Schedule | null>(null);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [auditRun, setAuditRun] = useState<any>(null);

  useEffect(() => onSnapshot(query(collection(db, 'sunday_mass_schedules'), where('tenantId', '==', tenantId)), (snapshot) => setSchedules(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Schedule))), [tenantId]);
  useEffect(() => onSnapshot(query(collection(db, 'sunday_mobilizations'), where('tenantId', '==', tenantId)), (snapshot) => setMobilizations(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Mobilization))), [tenantId]);
  useEffect(() => onSnapshot(query(collection(db, 'sunday_mass_runs'), where('tenantId', '==', tenantId), orderBy('startedAt', 'desc'), limit(1)), (snapshot) => setAuditRun(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() })), [tenantId]);
  const roster = useMemo(() => {
    const rows = new Map<string, RosterPerson>();
    const sourcesById = new Map(sources.map((source) => [source.id, source]));
    people.filter((person) => person.status === 'active' && person.participation === 'supporter').forEach((person) => rows.set(`supporter:${person.id}`, {
      personId: person.id, personType: 'supporter', name: person.name, phone: person.phone || '',
      collaborationType: person.collaborationType === 'paid' ? 'paid' : person.collaborationType === 'volunteer' ? 'volunteer' : 'unconfirmed', team: 'ulissis',
      churchCommunityId: person.churchCommunityId, churchName: person.churchName, churchRegion: person.churchRegion,
    }));
    sources.filter((source) => source.active && source.type === 'leader').forEach((source) => rows.set(`leader:${source.id}`, {
      personId: source.id, personType: 'leader', name: source.name, phone: source.phone || '',
      collaborationType: source.collaborationType === 'paid' ? 'paid' : source.collaborationType === 'volunteer' ? 'volunteer' : 'unconfirmed', team: 'ulissis',
      churchCommunityId: source.churchCommunityId, churchName: source.churchName, churchRegion: source.churchRegion,
    }));
    staff.filter((profile) => profile.active && profile.role === 'leader').forEach((profile) => {
      const linkedSource = sourcesById.get(profile.sourceId || profile.leaderId || '');
      if (linkedSource?.active && linkedSource.type === 'leader' && linkedSource.churchCommunityId === profile.churchCommunityId) return;
      rows.set(`leader:staff-${profile.id}`, {
        personId: `staff-${profile.id}`, personType: 'leader', name: profile.name, phone: profile.phone || '',
        collaborationType: linkedSource?.collaborationType === 'paid' ? 'paid' : linkedSource?.collaborationType === 'volunteer' ? 'volunteer' : 'unconfirmed', team: 'ulissis',
        churchCommunityId: profile.churchCommunityId, churchName: profile.churchName, churchRegion: profile.churchRegion,
      });
    });
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [people, sources, staff]);

  const mobilizationMap = useMemo(() => new Map(mobilizations.map((item) => [item.communityId || item.id, item.assignments || []])), [mobilizations]);
  const filteredMobilizationMap = useMemo(() => new Map(mobilizations.map((item) => [item.communityId || item.id, (item.assignments || []).filter((assignment) => collaborationFilter === 'all' || assignment.collaborationType === collaborationFilter)])), [mobilizations, collaborationFilter]);
  const filteredRoster = useMemo(() => roster.filter((person) => collaborationFilter === 'all' || person.collaborationType === collaborationFilter), [roster, collaborationFilter]);
  const basePeopleByCommunity = useMemo(() => {
    const entries = new Map<string, RosterPerson[]>();
    filteredRoster.forEach((person) => {
      if (!person.churchCommunityId) return;
      entries.set(person.churchCommunityId, [...(entries.get(person.churchCommunityId) || []), person]);
    });
    return entries;
  }, [filteredRoster]);
  const basePresence = useMemo(() => new Set(basePeopleByCommunity.keys()), [basePeopleByCommunity]);
  const allSchedules = useMemo(() => {
    const audited = new Map(schedules.map((item) => [item.communityId || item.id, item]));
    return catholicCommunities.map((community) => {
      const auditedSchedule = audited.get(community.id);
      return {
        ...auditedSchedule,
        id: community.id,
        communityId: community.id,
        communityName: community.name,
        communityType: community.type === 'chapel' ? 'chapel' as const : 'parish' as const,
        region: community.region,
        address: community.address,
        parentParishName: community.parentParishName,
      };
    });
  }, [schedules]);
  const regions = useMemo(() => regionFeatures.map((item) => item.properties.ra_nome).sort((a, b) => displayRegionName(a).localeCompare(displayRegionName(b), 'pt-BR')), []);
  const visible = useMemo(() => allSchedules.filter((item) => (region === 'all' || scheduleMatchesRegion(item, region)) && (type === 'all' || item.communityType === type) && normalize(`${item.communityName} ${item.region} ${item.address}`).includes(normalize(search))).sort((a, b) => (a.communityType === b.communityType ? a.communityName.localeCompare(b.communityName, 'pt-BR') : a.communityType === 'parish' ? -1 : 1)), [allSchedules, region, type, search]);
  const coveredCount = allSchedules.filter((item) => basePresence.has(item.communityId || item.id) || (filteredMobilizationMap.get(item.communityId || item.id) || []).length).length;

  async function refresh() { setBusy('refresh'); setMessage('Iniciando a pesquisa em lotes: Instagram primeiro e Arquidiocese como apoio…'); try { const response: any = await callMusic('refreshSundayMasses'); setMessage(`Pesquisa iniciada para ${response.data.locations} locais em ${response.data.totalBatches} lotes. A lista será atualizada automaticamente.`); } catch (error: any) { setMessage(error?.message || 'Não foi possível iniciar a pesquisa dos horários.'); } finally { setBusy(''); } }
  function exportCsv() { const rows = [['Tipo', 'Paróquia/Capela', 'RA', 'Endereço', 'Missas dominicais', 'Pessoas mobilizadas', 'Equipes', 'Fonte'], ...visible.map((item) => { const assignments = mobilizationMap.get(item.communityId || item.id) || []; return [item.communityType === 'parish' ? 'Paróquia' : 'Capela', item.communityName, item.region, item.address, (item.sundayTimes || []).join(' | '), assignments.map((person) => person.name).join(' | '), assignments.map((person) => teamLabel[person.team]).join(' | '), item.sourceUrl || '']; })]; const csv = '\ufeff' + rows.map((row) => row.map((value) => `"${String(value || '').replace(/"/g, '""')}"`).join(';')).join('\r\n'); const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = 'missas-dominicais-e-mobilizacao.csv'; link.click(); URL.revokeObjectURL(link.href); }

  return <>
    <ScheduleDialog schedule={editing} onClose={() => setEditing(null)} />
    <MobilizationDialog schedule={selected} roster={roster} current={selected ? mobilizationMap.get(selected.communityId || selected.id) || [] : []} canManage={canManage} onClose={() => setSelected(null)} />
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="eyebrow">Eventos Católicos · mobilização semanal</p><h1 className="mt-2 text-3xl font-black">Missas dominicais</h1><p className="mt-2 max-w-3xl text-sm text-muted-foreground">Paróquias primeiro, depois capelas. Azul significa que já existe pessoa original da comunidade ou mobilização de domingo; vermelho significa que ainda não há ninguém.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onBack}><Church />Eventos católicos</Button>{canManage && <Button variant="outline" disabled={busy === 'refresh'} onClick={() => void refresh()}>{busy === 'refresh' ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Atualizar horários</Button>}<Button onClick={exportCsv}><Download />Exportar</Button></div></div>
    {message && <p className="mt-4 text-sm font-semibold text-primary">{message}</p>}
    {auditRun && <p className="mt-2 text-xs text-muted-foreground">Pesquisa automática: {auditRun.status === 'running' ? 'em andamento' : auditRun.status === 'completed' ? 'concluída' : auditRun.status === 'completed_with_errors' ? 'concluída com pendências' : auditRun.status} · lotes {auditRun.completedBatches || 0}/{auditRun.totalBatches || 0} · {auditRun.verified || 0} horários confirmados nesta execução.</p>}
    <section className="mt-6 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border bg-card p-5"><p className="text-sm font-bold text-muted-foreground">Locais</p><b className="text-3xl">{allSchedules.length}</b></div><div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-blue-800"><p className="text-sm font-bold">Cobertas no mapa</p><b className="text-3xl">{coveredCount}</b></div><div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800"><p className="text-sm font-bold">Ainda sem pessoas</p><b className="text-3xl">{Math.max(0, allSchedules.length - coveredCount)}</b></div></section>
    <section className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-4"><span className="mr-2 text-sm font-black">Pessoas no mapa:</span><Button size="sm" variant={collaborationFilter === 'all' ? 'default' : 'outline'} onClick={() => setCollaborationFilter('all')}>Ambos</Button><Button size="sm" variant={collaborationFilter === 'paid' ? 'default' : 'outline'} onClick={() => setCollaborationFilter('paid')}>Pagos</Button><Button size="sm" variant={collaborationFilter === 'volunteer' ? 'default' : 'outline'} onClick={() => setCollaborationFilter('volunteer')}>Voluntários</Button><span className="ml-2 text-xs text-muted-foreground">Por padrão, o mapa mostra pagos e voluntários.</span></section>
    <SundayMap schedules={allSchedules} mobilizationMap={filteredMobilizationMap} basePeopleByCommunity={basePeopleByCommunity} region={region} setRegion={setRegion} onSelect={setSelected} />
    <section className="mt-5 grid gap-3 rounded-2xl border bg-card p-4 lg:grid-cols-[1.5fr_1fr_1fr]"><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar paróquia, capela, RA ou endereço" /></div><Select value={region} onValueChange={(value) => setRegion(value || 'all')}><SelectTrigger><SelectValue>{region === 'all' ? 'Todas as RAs' : displayRegionName(region)}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todas as RAs</SelectItem>{regions.map((item) => <SelectItem key={item} value={item}>{displayRegionName(item)}</SelectItem>)}</SelectContent></Select><Select value={type} onValueChange={(value) => setType((value || 'all') as typeof type)}><SelectTrigger><SelectValue>{type === 'parish' ? 'Paróquias' : type === 'chapel' ? 'Capelas' : 'Paróquias e capelas'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Paróquias e capelas</SelectItem><SelectItem value="parish">Paróquias</SelectItem><SelectItem value="chapel">Capelas</SelectItem></SelectContent></Select></section>
    <section className="mt-4 overflow-hidden rounded-2xl border bg-card"><div className="hidden grid-cols-[minmax(220px,1.2fr)_minmax(190px,.8fr)_minmax(240px,1fr)_180px] gap-4 border-b bg-muted/50 px-5 py-3 text-xs font-black uppercase text-muted-foreground lg:grid"><span>Paróquia / capela</span><span>Missas de domingo</span><span>Pessoas mobilizadas</span><span>Ações</span></div>{visible.map((item) => { const assignments = mobilizationMap.get(item.communityId || item.id) || []; const alreadyCovered = basePresence.has(item.communityId || item.id); const covered = alreadyCovered || assignments.length > 0; return <article key={item.id} className="grid gap-3 border-b px-5 py-4 last:border-0 lg:grid-cols-[minmax(220px,1.2fr)_minmax(190px,.8fr)_minmax(240px,1fr)_180px] lg:items-center"><div><div className="flex flex-wrap gap-2"><Badge variant="outline">{item.communityType === 'parish' ? 'Paróquia' : 'Capela'}</Badge><Badge className={covered ? 'bg-blue-600' : 'bg-red-600'}>{assignments.length ? 'Mobilizada para domingo' : alreadyCovered ? 'Já temos gente' : 'Sem pessoas'}</Badge></div><p className="mt-2 font-black">{item.communityName}</p><p className="mt-1 text-xs text-muted-foreground">{item.region} · {item.address}</p></div><div>{item.sundayTimes?.length ? <div className="flex flex-wrap gap-1">{item.sundayTimes.map((time) => <Badge key={time} variant="secondary">{time}</Badge>)}</div> : <div><p className="font-bold text-amber-700">Horário não publicado</p><p className="mt-1 text-xs text-muted-foreground">{item.communityType === 'chapel' ? 'A Arquidiocese não informa horário dominical específico desta capela.' : 'A página da Arquidiocese não informa o horário dominical desta paróquia.'}</p></div>}{item.sourceUrl && <a className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary" href={item.sourceUrl} target="_blank" rel="noreferrer">Ver fonte consultada <ExternalLink className="size-3" /></a>}</div><div>{assignments.length ? <div className="flex flex-wrap gap-1">{assignments.map((person) => <span key={`${person.personType}-${person.personId || person.phone}`} className="rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-900"><b>{person.name}</b> · {teamLabel[person.team]}</span>)}</div> : <p className="text-sm text-muted-foreground">Ninguém mobilizado especificamente para domingo.</p>}</div><div className="flex flex-wrap gap-2">{canManage && <Button size="sm" variant="outline" onClick={() => setEditing(item)}><Pencil />Horários</Button>}<Button size="sm" onClick={() => setSelected(item)}><UsersRound />Mobilizar</Button></div></article>; })}{!visible.length && <p className="p-10 text-center text-sm text-muted-foreground">Nenhum local encontrado.</p>}</section>
  </>;
}

function SundayMap({ schedules, mobilizationMap, basePeopleByCommunity, region, setRegion, onSelect }: { schedules: Schedule[]; mobilizationMap: Map<string, Assignment[]>; basePeopleByCommunity: Map<string, RosterPerson[]>; region: string; setRegion: (value: string) => void; onSelect: (item: Schedule) => void }) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const feature = region === 'all' ? null : officialFeature(region);
  const regionSchedules = feature ? schedules.filter((item) => scheduleMatchesRegion(item, feature.properties.ra_nome)) : [];
  const fallbackPoints = feature ? schematicPointsInside(feature, regionSchedules.length) : [];
  const displayPoints = feature ? spreadNearbyPoints(feature, regionSchedules.map((schedule, index) => {
    const savedCoordinate = Number.isFinite(schedule.latitude) && Number.isFinite(schedule.longitude) ? { latitude: schedule.latitude!, longitude: schedule.longitude! } : undefined;
    const coordinate = savedCoordinate || communityCoordinates[schedule.communityId || schedule.id];
    return coordinate && pointInsideFeature([coordinate.longitude, coordinate.latitude], feature)
      ? [coordinate.longitude, coordinate.latitude] as Coordinate
      : fallbackPoints[index] || center(feature);
  })) : [];
  const detailId = hoveredId || activeId;
  const detail = detailId ? regionSchedules.find((item) => (item.communityId || item.id) === detailId) : undefined;
  const detailCommunityId = detail?.communityId || detail?.id || '';
  const originalPeople = detail ? basePeopleByCommunity.get(detailCommunityId) || [] : [];
  const mobilizedPeople = detail ? mobilizationMap.get(detailCommunityId) || [] : [];

  useEffect(() => {
    setHoveredId(null);
    setActiveId(null);
  }, [region]);

  return <section className="mt-5 overflow-hidden rounded-2xl border bg-card">
    <div className="flex items-center justify-between border-b px-5 py-4"><div><h2 className="font-black">Mapa de mobilização dominical</h2><p className="text-xs text-muted-foreground">A base é a mesma do Mapa Territorial. Os pontos sobrepostos são separados para que nenhuma paróquia ou capela fique escondida.</p></div>{region !== 'all' && <Button size="sm" variant="outline" onClick={() => setRegion('all')}>Todo o DF</Button>}</div>
    <div className="relative h-[560px] overflow-hidden bg-white">
      <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 size-full">{region === 'all' ? regionFeatures.map((item) => {
        const local = schedules.filter((schedule) => scheduleMatchesRegion(schedule, item.properties.ra_nome));
        const covered = local.some((schedule) => (basePeopleByCommunity.get(schedule.communityId || schedule.id) || []).length || (mobilizationMap.get(schedule.communityId || schedule.id) || []).length);
        const c = point(center(item));
        return <g key={item.properties.ra_nome} className="cursor-pointer" onClick={() => setRegion(item.properties.ra_nome)}><path d={path(item)} fill={covered ? '#2563eb' : '#dc2626'} stroke="#fff" strokeWidth="1.5" /><text x={c.x} y={c.y} textAnchor="middle" fill="#fff" stroke="#172554" strokeWidth="2.4" paintOrder="stroke" fontSize="11" fontWeight="900">{item.properties.ra_nome}</text></g>;
      }) : feature ? <path d={path(feature, bounds(feature))} fill="#f8fafc" stroke="#172554" strokeWidth="6" /> : null}</svg>
      {feature && regionSchedules.map((schedule, index) => {
        const communityId = schedule.communityId || schedule.id;
        const p = point(displayPoints[index], bounds(feature));
        const covered = (basePeopleByCommunity.get(communityId) || []).length > 0 || (mobilizationMap.get(communityId) || []).length > 0;
        return <button
          key={schedule.id}
          type="button"
          aria-label={`${schedule.communityType === 'parish' ? 'Paróquia' : 'Capela'} ${schedule.communityName}`}
          title={schedule.communityName}
          onMouseEnter={() => setHoveredId(communityId)}
          onMouseLeave={() => setHoveredId((current) => current === communityId ? null : current)}
          onFocus={() => setHoveredId(communityId)}
          onBlur={() => setHoveredId((current) => current === communityId ? null : current)}
          onClick={() => setActiveId(communityId)}
          style={{ left: `${p.x / width * 100}%`, top: `${p.y / height * 100}%` }}
          className={`absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-lg transition hover:z-10 hover:scale-125 ${covered ? 'bg-blue-600' : 'bg-red-600'}`}
        />;
      })}
      {detail && <aside className="absolute right-3 top-3 z-30 max-h-[500px] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto rounded-2xl border bg-white/95 p-4 shadow-xl backdrop-blur">
        <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-black uppercase tracking-wide text-blue-700">Observação do local</p><h3 className="mt-1 font-black">{detail.communityName}</h3><p className="mt-1 text-xs text-muted-foreground">{detail.communityType === 'parish' ? 'Paróquia' : 'Capela'} · {detail.address}</p></div><button type="button" aria-label="Fechar observação" className="rounded-lg p-1 text-muted-foreground hover:bg-muted" onClick={() => { setHoveredId(null); setActiveId(null); }}><X className="size-4" /></button></div>
        <div className="mt-4 rounded-xl bg-blue-50 p-3"><p className="text-xs font-black text-blue-900">Pessoas originais desta comunidade ({originalPeople.length})</p>{originalPeople.length ? <div className="mt-2 space-y-2">{originalPeople.map((person) => <div key={`${person.personType}-${person.personId}`} className="text-xs text-blue-950"><b>{person.name}</b><span className="text-blue-700"> · {person.personType === 'leader' ? 'Liderança' : 'Apoiador'} · {collaborationLabel(person.collaborationType)}</span></div>)}</div> : <p className="mt-2 text-xs text-blue-800">Nenhuma pessoa original vinculada a este local.</p>}</div>
        <div className="mt-3 rounded-xl bg-slate-50 p-3"><p className="text-xs font-black text-slate-900">Mobilizadas para este domingo ({mobilizedPeople.length})</p>{mobilizedPeople.length ? <div className="mt-2 space-y-2">{mobilizedPeople.map((person) => <div key={`${person.personType}-${person.personId || person.phone}`} className="text-xs"><b>{person.name}</b><span className="text-muted-foreground"> · {teamLabel[person.team]}</span></div>)}</div> : <p className="mt-2 text-xs text-muted-foreground">Ninguém mobilizado especificamente para domingo.</p>}</div>
        <Button className="mt-4 w-full" size="sm" onClick={() => onSelect(detail)}><UsersRound />Mobilizar equipe</Button>
      </aside>}
      <div className="absolute bottom-3 left-3 rounded-xl border bg-white/95 p-3 text-xs shadow"><p className="flex items-center gap-2"><span className="size-3 rounded-full bg-blue-600" />Pessoa original ou mobilização de domingo</p><p className="mt-2 flex items-center gap-2"><span className="size-3 rounded-full bg-red-600" />Ainda não temos ninguém</p><p className="mt-2 text-[11px] text-muted-foreground">Passe o mouse ou clique em um ponto para ver os nomes.</p></div>
    </div>
  </section>;
}

function ScheduleDialog({ schedule, onClose }: { schedule: Schedule | null; onClose: () => void }) {
  const [times, setTimes] = useState(''); const [sourceUrl, setSourceUrl] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { setTimes((schedule?.sundayTimes || []).join(', ')); setSourceUrl(schedule?.sourceUrl || ''); }, [schedule]);
  async function save() { if (!schedule) return; setBusy(true); try { await callMusic('saveSundayMassSchedule', { communityId: schedule.communityId || schedule.id, sundayTimes: times.split(/[,;|]/).map((value) => value.trim()).filter(Boolean), sourceUrl }); onClose(); } finally { setBusy(false); } }
  return <Dialog open={Boolean(schedule)} onOpenChange={(open) => !open && onClose()}><DialogContent><DialogHeader><DialogTitle>Horários de domingo</DialogTitle><DialogDescription>{schedule?.communityName}</DialogDescription></DialogHeader><Label>Horários separados por vírgula</Label><Input value={times} onChange={(event) => setTimes(event.target.value)} placeholder="07h00, 09h00, 18h00" /><Label>Link da fonte</Label><Input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Instagram ou site da Arquidiocese" /><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={busy} onClick={() => void save()}>{busy && <LoaderCircle className="animate-spin" />}Salvar</Button></DialogFooter></DialogContent></Dialog>;
}

function MobilizationDialog({ schedule, roster, current, canManage, onClose }: { schedule: Schedule | null; roster: RosterPerson[]; current: Assignment[]; canManage: boolean; onClose: () => void }) {
  const [selected, setSelected] = useState<Assignment[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'paid' | 'volunteer'>('all');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newTeam, setNewTeam] = useState<Assignment['team']>('ulissis');
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState(10);
  const [suggestionLimit, setSuggestionLimit] = useState<number | null>(null);

  useEffect(() => {
    setSelected(current);
    setSearch('');
    setNewName('');
    setNewPhone('');
    setNewTeam('ulissis');
    setQuantity(10);
    setSuggestionLimit(null);
  }, [schedule, current]);

  const scheduleId = schedule?.communityId || schedule?.id || '';
  const targetCoordinate = scheduleId ? communityCoordinates[scheduleId] : undefined;
  const ordered = roster
    .map((person) => {
      const catalogCommunity = person.churchCommunityId ? communityById.get(person.churchCommunityId) : undefined;
      const personCoordinate = person.churchCommunityId ? communityCoordinates[person.churchCommunityId] : undefined;
      return {
        ...person,
        communityName: person.churchName || catalogCommunity?.name || '',
        communityRegion: person.churchRegion || catalogCommunity?.region || '',
        distanceKm: targetCoordinate && personCoordinate ? distanceKm(targetCoordinate, personCoordinate) : undefined,
      };
    })
    .filter((person) => (filter === 'all' || person.collaborationType === filter) && normalize(`${person.name} ${person.phone} ${person.communityName} ${person.communityRegion}`).includes(normalize(search)))
    .sort((a, b) => {
      const exact = Number(b.churchCommunityId === scheduleId) - Number(a.churchCommunityId === scheduleId);
      if (exact) return exact;
      const distance = (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
      if (distance) return distance;
      const sameRegion = Number(regionMatches(b.communityRegion, schedule?.region || '')) - Number(regionMatches(a.communityRegion, schedule?.region || ''));
      return sameRegion || a.name.localeCompare(b.name, 'pt-BR');
    });
  const localPeople = roster
    .filter((person) => person.churchCommunityId === scheduleId && (filter === 'all' || person.collaborationType === filter))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const localKeys = new Set(localPeople.map((person) => `${person.personType}:${person.personId}`));
  const otherPeople = ordered.filter((person) => !localKeys.has(`${person.personType}:${person.personId}`));
  const shownPeople = suggestionLimit ? ordered.slice(0, suggestionLimit) : otherPeople;

  function selectSuggestions() {
    const suggestions = ordered.slice(0, suggestionLimit || quantity);
    setSelected((current) => {
      const merged = new Map(current.map((person) => [`${person.personType}:${person.personId}`, person]));
      suggestions.forEach((person) => merged.set(`${person.personType}:${person.personId}`, person));
      return [...merged.values()];
    });
  }

  function selectLocalPeople() {
    setSelected((current) => {
      const merged = new Map(current.map((person) => [`${person.personType}:${person.personId}`, person]));
      localPeople.forEach((person) => merged.set(`${person.personType}:${person.personId}`, person));
      return [...merged.values()];
    });
  }

  function toggle(person: Assignment) {
    setSelected((items) => items.some((item) => item.personType === person.personType && item.personId === person.personId)
      ? items.filter((item) => !(item.personType === person.personType && item.personId === person.personId))
      : [...items, person]);
  }
  function removeSelected(person: Assignment) {
    setSelected((items) => items.filter((item) => {
      if (person.personId && item.personId) return !(item.personType === person.personType && item.personId === person.personId);
      return !(item.personType === person.personType && item.phone === person.phone);
    }));
  }
  function addExternal() {
    if (!newName.trim() || !newPhone.replace(/\D/g, '')) return;
    setSelected((items) => [...items, { personId: `external-${Date.now()}`, personType: 'external', name: newName.trim(), phone: newPhone.replace(/\D/g, ''), collaborationType: 'volunteer', team: newTeam }]);
    setNewName('');
    setNewPhone('');
  }
  async function save() {
    if (!schedule) return;
    setBusy(true);
    try {
      await callMusic('saveSundayMobilization', { communityId: scheduleId, communityName: schedule.communityName, assignments: selected });
      onClose();
    } finally { setBusy(false); }
  }

  return <Dialog open={Boolean(schedule)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle>Mobilizar para as missas de domingo</DialogTitle>
        <DialogDescription>{schedule?.communityName} · selecione pagos, voluntários ou cadastre uma pessoa nova.</DialogDescription>
      </DialogHeader>
      <div className="rounded-2xl border bg-muted/30 p-4">
        <p className="text-xs font-black uppercase tracking-wide text-muted-foreground">Local da mobilização</p>
        <p className="mt-1 font-black">{schedule?.communityName}</p>
        <p className="mt-1 text-sm text-muted-foreground">{schedule?.address || 'Endereço não informado'} · {schedule?.region}</p>
        <p className="mt-2 text-xs font-semibold text-blue-800">As sugestões abaixo começam por quem pertence a esta comunidade e depois seguem pela menor distância.</p>
      </div>
      <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-blue-950">Pessoas mobilizadas atualmente ({selected.length})</h3>
            <p className="mt-1 text-xs text-blue-800">Remova quem não participará e clique em Salvar mobilização para confirmar.</p>
          </div>
        </div>
        {selected.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {selected.map((person) => <div key={`${person.personType}-${person.personId || person.phone}`} className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white p-3">
            <div className="min-w-0">
              <p className="truncate font-bold text-blue-950">{person.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{person.personType === 'external' ? 'Fora da base' : person.personType === 'leader' ? 'Liderança' : 'Apoiador'} · {teamLabel[person.team]}</p>
            </div>
            {canManage && <Button type="button" size="sm" variant="outline" className="shrink-0 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => removeSelected(person)}><Trash2 />Remover</Button>}
          </div>)}
        </div> : <p className="mt-3 rounded-xl border border-dashed border-blue-200 bg-white/70 px-3 py-5 text-center text-sm text-muted-foreground">Nenhuma pessoa mobilizada para este local.</p>}
      </section>
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-emerald-950">Pessoas que já temos nesta comunidade ({localPeople.length})</h3>
            <p className="mt-1 text-xs text-emerald-800">Dê preferência a quem já pertence a esta paróquia ou capela.</p>
          </div>
          {canManage && localPeople.length > 0 && <Button type="button" size="sm" variant="outline" className="border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 hover:text-emerald-950" onClick={selectLocalPeople}><UsersRound />Selecionar todas</Button>}
        </div>
        {localPeople.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {localPeople.map((person) => {
            const checked = selected.some((item) => item.personType === person.personType && item.personId === person.personId);
            return <label key={`${person.personType}-${person.personId}`} className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 ${checked ? 'border-emerald-600 ring-1 ring-emerald-500' : 'border-emerald-200'}`}>
              <input type="checkbox" className="mt-1 size-4 accent-emerald-700" checked={checked} disabled={!canManage} onChange={() => toggle(person)} />
              <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b className="text-emerald-950">{person.name}</b>{checked && <Badge className="bg-emerald-700">Selecionada</Badge>}</span><span className="mt-1 block text-xs text-emerald-800">{person.personType === 'leader' ? 'Liderança' : 'Apoiador'} · {collaborationLabel(person.collaborationType)}{person.phone ? ` · ${person.phone}` : ''}</span></span>
            </label>;
          })}
        </div> : <p className="mt-3 rounded-xl border border-dashed border-emerald-200 bg-white/70 px-3 py-5 text-center text-sm text-emerald-800">Ainda não há pessoa da base vinculada diretamente a este local.</p>}
      </section>
      <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
        <h3 className="font-black text-blue-950">Recomendar pessoas por distância</h3>
        <p className="mt-1 text-xs text-blue-800">Escolha a quantidade. O sistema considera o filtro de pagos e voluntários e começa pelas pessoas mais próximas.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-40 space-y-1"><Label htmlFor="sunday-suggestion-quantity">Quantidade</Label><Input id="sunday-suggestion-quantity" type="number" min={1} max={100} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(100, Number(event.target.value) || 1)))} /></div>
          <Button type="button" onClick={() => setSuggestionLimit(quantity)}><MapPinned />Recomendar por distância</Button>
          {suggestionLimit && <><Button type="button" variant="outline" onClick={selectSuggestions}><UsersRound />Selecionar recomendados</Button><Button type="button" variant="ghost" onClick={() => setSuggestionLimit(null)}>Mostrar toda a base</Button></>}
        </div>
        {suggestionLimit && <p className="mt-3 text-sm font-semibold text-blue-900">Mostrando {shownPeople.length} pessoa(s), começando pelas mais próximas.</p>}
      </section>
      <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
        <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nome, telefone ou comunidade" /></div>
        <Select value={filter} onValueChange={(value) => setFilter(value as typeof filter)}><SelectTrigger><SelectValue>{filter === 'paid' ? 'Pagos' : filter === 'volunteer' ? 'Voluntários' : 'Pagos e voluntários'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Pagos e voluntários</SelectItem><SelectItem value="paid">Pagos</SelectItem><SelectItem value="volunteer">Voluntários</SelectItem></SelectContent></Select>
      </div>
      <div className="max-h-80 space-y-2 overflow-y-auto rounded-2xl border p-3">
        {!suggestionLimit && <p className="px-1 pb-1 text-xs font-black uppercase tracking-wide text-muted-foreground">Outras pessoas da base</p>}
        {shownPeople.map((person) => {
          const checked = selected.some((item) => item.personType === person.personType && item.personId === person.personId);
          const exactCommunity = person.churchCommunityId === scheduleId;
          const proximity = exactCommunity ? 'Desta comunidade' : Number.isFinite(person.distanceKm) ? `${person.distanceKm!.toFixed(1)} km` : regionMatches(person.communityRegion, schedule?.region || '') ? 'Mesma RA' : 'Distância indisponível';
          return <label key={`${person.personType}-${person.personId}`} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${checked ? 'border-blue-600 bg-blue-50' : ''}`}>
            <input type="checkbox" className="mt-1 size-4" checked={checked} onChange={() => toggle(person)} />
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b>{person.name}</b><Badge variant={exactCommunity ? 'default' : 'outline'}>{proximity}</Badge></span><span className="mt-1 block text-xs text-muted-foreground">{person.personType === 'leader' ? 'Liderança' : 'Apoiador'} · {collaborationLabel(person.collaborationType)}{person.communityName ? ` · ${person.communityName}` : ''}{person.communityRegion ? ` · ${person.communityRegion}` : ''}</span></span>
          </label>;
        })}
        {!shownPeople.length && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma pessoa encontrada neste filtro.</p>}
      </div>
      {canManage && <section className="rounded-2xl border border-dashed p-4"><h3 className="flex items-center gap-2 font-black"><UserPlus />Nova pessoa fora da base</h3><div className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px_220px_auto]"><Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Nome" /><Input value={newPhone} onChange={(event) => setNewPhone(event.target.value)} placeholder="Telefone" /><Select value={newTeam} onValueChange={(value) => setNewTeam(value as Assignment['team'])}><SelectTrigger><SelectValue>{teamLabel[newTeam]}</SelectValue></SelectTrigger><SelectContent><SelectItem value="ulissis">Ulissis Lima</SelectItem><SelectItem value="tatu">Tatu (distrital)</SelectItem><SelectItem value="joao_cardoso">João Cardoso (distrital)</SelectItem></SelectContent></Select><Button type="button" variant="outline" onClick={addExternal}><Plus />Adicionar</Button></div></section>}
      <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button>{canManage && <Button disabled={busy} onClick={() => void save()}>{busy ? <LoaderCircle className="animate-spin" /> : <MapPinned />}Salvar mobilização ({selected.length})</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>;
}
