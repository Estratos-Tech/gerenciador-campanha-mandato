'use client';

import { PresentationScope } from '@/components/ui/presentation-scope';
import './biblioteca-2.css';
import { useEffect, useMemo, useState } from 'react';
import { Church, Download, LoaderCircle, Maximize2, Minimize2, MapPin, Save, Search, Trash2, UsersRound } from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import type { CampaignSource, CollaborationType, CommunityNote, Person, UserProfile } from '@/lib/campaign-types';
import { functions } from '@/lib/firebase';
import { catholicCommunities, type CatholicCommunity } from '@/lib/catholic-communities-data';
import communityCoordinatesData from '@/lib/catholic-community-coordinates.json';
import dfRegionsData from '@/lib/df-administrative-regions.json';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type TerritoryFilter = 'all' | 'covered' | 'uncovered';
type CollaborationFilter = 'all' | 'paid' | 'volunteer';
type CommunityMember = {
  id: string;
  name: string;
  role: 'Apoiador' | 'Liderança';
  leaderName?: string;
  phone?: string;
  email?: string;
  source?: string;
  collaborationType: CollaborationType;
};

function collaborationLabel(type: CollaborationType) {
  return type === 'paid' ? 'Pago' : type === 'volunteer' ? 'Voluntário' : 'Não informado';
}
type Coordinate = number[];
type RegionFeature = {
  properties: { ra_nome: string; ra_codigo: string };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: Coordinate[][] | Coordinate[][][];
  };
};

const regionFeatures = dfRegionsData.features as unknown as RegionFeature[];
const communityCoordinates = communityCoordinatesData as Record<string, {
  latitude: number;
  longitude: number;
  quality: 'address' | 'approximate';
  matchedAddress: string;
  score: number;
}>;
const viewWidth = 1200;
const viewHeight = 720;
const mapPadding = 58;

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function communityLabel(community: CatholicCommunity) {
  if (community.type === 'chapel') return 'Capela';
  if (community.type === 'pastoral_area') return 'Área pastoral';
  return 'Paróquia';
}

function coordinateRings(feature: RegionFeature): Coordinate[][] {
  return feature.geometry.type === 'Polygon'
    ? (feature.geometry.coordinates as Coordinate[][])
    : (feature.geometry.coordinates as Coordinate[][][]).flat();
}

function featureBounds(feature: RegionFeature) {
  const coordinates = coordinateRings(feature).flat();
  return coordinates.reduce(
    (bounds, [longitude, latitude]) => ({
      minLongitude: Math.min(bounds.minLongitude, longitude),
      maxLongitude: Math.max(bounds.maxLongitude, longitude),
      minLatitude: Math.min(bounds.minLatitude, latitude),
      maxLatitude: Math.max(bounds.maxLatitude, latitude),
    }),
    { minLongitude: Infinity, maxLongitude: -Infinity, minLatitude: Infinity, maxLatitude: -Infinity },
  );
}

const dfMapBounds = regionFeatures.reduce(
  (bounds, feature) => {
    const current = featureBounds(feature);
    return {
      minLongitude: Math.min(bounds.minLongitude, current.minLongitude),
      maxLongitude: Math.max(bounds.maxLongitude, current.maxLongitude),
      minLatitude: Math.min(bounds.minLatitude, current.minLatitude),
      maxLatitude: Math.max(bounds.maxLatitude, current.maxLatitude),
    };
  },
  { minLongitude: Infinity, maxLongitude: -Infinity, minLatitude: Infinity, maxLatitude: -Infinity },
);

function projectedPoint(coordinate: Coordinate, bounds = dfMapBounds) {
  const availableWidth = viewWidth - mapPadding * 2;
  const availableHeight = viewHeight - mapPadding * 2;
  const widthRatio = availableWidth / (bounds.maxLongitude - bounds.minLongitude);
  const heightRatio = availableHeight / (bounds.maxLatitude - bounds.minLatitude);
  const scale = Math.min(widthRatio, heightRatio);
  const renderedWidth = (bounds.maxLongitude - bounds.minLongitude) * scale;
  const renderedHeight = (bounds.maxLatitude - bounds.minLatitude) * scale;
  const offsetX = (viewWidth - renderedWidth) / 2;
  const offsetY = (viewHeight - renderedHeight) / 2;
  return {
    x: offsetX + (coordinate[0] - bounds.minLongitude) * scale,
    y: offsetY + (bounds.maxLatitude - coordinate[1]) * scale,
  };
}

