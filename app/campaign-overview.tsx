import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { MessageCircle, Network, Plus, UsersRound, Vote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PresentationScope } from '@/components/ui/presentation-scope';
import { Disclosure, Metric, PageHeader, StatusMessage } from '@/components/patterns/presentation';
import type { Person, CampaignSource, CampaignGroup, UserProfile } from '@/lib/campaign-types';
import './biblioteca-2.css';

export function RadialCampaignTree({ sources, people, candidateName = 'Campanha' }: { sources: CampaignSource[]; people: Person[]; candidateName?: string }) {
  type LayoutNode = { id: string; name: string; role: string; x: number; y: number; depth: number; parentId: string; branchId: string; count: number };
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [focusedId, setFocusedId] = useState('candidate');
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDistance = useRef(0);
  const center = 600;
  const activePeople = useMemo(() => people.filter((person) => person.status === 'active'), [people]);
  const activeSources = useMemo(() => {
    const sourceIdsWithPeople = new Set(activePeople.map((person) => person.sourceId));
    return sources
      .filter((source) => source.active !== false && (source.type === 'leader' || sourceIdsWithPeople.has(source.id)))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [activePeople, sources]);
  const personById = useMemo(() => new Map(activePeople.map((person) => [person.id, person])), [activePeople]);
  const childMap = useMemo(() => {
    const map = new Map<string, Person[]>();
    activePeople.forEach((person) => {
      const parentId = person.parentId || person.referrerPersonId;
      if (!parentId || !personById.has(parentId)) return;
      const list = map.get(parentId) || [];
      list.push(person);
      map.set(parentId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    return map;
  }, [activePeople, personById]);

  const layout = useMemo(() => {
    const nodes: LayoutNode[] = [];
    const edges: Array<{ from: string; to: string; branchId: string; depth: number }> = [];
    const blades: Array<{ id: string; path: string }> = [];
    const positions = new Map<string, { x: number; y: number; angle: number; radius: number; t: number }>();
    const branchCount = Math.max(activeSources.length, 1);
    const sectorAngle = (Math.PI * 2) / branchCount;
    // A curva permanece evidente mesmo com muitas lideranças: as hélices podem
    // atravessar suavemente o setor vizinho, como as lâminas de um catavento.
    const bladeSweep = Math.max(0.58, Math.min(0.9, sectorAngle * 1.25));
    const innerRadius = 62;
    const outerRadius = 520;

    const pointOnBlade = (baseAngle: number, t: number) => {
      const eased = t * t * (3 - 2 * t);
      const angle = baseAngle - bladeSweep * 0.24 + bladeSweep * eased;
      const radius = innerRadius + (outerRadius - innerRadius) * t;
      return {
        x: center + Math.cos(angle) * radius,
        y: center + Math.sin(angle) * radius,
        angle,
        radius,
        t,
      };
    };

    activeSources.forEach((source, branchIndex) => {
      const baseAngle = -Math.PI / 2 + (branchIndex * Math.PI * 2) / branchCount;
      const bladePoints = Array.from({ length: 25 }, (_, index) => pointOnBlade(baseAngle, index / 24));
      blades.push({
        id: source.id,
        path: bladePoints.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' '),
      });

      const leaderId = `source-${source.id}`;
      const leaderPosition = pointOnBlade(baseAngle, 0.2);
      const branchPeople = activePeople.filter((person) => person.rootLeaderId === source.id || person.sourceId === source.id);
      const roots = branchPeople.filter((person) => {
        const parentId = person.parentId || person.referrerPersonId;
        return !parentId || !personById.has(parentId);
      });
      nodes.push({ id: leaderId, name: source.name, role: source.type === 'leader' ? 'Líder' : 'Origem/campanha', x: leaderPosition.x, y: leaderPosition.y, depth: 1, parentId: 'candidate', branchId: source.id, count: branchPeople.length });
      positions.set(leaderId, leaderPosition);

      roots.forEach((person, rootIndex) => {
        const rootT = roots.length === 1 ? 0.62 : 0.34 + (rootIndex / Math.max(roots.length - 1, 1)) * 0.62;
        const rootPosition = pointOnBlade(baseAngle, rootT);
        const id = `person-${person.id}`;
        const descendantCount = activePeople.filter((candidate) => candidate.ancestorIds?.includes(person.id) || candidate.parentId === person.id || candidate.referrerPersonId === person.id).length;
        nodes.push({ id, name: person.name, role: person.participation === 'supporter' ? 'Apoiador' : 'Eleitor', x: rootPosition.x, y: rootPosition.y, depth: 2, parentId: leaderId, branchId: source.id, count: descendantCount + 1 });
        positions.set(id, rootPosition);

        const addDescendants = (parent: Person, parentNodeId: string, depth: number) => {
          const children = childMap.get(parent.id) || [];
          const parentPosition = positions.get(parentNodeId)!;
          children.forEach((child, childIndex) => {
            const direction = childIndex % 2 === 0 ? 1 : -1;
            const lane = Math.floor(childIndex / 2) + 1;
            const childAngle = parentPosition.angle + direction * lane * Math.min(0.07, sectorAngle * 0.16);
            const childRadius = Math.min(575, parentPosition.radius + 44 + Math.min(depth, 5) * 5);
            const childId = `person-${child.id}`;
            const childX = center + Math.cos(childAngle) * childRadius;
            const childY = center + Math.sin(childAngle) * childRadius;
            const descendants = activePeople.filter((candidate) => candidate.ancestorIds?.includes(child.id) || candidate.parentId === child.id || candidate.referrerPersonId === child.id).length;
            nodes.push({ id: childId, name: child.name, role: child.participation === 'supporter' ? 'Apoiador' : 'Eleitor', x: childX, y: childY, depth, parentId: parentNodeId, branchId: source.id, count: descendants + 1 });
            positions.set(childId, { x: childX, y: childY, angle: childAngle, radius: childRadius, t: Math.min(1, parentPosition.t + 0.1) });
            edges.push({ from: parentNodeId, to: childId, branchId: source.id, depth });
            if (depth < 8) addDescendants(child, childId, depth + 1);
          });
        };
        addDescendants(person, id, 3);
      });
    });
    return { nodes, edges, positions, blades };
  }, [activePeople, activeSources, childMap, personById]);

  const visibleDepth = scale >= 2.15 ? 8 : scale >= 1.45 ? 4 : 2;
  const visibleNodes = layout.nodes.filter((node) => node.depth <= visibleDepth);
  const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
  const focused = focusedId === 'candidate' ? { name: candidateName, role: 'Candidato', count: activePeople.length } : layout.nodes.find((node) => node.id === focusedId);
  const zoom = (next: number) => setScale(Math.max(0.65, Math.min(3.2, next)));
  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDistance.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }
  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      setPan((value) => ({ x: value.x + (event.clientX - previous.x) / scale, y: value.y + (event.clientY - previous.y) / scale }));
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDistance.current) zoom(scale * (distance / pinchDistance.current));
      pinchDistance.current = distance;
    }
  }
  function pointerUp(event: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchDistance.current = 0;
  }

  return (<PresentationScope><TooltipProvider delay={100}>
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="text-lg font-black">Árvore em catavento da campanha</h2><p className="mt-1 text-sm text-muted-foreground">Cada líder ocupa uma hélice fina do mesmo tamanho; seus indicados diretos seguem em uma única linha. Aproxime para revelar quem veio depois deles.</p></div>
        <div className="flex gap-2"><Button type="button" size="icon" variant="outline" aria-label="Aproximar" onClick={() => zoom(scale + 0.25)}><Plus /></Button><Button type="button" size="icon" variant="outline" aria-label="Afastar" onClick={() => zoom(scale - 0.25)}>−</Button><Button type="button" variant="outline" onClick={() => { setScale(1); setPan({ x: 0, y: 0 }); }}>Recentralizar</Button></div>
      </div>
      <div className="relative mx-auto mt-4 aspect-square w-full max-w-[920px] overflow-hidden rounded-full bg-gradient-to-br from-blue-50/70 via-background to-blue-100/40 dark:from-blue-950/20 dark:to-background">
        <svg viewBox="0 0 1200 1200" className="size-full cursor-grab touch-none active:cursor-grabbing" role="group" aria-label="Árvore radial de lideranças, apoiadores e eleitores" onWheel={(event) => { event.preventDefault(); zoom(scale * (event.deltaY < 0 ? 1.12 : 0.9)); }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
          <g transform={`translate(${center + pan.x} ${center + pan.y}) scale(${scale}) translate(${-center} ${-center})`}>
            {layout.blades.map((blade) => <path key={blade.id} d={blade.path} fill="none" className="stroke-blue-300 dark:stroke-blue-800" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            {layout.edges.filter((edge) => edge.depth <= visibleDepth && (edge.from === 'candidate' || visibleNodeIds.has(edge.from)) && visibleNodeIds.has(edge.to)).map((edge) => {
              const from = edge.from === 'candidate' ? { x: center, y: center } : layout.positions.get(edge.from)!;
              const to = layout.positions.get(edge.to)!;
              const middleX = (from.x + to.x) / 2 + (to.y - from.y) * 0.08;
              const middleY = (from.y + to.y) / 2 - (to.x - from.x) * 0.08;
              return <path key={`${edge.from}-${edge.to}`} d={`M ${from.x} ${from.y} Q ${middleX} ${middleY} ${to.x} ${to.y}`} fill="none" className="stroke-border" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
            })}
            {visibleNodes.map((node) => {
              const isLeader = node.depth === 1;
              const radius = isLeader ? 24 : node.depth === 2 ? 9 : 8;
              return <g key={node.id} transform={`translate(${node.x} ${node.y}) scale(${1 / scale})`} className="cursor-pointer" role="button" tabIndex={0} onFocus={() => setFocusedId(node.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setFocusedId(node.id); } }} onMouseEnter={() => setFocusedId(node.id)} onClick={(event) => { event.stopPropagation(); setFocusedId(node.id); }} aria-label={`${node.name}, ${node.role}, ${node.count} na rede`}><title>{`${node.name} · ${node.role} · ${node.count} na rede`}</title><circle r={radius + (isLeader ? 10 : 5)} fill="var(--background)" fillOpacity=".94" /><circle r={radius} fill={isLeader ? '#facc15' : node.role === 'Eleitor' ? '#ede9fe' : '#dbeafe'} stroke={isLeader ? '#a16207' : node.role === 'Eleitor' ? '#8b5cf6' : '#2563eb'} strokeWidth={isLeader ? 4 : 2.5} /><text y="4" textAnchor="middle" fill={isLeader ? '#713f12' : '#172554'} className="pointer-events-none text-[11px] font-black">{node.count}</text></g>;
            })}
            <g transform={`translate(${center} ${center}) scale(${1 / scale})`} className="cursor-pointer" onMouseEnter={() => setFocusedId('candidate')}><circle r="58" className="fill-primary stroke-background" strokeWidth="8" /><text y="-3" textAnchor="middle" className="fill-primary-foreground text-[18px] font-black" textLength={candidateName.length > 9 ? 92 : undefined} lengthAdjust="spacingAndGlyphs">{candidateName}</text><text y="21" textAnchor="middle" className="fill-primary-foreground text-[14px] font-bold">{activePeople.length}</text></g>
          </g>
        </svg>
      </div>
      <div className="mt-3 rounded-xl border bg-muted/30 px-4 py-3 text-sm" aria-live="polite">{focused ? <><b>{focused.name}</b><span className="text-muted-foreground"> · {focused.role} · {focused.count} pessoa(s) na rede</span></> : null}</div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground"><Badge variant="outline">Amarelo: liderança/campanha</Badge><Badge variant="outline">Azul: apoiador</Badge><Badge variant="outline">Roxo: eleitor</Badge><span className="self-center">Zoom atual: {Math.round(scale * 100)}% · níveis visíveis: {visibleDepth}</span></div>
      <Disclosure title="Consultar a rede em lista"><ul className="grid gap-3">{layout.nodes.map(node => <li key={node.id}><Button variant="outline" aria-pressed={focusedId === node.id} onClick={() => setFocusedId(node.id)}>{node.name} · {node.role} · {node.count} na rede</Button><p className="b2-helper">Origem: {node.parentId === 'candidate' ? 'Campanha' : layout.nodes.find(parent => parent.id === node.parentId)?.name || 'Campanha'}</p></li>)}</ul></Disclosure>
    </section>
  </TooltipProvider></PresentationScope>);
}

type DashboardRankingEntry = {
  id: string;
  name: string;
  leaderName: string;
  kind: 'Líder' | 'Origem' | 'Apoiador';
  directCount: number;
  count: number;
};

type DashboardNetworkNode = {
  id: string;
  recordId: string;
  parentId: string | null;
  name: string;
  kind: 'Líder' | 'Campanha/origem' | 'Apoiador' | 'Eleitor';
  participation: 'supporter' | 'voter' | null;
  directCount: number;
  count: number;
};

export type DashboardSummary = {
  metrics: { supporters: number; voters: number; activeOrigins: number; groupClicks: number };
  ranking: DashboardRankingEntry[];
  network: DashboardNetworkNode[];
};

function localDashboardSummary(people: Person[], sources: CampaignSource[]): DashboardSummary {
  const activePeople = people.filter((person) => person.status === 'active');
  const descendantsOf = (personId: string) => activePeople.filter((candidate) =>
    candidate.parentId === personId ||
    candidate.referrerPersonId === personId ||
    candidate.ancestorIds?.includes(personId),
  );
  const ranking: DashboardRankingEntry[] = [
    ...sources.filter((source) => source.active).map((source) => {
      const directCount = activePeople.filter((person) =>
        person.sourceId === source.id && !person.parentId && !person.referrerPersonId,
      ).length;
      return {
        id: `source-${source.id}`,
        name: source.name,
        leaderName: '',
        kind: source.type === 'leader' ? 'Líder' as const : 'Origem' as const,
        directCount,
        count: activePeople.filter((person) =>
          source.type === 'leader'
            ? person.rootLeaderId === source.id || person.sourceId === source.id
            : person.sourceId === source.id,
        ).length,
      };
    }),
    ...activePeople.filter((person) => person.participation === 'supporter').map((person) => ({
      id: `person-${person.id}`,
      name: person.name,
      leaderName: person.sourceName,
      kind: 'Apoiador' as const,
      directCount: activePeople.filter((candidate) => candidate.parentId === person.id || candidate.referrerPersonId === person.id).length,
      count: descendantsOf(person.id).length,
    })),
  ].filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || b.directCount - a.directCount || a.name.localeCompare(b.name, 'pt-BR'));
  const supporters = activePeople.filter((person) => person.participation === 'supporter').length;
  const activePersonIds = new Set(activePeople.map((person) => person.id));
  const network: DashboardNetworkNode[] = [
    ...sources.filter((source) => source.active).map((source) => ({
      id: `source-${source.id}`,
      recordId: source.id,
      parentId: null,
      name: source.name,
      kind: source.type === 'leader' ? 'Líder' as const : 'Campanha/origem' as const,
      participation: null,
      directCount: activePeople.filter((person) => person.sourceId === source.id && !activePersonIds.has(person.parentId || person.referrerPersonId || '')).length,
      count: activePeople.filter((person) => source.type === 'leader' ? person.rootLeaderId === source.id || person.sourceId === source.id : person.sourceId === source.id).length,
    })),
    ...activePeople.map((person) => {
      const parentPersonId = person.parentId || person.referrerPersonId || '';
      return {
        id: `person-${person.id}`,
        recordId: person.id,
        parentId: activePersonIds.has(parentPersonId) ? `person-${parentPersonId}` : `source-${person.sourceId}`,
        name: person.name,
        kind: person.participation === 'supporter' ? 'Apoiador' as const : 'Eleitor' as const,
        participation: person.participation,
        directCount: activePeople.filter((candidate) => candidate.parentId === person.id || candidate.referrerPersonId === person.id).length,
        count: descendantsOf(person.id).length + 1,
      };
    }),
  ];
  return {
    metrics: {
      supporters,
      voters: activePeople.length - supporters,
      activeOrigins: sources.filter((source) => source.active).length,
      groupClicks: activePeople.filter((person) => person.groupClickedAt).length,
    },
    ranking,
    network,
  };
}

