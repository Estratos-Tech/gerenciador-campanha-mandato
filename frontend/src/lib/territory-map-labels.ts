export type Point = [number, number];
export type LabelShape = { id: string; labelRings: Point[][] };
export type MapLabel = { id: string; name: string; x: number; y: number; anchor: Point; lines: string[]; font: number; box: number[] };

function insideRing([x, y]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inside(point: Point, rings: Point[][]) {
  return insideRing(point, rings[0]) && !rings.slice(1).some(r => insideRing(point, r));
}
export function interiorAnchor(rings: Point[][]): Point {
  const ring = rings[0];
  if (!ring?.length) return [0, 0];
  const ys = ring.map(p => p[1]), min = Math.min(...ys), max = Math.max(...ys);
  let best = ring[0], width = -1;
  for (let row = 1; row < 16; row++) {
    const y = min + (max - min) * row / 16, xs: number[] = [];
    for (const boundary of rings) for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
      const [a, b] = [boundary[j], boundary[i]];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
      const span = xs[i + 1] - xs[i], point: Point = [(xs[i] + xs[i + 1]) / 2, y];
      // Prefer a broad interior position away from the top/bottom edges.
      const score = span * Math.sin(Math.PI * row / 16);
      if (score > width && inside(point, rings)) { best = point; width = score; }
    }
  }
  return best;
}
const overlap = (a: number[], b: number[], margin: number) => a[0] < b[2] + margin && a[2] > b[0] - margin && a[1] < b[3] + margin && a[3] > b[1] - margin;
const anchors = new WeakMap<Point[][], Point>();
function wrap(name: string, limit: number) {
  const lines: string[] = [];
  for (const word of name.split(/\s+/)) {
    if (lines.length && (lines.at(-1)!.length + word.length + 1) <= limit) lines[lines.length - 1] += ' ' + word;
    else lines.push(word);
  }
  return lines;
}
/** Layout labels in SVG units; never distort, abbreviate or squeeze municipal names. */
export function layoutMapLabels(shapes: LabelShape[], label: (id: string) => string, frame: number[], selected = '', screenWidth = 760, states = false): MapLabel[] {
  const unit = frame[2] / Math.max(screenWidth, 280), labels: MapLabel[] = [];
  const ordered = [...shapes].sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
  for (const shape of ordered) {
    const name = label(shape.id);
    if (!name) continue;
    let anchor = anchors.get(shape.labelRings);
    if (!anchor) {
      anchor = interiorAnchor(shape.labelRings);
      anchors.set(shape.labelRings, anchor);
    }
    if (anchor[0] < frame[0] || anchor[0] > frame[0] + frame[2] || anchor[1] < frame[1] || anchor[1] > frame[1] + frame[3]) continue;
    let result: MapLabel | undefined;
    if (states) {
      const font = 12 * unit, width = name.length * font * 0.7;
      for (let step = 0; step < 65; step++) {
        const radius = step ? Math.ceil(step / 8) * font * 0.75 : 0, angle = (step % 8) * Math.PI / 4;
        const x = Math.max(frame[0] + width / 2, Math.min(frame[0] + frame[2] - width / 2, anchor[0] + Math.cos(angle) * radius));
        const y = Math.max(frame[1] + font, Math.min(frame[1] + frame[3] - font, anchor[1] + Math.sin(angle) * radius));
        const box = [x - width / 2, y - font / 2, x + width / 2, y + font / 2];
        if (!labels.some(other => overlap(box, other.box, unit * 2))) { result = {id: shape.id, name, x, y, anchor, lines: [name], font, box}; break; }
      }
    } else {
      for (const px of [10, 9, 8, 7]) {
        const font = px * unit;
        for (const count of [1, 2, 3]) {
          const lines = count === 1 ? [name] : wrap(name, Math.ceil(name.length / count));
          if (lines.length > 3) continue;
          const w = Math.max(...lines.map(line => line.length)) * font * 0.64, h = lines.length * font * 1.2;
          const [x, y] = anchor, box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
          const samples: Point[] = [];
          for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const dy of [-0.5, 0, 0.5]) samples.push([x + w * dx, y + h * dy]);
          if (samples.every(point => inside(point, shape.labelRings)) && !labels.some(other => overlap(box, other.box, unit))) {
            result = {id: shape.id, name, x, y, anchor, lines, font, box}; break;
          }
        }
        if (result) break;
      }
    }
    if (result) labels.push(result);
  }
  return labels;
}
