'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BRAZIL_STATES } from '@/lib/tse-results';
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
export function GeometryMap({
  features,
  selected,
  onSelect,
  label,
  decorative = false,
  projectionFeatures,
}: {
  features: GeoFeature[];
  selected?: string;
  onSelect: (id: string) => void;
  label: (id: string) => string;
  decorative?: boolean;
  projectionFeatures?: GeoFeature[];
}) {
  const [zoom, setZoom] = useState(false);
  useEffect(() => setZoom(Boolean(selected)), [selected]);
  const paths = useMemo(() => {
    const rings = (f: GeoFeature): number[][][] =>
      f.geometry.type === 'Polygon'
        ? f.geometry.coordinates
        : f.geometry.coordinates.flat();
    const points = (
      projectionFeatures?.length ? projectionFeatures : features
    ).flatMap((f) => rings(f).flat());
    if (!points.length) return [];
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => -p[1]);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    xs.forEach((x) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    });
    ys.forEach((y) => {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    });
    const scale = Math.min(720 / (maxX - minX || 1), 540 / (maxY - minY || 1)),
      ox = (760 - (maxX - minX) * scale) / 2,
      oy = (580 - (maxY - minY) * scale) / 2;
    return features.map((f) => {
      const projected = rings(f)
        .flat()
        .map((p) => [(p[0] - minX) * scale + ox, (-p[1] - minY) * scale + oy]);
      const [left, right, top, bottom] = projected.reduce(
        (b, p) => [
          Math.min(b[0], p[0]),
          Math.max(b[1], p[0]),
          Math.min(b[2], p[1]),
          Math.max(b[3], p[1]),
        ],
        [Infinity, -Infinity, Infinity, -Infinity],
      );
      const width = Math.max(
          projectionFeatures?.length ? 1 : 180,
          (right - left) * 1.4,
          ((bottom - top) * 1.4 * 760) / 580,
        ),
        height = (width * 580) / 760;
      return {
        center: [(left + right) / 2, (top + bottom) / 2],
        bounds: [left, top, right, bottom],
        frame: `${(left + right - width) / 2} ${(top + bottom - height) / 2} ${width} ${height}`,
        id: String(f.properties.codarea || f.properties.ra_codigo),
        d: rings(f)
          .map(
            (r) =>
              r
                .map(
                  (p, i) =>
                    `${i ? 'L' : 'M'}${((p[0] - minX) * scale + ox).toFixed(2)},${((-p[1] - minY) * scale + oy).toFixed(2)}`,
                )
                .join(' ') + 'Z',
          )
          .join(' '),
      };
    });
  }, [features, projectionFeatures]);
  const target = useMemo(() => {
    if (zoom && selected)
      return paths.find((p) => p.id === selected)?.frame || '0 0 760 580';
    if (
      !projectionFeatures?.length ||
      features === projectionFeatures ||
      !paths.length
    )
      return '0 0 760 580';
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
  }, [paths, selected, zoom, features, projectionFeatures]);
  const [frame, setFrame] = useState('0 0 760 580');
  const frameRef = useRef([0, 0, 760, 580]);
  useEffect(() => {
    const end = target.split(' ').map(Number),
      start = [...frameRef.current];
    if (
      decorative ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      frameRef.current = end;
      setFrame(target);
      return;
    }
    let handle = 0,
      began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 720),
        eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const next = start.map((v, i) => v + (end[i] - v) * eased);
      frameRef.current = next;
      setFrame(next.join(' '));
      if (t < 1) handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [target, decorative]);
  const fontSize = Number(frame.split(' ')[2]) * 0.022;
  const labels = paths
    .map((p) => ({ ...p, name: label(p.id) }))
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
  const occupied: number[][] = [];
  const visibleLabels = labels.filter((p) => {
    const [x, y] = p.center,
      width = p.name.length * fontSize * 0.52;
    const box = [
      x - width / 2,
      y - fontSize / 2,
      x + width / 2,
      y + fontSize / 2,
    ];
    if (
      occupied.some(
        (b) =>
          box[0] < b[2] + fontSize * 0.3 &&
          box[2] > b[0] - fontSize * 0.3 &&
          box[1] < b[3] + fontSize * 0.3 &&
          box[3] > b[1] - fontSize * 0.3,
      )
    )
      return false;
    occupied.push(box);
    return true;
  });
  return (
    <div className="relative">
      <svg
        viewBox={frame}
        className="mandate-map"
        role={decorative ? undefined : 'group'}
        aria-hidden={decorative || undefined}
        aria-label={
          decorative ? undefined : 'Mapa interativo: selecione um território'
        }
      >
        {paths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            role={decorative ? undefined : 'button'}
            tabIndex={decorative ? undefined : 0}
            aria-label={label(p.id)}
            aria-pressed={selected === p.id}
            onClick={() => onSelect(p.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(p.id);
              }
            }}
            className={selected === p.id ? 'selected' : ''}
          >
            <title>{label(p.id)}</title>
          </path>
        ))}
        {!decorative &&
          visibleLabels.map((p) => (
            <text
              key={`label-${p.id}`}
              x={p.center[0]}
              y={p.center[1]}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={fontSize}
              className="mandate-map-label"
              style={{ strokeWidth: fontSize * 0.22 }}
            >
              {p.name}
            </text>
          ))}
      </svg>
      {!decorative && selected && (
        <button
          type="button"
          onClick={() => setZoom((v) => !v)}
          className="absolute bottom-2 right-2 rounded-full border bg-card px-3 py-2 text-xs font-bold"
        >
          {zoom ? 'Ver mapa completo' : 'Aproximar território'}
        </button>
      )}
    </div>
  );
}
export function StatePicker({
  value,
  onChange,
  allowed,
}: {
  value: string;
  onChange: (uf: string) => void;
  allowed?: readonly string[];
}) {
  const [features, setFeatures] = useState<GeoFeature[]>([]);
  useEffect(() => {
    fetch('/data/brazil-states.geojson')
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d: any) => setFeatures(d.features))
      .catch(() => {});
  }, []);
  return (
    <div className="mandate-state-picker" aria-label="Escolha um estado">
      {BRAZIL_STATES.filter(([uf]) => !allowed || allowed.includes(uf)).map(([uf, name]) => (
        <button
          key={uf}
          aria-pressed={value === uf}
          onClick={() => onChange(uf)}
        >
          <span className="mandate-state-shape" aria-hidden="true">
            <GeometryMap
              decorative
              features={features.filter(
                (f) => f.properties.codarea === UF_IDS[uf],
              )}
              onSelect={() => onChange(uf)}
              label={() => name}
            />
          </span>
          <span>
            <strong>{uf.toUpperCase()}</strong>
            <small>{name}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