function PerformanceBubbles({ nodes }: { nodes: DashboardNetworkNode[] }) {
  const [currentId, setCurrentId] = useState('');
  const [focusedId, setFocusedId] = useState('');
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const current = nodeById.get(currentId) || null;
  const children = nodes
    .filter((node) => current ? node.parentId === current.id : node.parentId === null)
    .sort((a, b) => b.count - a.count || b.directCount - a.directCount || a.name.localeCompare(b.name, 'pt-BR'));
  const available = current ? [current, ...children] : children;
  const visible = available.slice(0, 36);
  const maximum = Math.max(...visible.map((node) => node.count), 1);
  const focused = visible.find((node) => node.id === focusedId) || current || visible[0];
  const colors = ['bg-blue-100 text-blue-950', 'bg-blue-200 text-blue-950', 'bg-blue-400 text-white', 'bg-blue-600 text-white', 'bg-blue-800 text-white'];
  return <article className="rounded-2xl border border-border bg-card p-5">
    <div><h2 className="text-lg font-black">Quem trouxe quem</h2><p className="mt-1 text-sm text-muted-foreground">Começa com as campanhas e lideranças. Clique numa bolha para colocá-la no centro e abrir as pessoas que ela trouxe diretamente.</p></div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant={!current ? 'default' : 'outline'} onClick={() => { setCurrentId(''); setFocusedId(''); }}>Todas as origens</Button>
      {current && <Button type="button" size="sm" variant="outline" onClick={() => { setCurrentId(current.parentId || ''); setFocusedId(''); }}>Voltar um nível</Button>}
      {current && <span className="text-sm text-muted-foreground">Exibindo quem veio de <b className="text-foreground">{current.name}</b></span>}
    </div>
    {visible.length ? <>
      <div className="relative mx-auto mt-5 h-[480px] w-full max-w-[720px] overflow-hidden rounded-full bg-gradient-to-br from-blue-50/80 via-background to-blue-100/50 dark:from-blue-950/30 dark:to-background sm:h-[540px]">
        {visible.map((entry, index) => {
          const ratio = entry.count / maximum;
          const size = Math.round(44 + Math.sqrt(ratio) * 62);
          const colorIndex = Math.min(colors.length - 1, Math.floor(ratio * colors.length));
          let x = 50;
          let y = 50;
          if (index > 0) {
            const rings = [{ capacity: 6, radiusX: 17, radiusY: 17 }, { capacity: 10, radiusX: 29, radiusY: 29 }, { capacity: 12, radiusX: 39, radiusY: 39 }, { capacity: 14, radiusX: 46, radiusY: 46 }];
            let offset = index - 1;
            let ringIndex = 0;
            while (ringIndex < rings.length - 1 && offset >= rings[ringIndex].capacity) {
              offset -= rings[ringIndex].capacity;
              ringIndex += 1;
            }
            const ring = rings[ringIndex];
            const angle = -Math.PI / 2 + (offset * Math.PI * 2) / ring.capacity + ringIndex * 0.22;
            x += Math.cos(angle) * ring.radiusX;
            y += Math.sin(angle) * ring.radiusY;
          }
          return <button
            type="button"
            key={entry.id}
            onMouseEnter={() => setFocusedId(entry.id)}
            onFocus={() => setFocusedId(entry.id)}
            onClick={() => { setFocusedId(entry.id); if (entry.id !== current?.id) setCurrentId(entry.id); }}
            aria-label={`${entry.name}: ${entry.count} pessoas na rede`}
            className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-white/90 font-black shadow-[0_8px_24px_rgba(30,64,175,.22)] ring-2 ring-blue-300 transition-all hover:z-20 hover:scale-110 focus:z-20 focus:scale-110 focus:outline-none focus:ring-4 ${focused?.id === entry.id ? 'z-10 scale-105' : ''} ${colors[colorIndex]}`}
            style={{ left: `${x}%`, top: `${y}%`, width: size, height: size }}
          ><span className="flex min-w-0 flex-col items-center leading-none"><span className={size > 96 ? 'text-2xl' : 'text-sm'}>{entry.count}</span>{size >= 62 && <span className="mt-1 max-w-[90%] truncate text-[10px] font-bold">{entry.name.split(/\s+/)[0]}</span>}</span></button>;
        })}
      </div>
      <div className="mt-3 min-h-12 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        {focused ? <><b>{focused.name}</b><span className="text-muted-foreground"> · {focused.kind} · {focused.count} na rede · {focused.directCount} diretos</span></> : 'Passe o mouse ou clique numa bolha para identificar a pessoa.'}
      </div>
      <Disclosure title="Consultar pessoas deste nível"><ul className="grid gap-2">{available.map(entry => <li key={entry.id}><Button variant="outline" onClick={() => { setFocusedId(entry.id); if (entry.id !== current?.id) setCurrentId(entry.id); }}>{entry.name} · {entry.kind} · {entry.count} na rede · {entry.directCount} diretos</Button></li>)}</ul></Disclosure>
      {available.length > visible.length && <p className="mt-2 text-xs text-muted-foreground">Mostrando os {visible.length} maiores desempenhos deste nível entre {available.length} registros.</p>}
      {current && !children.length && <p className="mt-2 text-sm text-muted-foreground">Esta pessoa ainda não trouxe apoiadores ou eleitores diretamente.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>Rede menor</span>{colors.map((color) => <span key={color} className={`size-5 rounded ${color}`} />)}<span>Rede maior</span></div>
    </> : <p className="mt-5 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">As bolhas aparecerão quando houver indicações cadastradas.</p>}
  </article>;
}

function PerformancePodium({ entries }: { entries: DashboardRankingEntry[] }) {
  const top = entries.slice(0, 3);
  const podiumOrder = [top[1], top[0], top[2]].filter(Boolean) as DashboardRankingEntry[];
  const positionOf = (entry: DashboardRankingEntry) => top.findIndex((item) => item.id === entry.id) + 1;
  return <article className="rounded-2xl border border-border bg-card p-5">
    <h2 className="text-lg font-black">Pódio — quem está puxando gente</h2>
    <p className="mt-1 text-sm text-muted-foreground">O total considera toda a rede formada; “diretos” mostra quem entrou imediatamente por aquela pessoa ou origem.</p>
    {top.length ? <>
      <div className="mt-10 grid gap-3 md:grid-cols-3 md:items-end">
        {podiumOrder.map((entry) => {
          const position = positionOf(entry);
          const height = position === 1 ? 'md:min-h-48' : position === 2 ? 'md:min-h-40' : 'md:min-h-36';
          const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : '🥉';
          return <div key={entry.id} className={`flex ${height} flex-col items-center justify-center rounded-2xl border-2 p-5 text-center shadow-sm ${position === 1 ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/30' : 'border-blue-200 bg-blue-50/50 dark:bg-blue-950/15'}`}>
            <span className="text-3xl" aria-label={`${position}º lugar`}>{medal}</span>
            <b className="mt-2 line-clamp-2">{entry.name}</b>
            <strong className="mt-2 text-4xl text-blue-700 dark:text-blue-300">{entry.count}</strong>
            <span className="mt-1 text-xs text-muted-foreground">na rede · {entry.directCount} diretos</span>
          </div>;
        })}
      </div>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3">Posição e nome</th><th className="px-3 py-3">Perfil</th><th className="px-3 py-3 text-right">Diretos</th><th className="px-3 py-3 text-right">Total na rede</th></tr></thead>
          <tbody className="divide-y">{entries.slice(0, 15).map((entry, index) => <tr key={entry.id}><td className="px-3 py-3"><b>{index + 1}º · {entry.name}</b>{entry.leaderName ? <p className="text-xs text-muted-foreground">{entry.leaderName}</p> : null}</td><td className="px-3 py-3">{entry.kind}</td><td className="px-3 py-3 text-right">{entry.directCount}</td><td className="px-3 py-3 text-right font-black text-primary">{entry.count}</td></tr>)}</tbody>
        </table>
      </div>
    </> : <p className="mt-5 text-sm text-muted-foreground">O pódio aparecerá quando houver indicações cadastradas.</p>}
  </article>;
}

export function Dashboard({ people, sources, groups, profile, canCreate, onNew, campaignSummary, summaryLoading }: {
  people: Person[];
  sources: CampaignSource[];
  groups: CampaignGroup[];
  profile: UserProfile;
  canCreate: boolean;
  onNew: () => void;
  campaignSummary?: DashboardSummary | null;
  summaryLoading?: boolean;
}) {
  const localSummary = useMemo(() => localDashboardSummary(people, sources), [people, sources]);
  const summary = campaignSummary || localSummary;
  return (<PresentationScope><>
    <PageHeader title={<>Olá, {profile.name}.</>} description="Visão do desempenho geral da campanha. Em Apoiadores, cada líder continua vendo somente sua própria árvore." actions={canCreate && <Button onClick={onNew}><Plus />Novo cadastro</Button>} />
    {summaryLoading && <div className="mt-4"><StatusMessage kind="loading" title="Atualizando o desempenho geral…" /></div>}
    <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[[UsersRound, 'Apoiadores', summary.metrics.supporters], [Vote, 'Intenções de voto', summary.metrics.voters], [Network, 'Origens ativas', summary.metrics.activeOrigins], [MessageCircle, 'Cliques em grupos', summary.metrics.groupClicks]].map(([Icon, label, value]: any) => <article key={label} className="b2-surface"><span className="mb-4 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon aria-hidden="true" className="size-5" /></span><Metric label={label} value={value} context="Desempenho da campanha" /></article>)}
    </section>
    <section className="mt-5 space-y-5"><PerformancePodium entries={summary.ranking} /><PerformanceBubbles nodes={summary.network || []} /></section>
    <article className="mt-5 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-black">Grupos da sua equipe</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">{groups.length ? groups.slice(0, 6).map((group) => <div key={group.id} className="rounded-xl border p-3"><div className="flex justify-between text-sm"><b>{group.name}</b><span>{group.memberCount}/{group.capacity}</span></div><Progress className="mt-2" value={(group.memberCount / group.capacity) * 100} /></div>) : <p className="text-sm text-muted-foreground">Os grupos serão criados quando as pessoas clicarem no link personalizado.</p>}</div>
    </article>
  </></PresentationScope>);
}
