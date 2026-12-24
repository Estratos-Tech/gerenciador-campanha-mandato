'use client';
import { SpatialButton } from '@/design-system';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { layoutMapLabels, type Point } from '@/lib/territory-map-labels';
export const UF_IDS: Record<string, string> = {
  ro: '11',
  ac: '12',
  am: '13',
  rr: '14',
  pa: '15',
  ap: '16',
  to: '17',
  ma: '21',
  pi: '22',
  ce: '23',
  rn: '24',
  pb: '25',
  pe: '26',
  al: '27',
  se: '28',
  ba: '29',
  mg: '31',
  es: '32',
  rj: '33',
  sp: '35',
  pr: '41',
  sc: '42',
  rs: '43',
  ms: '50',
  mt: '51',
  go: '52',
  df: '53',
};
export type GeoFeature = {
  type: string;
  properties: Record<string, string>;
  geometry: { type: string; coordinates: any[] };
};
const EMPTY_HIGHLIGHTS: readonly string[] = [];
const FULL_VIEW = '0 0 760 580';

const TerritoryOutline = memo(function TerritoryOutline({
  id, d, name, decorative, selected, highlighted, onSelect,
}: {
  id: string;
  d: string;
  name: string;
  decorative: boolean;
  selected: boolean;
  highlighted: boolean;
  onSelect: (id: string) => void;
}) {
  if (decorative) return <path d={d} />;
  return (
    <path
      d={d}
      role="button"
      tabIndex={0}
      aria-label={name}
      aria-pressed={selected}
      onPointerDown={event => {
        // Keep the click on its outline if focus or zoom moves the SVG under the pointer.
        if (event.isPrimary && event.button === 0) {
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onMouseDown={event => {
        if (event.button === 0) {
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      onClick={() => onSelect(id)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(id);
        }
      }}
      className={[highlighted && 'highlighted', selected && 'selected'].filter(Boolean).join(' ')}
    >
      <title>{name}</title>
    </path>
  );
});

export function GeometryMap({
  features,
  selected,
  onSelect,
  label,
  decorative = false,
  projectionFeatures,
  mapLabel,
  stateLabels = false,
  highlighted = EMPTY_HIGHLIGHTS,
}: {
  features: GeoFeature[];
  selected?: string;
  onSelect: (id: string) => void;
  label: (id: string) => string;
  decorative?: boolean;
  projectionFeatures?: GeoFeature[];
  mapLabel?: (id: string) => string;
  stateLabels?: boolean;
  highlighted?: readonly string[];
}) {
  const [zoomedTerritory, setZoomedTerritory] = useState<string>();
  const zoom = Boolean(selected && zoomedTerritory);
  const highlightedIds = useMemo(() => new Set(highlighted), [highlighted]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [screenWidth, setScreenWidth] = useState(760);
  useEffect(() => {
    if (!svgRef.current || decorative) return;
    const observer = new ResizeObserver(entries => setScreenWidth(entries[0].contentRect.width || 760));
    observer.observe(svgRef.current);
    return () => observer.disconnect();
  }, [decorative]);
  useEffect(() => {
    if (!selected) setZoomedTerritory(undefined);
  }, [selected]);
  const paths = useMemo(() => {
    const rings = (f: GeoFeature): number[][][] =>
      f.geometry.type === 'Polygon'
        ? f.geometry.coordinates
        : f.geometry.coordinates.flat();
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    const extentFeatures = projectionFeatures?.length ? projectionFeatures : features;
    for (const feature of extentFeatures) {
      for (const ring of rings(feature)) {
        for (const [x, latitude] of ring) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, -latitude);
          maxY = Math.max(maxY, -latitude);
        }
      }
    }
    if (!Number.isFinite(minX)) return [];
    const scale = Math.min(720 / (maxX - minX || 1), 540 / (maxY - minY || 1)),
      ox = (760 - (maxX - minX) * scale) / 2,
      oy = (580 - (maxY - minY) * scale) / 2;
    return features.map((f) => {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      const d = rings(f).map(ring => ring.map(([longitude, latitude], index) => {
        const x = (longitude - minX) * scale + ox;
        const y = (-latitude - minY) * scale + oy;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        return `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
      }).join(' ') + 'Z').join(' ');
      const width = Math.max(
          projectionFeatures?.length ? 1 : 180,
          (right - left) * 1.4,
          ((bottom - top) * 1.4 * 760) / 580,
        ),
        height = (width * 580) / 760;
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const largest = [...polygons].sort((a, b) => {
        const area = (ring: number[][]) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0));
        return area(b[0]) - area(a[0]);
      })[0] || [];
      const labelRings: Point[][] = largest.map((ring: number[][]) => ring.map(p => [(p[0] - minX) * scale + ox, (-p[1] - minY) * scale + oy] as Point));
      return {
        labelRings,
        bounds: [left, top, right, bottom],
        frame: `${(left + right - width) / 2} ${(top + bottom - height) / 2} ${width} ${height}`,
        id: String(f.properties.codarea || f.properties.ra_codigo),
        d,
      };
    });
  }, [features, projectionFeatures]);
  const target = useMemo(() => {
    if (zoom) {
      const frame = paths.find((p) => p.id === zoomedTerritory)?.frame;
      if (frame) return frame;
    }
    if (
      !projectionFeatures?.length ||
      features === projectionFeatures ||
      !paths.length
    )
      return FULL_VIEW;
    const b = paths.reduce(
      (a, p) => [
        Math.min(a[0], p.bounds[0]),
        Math.min(a[1], p.bounds[1]),
        Math.max(a[2], p.bounds[2]),
        Math.max(a[3], p.bounds[3]),
      ],
      [Infinity, Infinity, -Infinity, -Infinity],
    );
    const w = Math.max(
        (b[2] - b[0]) * 1.12,
        ((b[3] - b[1]) * 1.12 * 760) / 580,
        1,
      ),
      h = (w * 580) / 760;
    return `${(b[0] + b[2] - w) / 2} ${(b[1] + b[3] - h) / 2} ${w} ${h}`;
  }, [paths, zoom, zoomedTerritory, features, projectionFeatures]);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const current = svg.getAttribute('viewBox') || FULL_VIEW;
    if (current === target) return;
    if (
      decorative ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      svg.setAttribute('viewBox', target);
      return;
    }
    const end = target.split(' ').map(Number);
    const start = current.split(' ').map(Number);
    let handle = 0,
      began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 720),
        eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const next = start.map((v, i) => v + (end[i] - v) * eased);
      // Updating the SVG viewport directly keeps React out of the animation loop.
      svg.setAttribute('viewBox', t === 1 ? target : next.join(' '));
      if (t < 1) handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [target, decorative]);
  const visibleLabels = useMemo(() => decorative ? [] : layoutMapLabels(
    paths, mapLabel || label, target.split(' ').map(Number), selected, screenWidth, stateLabels,
  ), [decorative, paths, mapLabel, label, target, selected, screenWidth, stateLabels]);
  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={FULL_VIEW}
        className="mandate-map"
        role={decorative ? undefined : 'group'}
        aria-hidden={decorative || undefined}
        aria-label={
          decorative ? undefined : 'Mapa interativo: selecione um território'
        }
      >
        {paths.map((p) => (
          <TerritoryOutline
            key={p.id}
            id={p.id}
            d={p.d}
            name={label(p.id)}
            decorative={decorative}
            selected={selected === p.id}
            highlighted={highlightedIds.has(p.id)}
            onSelect={onSelect}
          />
        ))}
        {!decorative &&
          visibleLabels.map((p) => (
            <g key={`label-${p.id}`} pointerEvents="none" aria-hidden="true">
              {stateLabels && Math.hypot(p.x - p.anchor[0], p.y - p.anchor[1]) > p.font && (
                <line x1={p.anchor[0]} y1={p.anchor[1]} x2={p.x} y2={p.y} stroke="#526985" strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
              )}
              <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle"
                fontSize={p.font} className="mandate-map-label"
                style={{fontFamily:'Arial, Helvetica, sans-serif', fontWeight:stateLabels ? 700 : 500, letterSpacing:0, strokeWidth:p.font * 0.12}}>
                {p.lines.map((line, i) => <tspan key={i} x={p.x} dy={i ? p.font * 1.2 : -(p.lines.length - 1) * p.font * 0.6}>{line}</tspan>)}
              </text>
            </g>
          ))}
      </svg>
      {!decorative && selected && (
        <SpatialButton variant="outline"
          type="button"
          onClick={() => setZoomedTerritory(zoom ? undefined : selected)}
          className="absolute bottom-2 right-2 rounded-full border bg-card px-3 py-2 text-xs font-bold"
        >
          {zoom ? 'Ver mapa completo' : 'Aproximar território'}
        </SpatialButton>
      )}
    </div>
  );
}