function featurePath(feature: RegionFeature, bounds = dfMapBounds) {
  const polygons = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates as Coordinate[][]]
    : (feature.geometry.coordinates as Coordinate[][][]);
  return polygons.map((polygon) => polygon.map((ring) => ring.map((coordinate, index) => {
    const point = projectedPoint(coordinate, bounds);
    return `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(' ') + ' Z').join(' ')).join(' ');
}

function mainRing(feature: RegionFeature) {
  return coordinateRings(feature).reduce((largest, ring) => {
    const ringBox = ring.reduce((box, [x, y]) => ({ minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    const largestBox = largest.reduce((box, [x, y]) => ({ minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    return (ringBox.maxX - ringBox.minX) * (ringBox.maxY - ringBox.minY) > (largestBox.maxX - largestBox.minX) * (largestBox.maxY - largestBox.minY) ? ring : largest;
  });
}

function pointInsideRing([x, y]: Coordinate, ring: Coordinate[]) {
  let inside = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const [xi, yi] = ring[current];
    const [xj, yj] = ring[previous];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInsideFeature(point: Coordinate, feature: RegionFeature) {
  const polygons = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates as Coordinate[][]]
    : (feature.geometry.coordinates as Coordinate[][][]);
  return polygons.some((polygon) => pointInsideRing(point, polygon[0]) && !polygon.slice(1).some((hole) => pointInsideRing(point, hole)));
}

function featureCenter(feature: RegionFeature) {
  const ring = mainRing(feature);
  const average: Coordinate = [ring.reduce((sum, item) => sum + item[0], 0) / ring.length, ring.reduce((sum, item) => sum + item[1], 0) / ring.length];
  if (pointInsideRing(average, ring)) return average;
  const bounds = featureBounds(feature);
  return [(bounds.minLongitude + bounds.maxLongitude) / 2, (bounds.minLatitude + bounds.maxLatitude) / 2];
}

function schematicPointsInside(feature: RegionFeature, total: number) {
  if (!total) return [];
  const ring = mainRing(feature);
  const bounds = featureBounds(feature);
  const candidates: Coordinate[] = [];
  const columns = Math.max(5, Math.ceil(Math.sqrt(total * 3)));
  const rows = Math.max(5, Math.ceil(total * 1.8 / columns));
  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const point: Coordinate = [
        bounds.minLongitude + ((column + (row % 2) * 0.35) / (columns + 1)) * (bounds.maxLongitude - bounds.minLongitude),
        bounds.minLatitude + (row / (rows + 1)) * (bounds.maxLatitude - bounds.minLatitude),
      ];
      if (pointInsideRing(point, ring)) candidates.push(point);
    }
  }
  if (candidates.length < total) return [...candidates, ...Array.from({ length: total - candidates.length }, () => featureCenter(feature))];
  const step = candidates.length / total;
  return Array.from({ length: total }, (_, index) => candidates[Math.floor(index * step)]);
}

function spreadNearbyPoints(feature: RegionFeature, basePoints: Coordinate[]) {
  const ring = mainRing(feature);
  const placed: Coordinate[] = [];
  return basePoints.map((base, index) => {
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const layer = Math.floor(attempt / 8) + 1;
      const angle = ((attempt % 8) / 8) * Math.PI * 2 + index * 0.37;
      const radius = attempt === 0 ? 0 : 0.0017 * layer;
      const candidate: Coordinate = [base[0] + Math.cos(angle) * radius, base[1] + Math.sin(angle) * radius];
      const hasSpace = placed.every(([x, y]) => Math.hypot(candidate[0] - x, candidate[1] - y) > 0.0024);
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

function communityMatchesRegion(community: CatholicCommunity, officialRegion: string) {
  const normalizedOfficial = normalize(officialRegion);
  const accepted = regionAliases[normalizedOfficial] ?? [normalizedOfficial];
  return accepted.includes(normalize(community.region));
}

function displayRegionName(value: string) {
  return value.toLocaleLowerCase('pt-BR').replace(/(^|[\s/])\p{L}/gu, (letter) => letter.toLocaleUpperCase('pt-BR'));
}

function mapRegionName(value: string) {
  return displayRegionName(value)
    .replace('Sol Nascente E Por Do Sol', 'Sol Nascente')
    .replace('Sudoeste/Octogonal', 'Sudoeste')
    .replace('Setor Complementar De Indústria E Abastecimento', 'SCIA')
    .replace('Núcleo Bandeirante', 'N. Bandeirante');
}

function regionLabelSize(feature: RegionFeature, label: string) {
  const bounds = featureBounds(feature);
  const topLeft = projectedPoint([bounds.minLongitude, bounds.maxLatitude]);
  const bottomRight = projectedPoint([bounds.maxLongitude, bounds.minLatitude]);
  const width = Math.abs(bottomRight.x - topLeft.x);
  const height = Math.abs(bottomRight.y - topLeft.y);
  return Math.max(5.5, Math.min(12, (width * 1.65) / Math.max(label.length, 5), height * 0.28));
}

function downloadCommunityCsv(community: CatholicCommunity, members: CommunityMember[]) {
  if (!members.length) return;
  const escape = (value = '') => `"${value.replace(/"/g, '""')}"`;
  const rows = [
    ['Nome', 'Vínculo', 'Colaboração', 'Líder', 'Telefone', 'E-mail', 'Origem'],
    ...members.map((member) => [member.name, member.role, collaborationLabel(member.collaborationType), member.leaderName ?? '', member.phone ?? '', member.email ?? '', member.source ?? '']),
  ];
  const csv = `\ufeff${rows.map((row) => row.map(escape).join(';')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${normalize(community.name).replace(/[^a-z0-9]+/g, '-')}-pessoas.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TerritoryMapView({ people, sources, staff, notes, canManage }: { people: Person[]; sources: CampaignSource[]; staff: UserProfile[]; notes: CommunityNote[]; canManage: boolean }) {
  const [filter, setFilter] = useState<TerritoryFilter>('all');
  const [collaborationFilter, setCollaborationFilter] = useState<CollaborationFilter>('all');
  const [region, setRegion] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteMessage, setNoteMessage] = useState('');
  const notesByCommunity = useMemo(
    () => new Map(notes.map((item) => [item.communityId, item])),
    [notes],
  );
  const regions = useMemo(() => regionFeatures.map((feature) => feature.properties.ra_nome).sort((a, b) => a.localeCompare(b, 'pt-BR')), []);
  const membersByCommunity = useMemo(() => {
    const entries = new Map<string, CommunityMember[]>();
    const sourcesById = new Map(sources.map((source) => [source.id, source]));
    const staffLeaderBySourceId = new Map<string, string>();
    staff.filter((profile) => profile.active && profile.role === 'leader').forEach((profile) => {
      if (profile.leaderId) staffLeaderBySourceId.set(profile.leaderId, profile.name);
      if (profile.sourceId) staffLeaderBySourceId.set(profile.sourceId, profile.name);
    });
    const add = (communityId: string | undefined, member: CommunityMember) => {
      if (!communityId) return;
      const current = entries.get(communityId) ?? [];
      if (!current.some((item) => item.id === member.id)) entries.set(communityId, [...current, member]);
    };
    people.filter((person) => person.status === 'active' && person.participation === 'supporter').forEach((person) => {
      const leaderSource = [person.rootLeaderId, person.sourceId]
        .map((sourceId) => sourceId ? sourcesById.get(sourceId) : undefined)
        .find((source) => source?.type === 'leader');
      const leaderName = leaderSource?.name
        || (person.rootLeaderId ? staffLeaderBySourceId.get(person.rootLeaderId) : undefined)
        || (person.sourceId ? staffLeaderBySourceId.get(person.sourceId) : undefined);
      add(person.churchCommunityId, {
        id: `person-${person.id}`,
        name: person.name,
        role: 'Apoiador',
        leaderName,
        phone: person.phone,
        source: person.sourceName,
        collaborationType: person.collaborationType ?? 'unconfirmed',
      });
    });
    sources.filter((source) => source.active && source.type === 'leader').forEach((source) =>
      add(source.churchCommunityId, { id: `source-${source.id}`, name: source.name, role: 'Liderança', phone: source.phone, collaborationType: source.collaborationType ?? 'unconfirmed' }),
    );
    staff.filter((profile) => profile.active && profile.role === 'leader').forEach((profile) => {
      const linkedSource = sourcesById.get(profile.sourceId || profile.leaderId || '');
      if (linkedSource?.active && linkedSource.type === 'leader' && linkedSource.churchCommunityId === profile.churchCommunityId) return;
      add(profile.churchCommunityId, { id: `staff-${profile.id}`, name: profile.name, role: 'Liderança', phone: profile.phone, email: profile.email, collaborationType: linkedSource?.collaborationType ?? 'unconfirmed' });
    });
    return entries;
  }, [people, sources, staff]);
  const visibleMembersByCommunity = useMemo(() => {
    if (collaborationFilter === 'all') return membersByCommunity;
    return new Map([...membersByCommunity].map(([communityId, members]) => [
      communityId,
      members.filter((member) => member.collaborationType === collaborationFilter),
    ]));
  }, [membersByCommunity, collaborationFilter]);
  const peopleWithoutCommunity = people.filter((person) => person.status === 'active' && person.participation === 'supporter' && !person.churchCommunityId && (collaborationFilter === 'all' || person.collaborationType === collaborationFilter)).length;
  const rows = useMemo(() => {
    const term = normalize(search);
    return catholicCommunities
      .filter((community) => region === 'all' || communityMatchesRegion(community, region))
      .map((community) => ({ community, members: visibleMembersByCommunity.get(community.id) ?? [] }))
      .filter(({ community, members }) => {
        if (filter === 'covered' && members.length === 0) return false;
        if (filter === 'uncovered' && members.length > 0) return false;
        if (!term) return true;
        return normalize(`${community.name} ${community.region} ${community.address} ${community.parentParishName}`).includes(term);
      })
      .sort((a, b) => b.members.length - a.members.length || a.community.region.localeCompare(b.community.region, 'pt-BR') || a.community.name.localeCompare(b.community.name, 'pt-BR'));
  }, [filter, region, search, visibleMembersByCommunity]);
  const coveredCount = catholicCommunities.filter((community) => (visibleMembersByCommunity.get(community.id) ?? []).length > 0).length;
  const regionalCommunities = catholicCommunities.filter(
    (community) => region === 'all' || communityMatchesRegion(community, region),
  );
  const regionalCoveredCount = regionalCommunities.filter(
    (community) => (visibleMembersByCommunity.get(community.id) ?? []).length > 0,
  ).length;
  const regionStats = useMemo(() => new Map(regionFeatures.map((feature) => {
    const communities = catholicCommunities.filter((community) => communityMatchesRegion(community, feature.properties.ra_nome));
    const covered = communities.filter((community) => (visibleMembersByCommunity.get(community.id) ?? []).length > 0).length;
    const peopleCount = communities.reduce((total, community) => total + (visibleMembersByCommunity.get(community.id) ?? []).length, 0);
    return [feature.properties.ra_nome, { total: communities.length, covered, peopleCount }];
  })), [visibleMembersByCommunity]);
  const selectedCommunity = catholicCommunities.find((community) => community.id === selectedCommunityId);
  const selectedNote = selectedCommunityId ? notes.find((item) => item.communityId === selectedCommunityId) : undefined;
  const selectedNoteAuthor = selectedNote?.updatedByName
    || staff.find((item) => item.id === selectedNote?.updatedBy)?.name
    || 'Usuário do sistema';
  const selectedMembers = selectedCommunityId ? visibleMembersByCommunity.get(selectedCommunityId) ?? [] : [];
  const selectedRegionFeature = region === 'all' ? null : regionFeatures.find((feature) => feature.properties.ra_nome === region) ?? null;
  const selectedRegionPoints = selectedRegionFeature ? schematicPointsInside(selectedRegionFeature, rows.length) : [];
  const selectedDisplayPoints = selectedRegionFeature
    ? spreadNearbyPoints(
        selectedRegionFeature,
        rows.map(({ community }, index) => {
          const located = communityCoordinates[community.id];
          const locatedCoordinate: Coordinate | null = located ? [located.longitude, located.latitude] : null;
          const coordinate: Coordinate = locatedCoordinate && pointInsideFeature(locatedCoordinate, selectedRegionFeature)
            ? locatedCoordinate
            : selectedRegionPoints[index] ?? featureCenter(selectedRegionFeature);
          return coordinate;
        }),
      )
    : [];

  useEffect(() => {
    setNoteDraft(selectedNote?.note ?? '');
    setNoteMessage('');
  }, [selectedCommunityId, selectedNote?.note]);

  async function saveNote() {
    if (!selectedCommunityId || !noteDraft.trim()) return;
    setNoteBusy(true);
    setNoteMessage('');
    try {
      await httpsCallable(functions, 'createPerson')({ action: 'saveCommunityNote', communityId: selectedCommunityId, note: noteDraft });
      setNoteMessage('Observação salva.');
    } catch (error: any) {
      setNoteMessage(error?.message || 'Não foi possível salvar a observação.');
    } finally {
      setNoteBusy(false);
    }
  }

  async function deleteNote() {
    if (!selectedCommunityId || !selectedNote || !window.confirm('Excluir esta observação?')) return;
    setNoteBusy(true);
    setNoteMessage('');
    try {
      await httpsCallable(functions, 'createPerson')({ action: 'deleteCommunityNote', communityId: selectedCommunityId });
      setNoteDraft('');
      setNoteMessage('Observação excluída.');
    } catch (error: any) {
      setNoteMessage(error?.message || 'Não foi possível excluir a observação.');
    } finally {
      setNoteBusy(false);
    }
  }

  return (
    <PresentationScope><>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Presença territorial</p>
          <h1 className="mt-2 text-3xl font-black">Mapa de paróquias e capelas</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Selecione uma cidade/RA para enxergar cada comunidade e quem já atua nela.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{catholicCommunities.length} comunidades</Badge>
          <Badge className="bg-blue-500/12 text-blue-600">{coveredCount} com pessoas</Badge>
        </div>
      </div>

      <section className="mt-6 grid gap-4 lg:grid-cols-[minmax(260px,1.2fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <label className="mb-2 block text-sm font-bold">Cidade / RA</label>
          <Select value={region} onValueChange={(value) => { setRegion(value ?? 'all'); setSelectedCommunityId(null); }}>
            <SelectTrigger className="h-12 w-full"><SelectValue placeholder="Selecione uma região" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo o Distrito Federal</SelectItem>
              {regions.map((item) => <SelectItem key={item} value={item}>{displayRegionName(item)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {[
          ['all', 'Todas', regionalCommunities.length],
          ['covered', 'Com pessoas', regionalCoveredCount],
          ['uncovered', 'Sem pessoas', regionalCommunities.length - regionalCoveredCount],
        ].map(([value, label, count]) => (
          <Button key={String(value)} variant={filter === value ? 'default' : 'outline'} className="h-12 justify-between self-end px-4" onClick={() => setFilter(value as TerritoryFilter)}>
            <span>{label}</span><Badge variant={filter === value ? 'secondary' : 'outline'}>{count}</Badge>
          </Button>
        ))}
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Tipo de colaboração no mapa">
        <span className="mr-1 text-sm font-bold">Mostrar:</span>
        {([['all', 'Ambos'], ['paid', 'Pagos'], ['volunteer', 'Voluntários']] as const).map(([value, label]) => (
          <Button key={value} type="button" size="sm" variant={collaborationFilter === value ? 'default' : 'outline'} aria-pressed={collaborationFilter === value} onClick={() => setCollaborationFilter(value)}>{label}</Button>
        ))}
        <span className="text-xs text-muted-foreground">“Ambos” também mostra cadastros ainda sem classificação.</span>
      </div>

      <section className={`${expanded ? 'fixed inset-3 z-50 mt-0 flex flex-col shadow-2xl' : 'mt-5'} overflow-hidden rounded-2xl border bg-card`}>
        <div className={`relative ${expanded ? 'min-h-0 flex-1' : 'h-[680px] 2xl:h-[760px]'} overflow-hidden bg-white dark:bg-slate-950`}>
          <Button type="button" size="sm" variant="secondary" className="absolute right-4 top-4 z-30 shadow-lg" onClick={() => setExpanded((value) => !value)}>
            {expanded ? <Minimize2 /> : <Maximize2 />}{expanded ? 'Reduzir' : 'Ampliar mapa'}
          </Button>
          {region === 'all' && hoveredRegion && (() => {
            const stats = regionStats.get(hoveredRegion) ?? { total: 0, covered: 0, peopleCount: 0 };
            return <div className="absolute left-4 top-4 z-30 rounded-2xl border bg-background/95 p-4 shadow-xl backdrop-blur"><p className="text-xs font-black uppercase tracking-wider text-primary">RA {mapRegionName(hoveredRegion)}</p><p className="mt-1 text-2xl font-black">{stats.covered}/{stats.total}</p><p className="text-xs text-muted-foreground">paróquias e capelas com pessoas</p>{stats.peopleCount > 0 && <p className="mt-2 text-xs font-semibold">{stats.peopleCount} liderança(s) ou apoiador(es)</p>}</div>;
          })()}
          <svg viewBox={`0 0 ${viewWidth} ${viewHeight}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 size-full" role="img" aria-label={region === 'all' ? 'Mapa das Regiões Administrativas do Distrito Federal' : `Mapa da Região Administrativa ${displayRegionName(region)}`}>
            {region === 'all' ? regionFeatures.map((feature) => {
              const officialName = feature.properties.ra_nome;
              const stats = regionStats.get(officialName) ?? { total: 0, covered: 0, peopleCount: 0 };
              const center = projectedPoint(featureCenter(feature));
              const compactName = mapRegionName(officialName);
              return (
                <g key={officialName} className="cursor-pointer" onMouseEnter={() => setHoveredRegion(officialName)} onMouseLeave={() => setHoveredRegion(null)} onFocus={() => setHoveredRegion(officialName)} onBlur={() => setHoveredRegion(null)} onClick={() => { setRegion(officialName); setSelectedCommunityId(null); setHoveredRegion(null); }} role="button" tabIndex={0} aria-label={`Abrir RA ${compactName}, ${stats.covered} de ${stats.total} comunidades com pessoas`}>
                  <path d={featurePath(feature)} fill={stats.covered > 0 ? '#1d4ed8' : '#172554'} stroke="#ffffff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" className="transition hover:fill-blue-600" />
                  <text x={center.x} y={center.y} textAnchor="middle" dominantBaseline="middle" fill="white" stroke="#172554" strokeWidth="2.8" paintOrder="stroke" fontSize={regionLabelSize(feature, compactName)} fontWeight="850" className="pointer-events-none uppercase">
                    {compactName}
                  </text>
                  <title>{`RA ${compactName}: ${stats.covered}/${stats.total} paróquias e capelas com pessoas`}</title>
                </g>
              );
            }) : selectedRegionFeature ? (
              <>
                <path d={featurePath(selectedRegionFeature, featureBounds(selectedRegionFeature))} fill="#ffffff" stroke="#172554" strokeWidth="7" vectorEffect="non-scaling-stroke" />
                <text x={viewWidth / 2} y="54" textAnchor="middle" fill="#172554" fontSize="28" fontWeight="900">RA {displayRegionName(region)}</text>
              </>
            ) : null}
          </svg>

          {region !== 'all' && selectedRegionFeature && rows.map(({ community, members }, index) => {
            const located = communityCoordinates[community.id];
            const communityNote = notesByCommunity.get(community.id);
            const locatedInRegion = Boolean(located && pointInsideFeature([located.longitude, located.latitude], selectedRegionFeature));
            const coordinate = selectedDisplayPoints[index] ?? featureCenter(selectedRegionFeature);
            const point = projectedPoint(coordinate, featureBounds(selectedRegionFeature));
            const covered = members.length > 0;
            return (
              <button key={community.id} type="button" onClick={() => setSelectedCommunityId(community.id)} style={{ left: `${(point.x / viewWidth) * 100}%`, top: `${(point.y / viewHeight) * 100}%` }} className={`group absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-lg transition hover:z-30 hover:scale-125 focus:z-30 focus:outline-none focus:ring-4 ${covered ? 'size-5 bg-blue-600 focus:ring-blue-500/30' : 'size-4 bg-red-600 focus:ring-red-500/30'}`} aria-label={`${community.name}: ${members.length} pessoa(s)`}>
                <span className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 hidden w-64 -translate-x-1/2 rounded-xl bg-slate-950 p-3 text-left text-white shadow-xl group-hover:block group-focus:block">
                  <b className="block">{community.name}</b><span className="mt-1 block text-xs text-slate-300">{communityLabel(community)} · RA {displayRegionName(region)}</span>
                  <span className="mt-1 block text-xs text-slate-400">{locatedInRegion ? 'Posição aproximada pelo endereço' : 'Endereço sem coordenada validada; ponto distribuído dentro da RA'}</span>
                  {members.length ? <span className="mt-2 block text-xs">{members.slice(0, 6).map((member) => member.role === 'Apoiador' ? `${member.name} — ${member.leaderName || 'não vinculado'}` : `${member.name} (${member.role})`).join(', ')}{members.length > 6 ? ` e mais ${members.length - 6}` : ''}</span> : <span className="mt-2 block text-xs text-red-200">Nenhuma liderança ou apoiador</span>}
                  {communityNote?.note && <span className="mt-2 block whitespace-pre-wrap border-t border-white/20 pt-2 text-xs text-amber-100"><b className="text-white">Observação:</b> {communityNote.note}</span>}
                  {members.length > 0 && <span className="mt-2 block text-xs text-blue-200">Clique para ver e exportar</span>}
                </span>
              </button>
            );
          })}

          <div className="absolute bottom-3 left-3 z-20 rounded-xl border bg-background/95 p-3 text-xs shadow-lg backdrop-blur">
            {region === 'all' ? <p>Clique no nome de uma RA para abrir suas paróquias e capelas.</p> : <><p className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-blue-600" /> Com liderança ou apoiador</p><p className="mt-2 flex items-center gap-2"><span className="size-2.5 rounded-full bg-red-600" /> Sem ninguém alocado</p></>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
          <span>Limites oficiais das Regiões Administrativas do DF.</span><span>{region === 'all' ? 'Os nomes aparecem dentro de cada RA.' : 'Os pontos ficam dentro da RA, sem indicar o endereço exato.'}</span>
        </div>
      </section>

      {selectedCommunity && (
        <section className="mt-4 rounded-2xl border border-blue-500/30 bg-blue-500/8 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-xs font-black uppercase tracking-wider text-blue-600">Comunidade selecionada</p><h2 className="mt-1 text-xl font-black">{selectedCommunity.name}</h2><p className="mt-1 text-sm text-muted-foreground">{communityLabel(selectedCommunity)} · RA {selectedCommunity.region}</p><p className="mt-2 text-sm text-muted-foreground">{selectedCommunity.address}</p></div>
            <Button disabled={!selectedMembers.length} onClick={() => downloadCommunityCsv(selectedCommunity, selectedMembers)}><Download />Exportar pessoas ({selectedMembers.length})</Button>
          </div>
          {selectedMembers.length ? <div className="mt-4 grid gap-2 sm:grid-cols-2">{selectedMembers.map((member) => <div key={member.id} className="rounded-xl border bg-background/80 p-3"><p><b>{member.name}</b>{member.role === 'Apoiador' && <span className="text-sm text-muted-foreground"> · <b className="text-foreground">{member.leaderName || 'não vinculado'}</b></span>}</p><p className="mt-1 text-xs text-muted-foreground">{member.role} · {collaborationLabel(member.collaborationType)}{member.phone ? ` · ${member.phone}` : ''}</p></div>)}</div> : <p className="mt-4 rounded-xl bg-background/70 p-4 text-sm text-muted-foreground">Nenhuma liderança ou apoiador corresponde a este filtro nesta comunidade.</p>}
          <div className="mt-4 rounded-xl border bg-background/80 p-4">
            <p className="text-sm font-black">Observação da paróquia/capela</p>
            {selectedNote && <p className="mt-1 text-xs text-muted-foreground">Última atualização por <b>{selectedNoteAuthor}</b>{selectedNote.updatedAt ? ` em ${selectedNote.updatedAt.toDate().toLocaleString('pt-BR')}` : ''}.</p>}
            {canManage ? (
              <>
                <Textarea className="mt-3 min-h-28" maxLength={1500} value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Digite uma observação sobre esta paróquia ou capela..." />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button type="button" onClick={saveNote} disabled={noteBusy || !noteDraft.trim()}>{noteBusy ? <LoaderCircle className="animate-spin" /> : <Save />}Salvar observação</Button>
                  {selectedNote && <Button type="button" variant="destructive" onClick={deleteNote} disabled={noteBusy}><Trash2 />Excluir observação</Button>}
                  {noteMessage && <span className="text-sm text-muted-foreground">{noteMessage}</span>}
                </div>
              </>
            ) : selectedNote ? <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{selectedNote.note}</p> : <p className="mt-3 text-sm text-muted-foreground">Nenhuma observação cadastrada.</p>}
          </div>
        </section>
      )}

      {peopleWithoutCommunity > 0 && <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm"><MapPin className="mt-0.5 size-5 shrink-0 text-amber-600" /><div><b>{peopleWithoutCommunity} apoiador(es) ainda sem paróquia ou capela informada.</b><p className="mt-1 text-muted-foreground">Eles não foram posicionados no mapa para evitar informação incorreta.</p></div></div>}

      <div className="relative mt-7 max-w-lg"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar paróquia, capela, RA ou endereço" className="pl-10" /></div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {rows.map(({ community, members }) => {
          const isSelected = selectedCommunityId === community.id;
          return (
            <button
              type="button"
              key={community.id}
              aria-pressed={isSelected}
              onClick={() => setSelectedCommunityId(community.id)}
              className={`rounded-2xl border bg-card p-4 text-left transition hover:border-primary/45 hover:shadow-md ${
                isSelected
                  ? 'border-blue-600 ring-2 ring-blue-100 shadow-md'
                  : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${members.length ? 'bg-blue-500/12 text-blue-600' : 'bg-red-500/10 text-red-600'}`}><Church className="size-5" /></span><div className="min-w-0"><h2 className="font-black">{community.name}</h2><p className="mt-1 text-xs font-semibold text-primary">{communityLabel(community)} · RA {community.region}</p></div></div><Badge className={members.length ? 'bg-blue-500/12 text-blue-600' : 'bg-red-500/10 text-red-600'}><UsersRound className="size-3.5" /> {members.length}</Badge></div>
              <p className="mt-3 text-sm text-muted-foreground">{community.address}</p>{community.parentParishName && <p className="mt-2 text-xs text-muted-foreground">Paróquia responsável: {community.parentParishName}</p>}
            </button>
          );
        })}
      </div>
      {!rows.length && <div className="mt-5 rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma comunidade encontrada com este filtro.</div>}
    </></PresentationScope>
  );
}
