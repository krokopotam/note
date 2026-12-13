/**
 * Geometria diagramu: kotwice, trasy konektorów, końcówki, zawijanie tekstu.
 *
 * Wszystko tutaj to CZYSTE FUNKCJE — dostają liczby i zwracają liczby albo
 * stringi `d`. Dzięki temu ten sam kod rysuje na ekranie (React), w eksporcie
 * SVG (string) i w teście (asercje na ścieżkach), a edytor nie musi znać
 * żadnego DOM-u, żeby policzyć, gdzie kończy się linia.
 */
import type { ArchitectEdge, ArchitectNode } from '../../api/types';

export interface Point {
  x: number;
  y: number;
}

/**
 * Kotwice węzła: środek boku, ¼ i ¾ każdego boku oraz cztery rogi
 * (`auto` nie jest kotwicą). ćwierci liczymy od lewej (boki poziome)
 * i od góry (pionowe).
 */
export type Side =
  | 'n' | 'n1' | 'n3'
  | 'e' | 'e1' | 'e3'
  | 's' | 's1' | 's3'
  | 'w' | 'w1' | 'w3'
  | 'nw' | 'ne' | 'se' | 'sw';

export const ANCHOR_SIDES: Side[] = [
  'n', 'n1', 'n3',
  'e', 'e1', 'e3',
  's', 's1', 's3',
  'w', 'w1', 'w3',
  'nw', 'ne', 'se', 'sw',
];

/** Środek węzła. */
export function centerOf(node: Pick<ArchitectNode, 'x' | 'y' | 'w' | 'h'>): Point {
  return { x: node.x + node.w / 2, y: node.y + node.h / 2 };
}

/** Punkt styku z bokiem węzła, obrócony razem z nim. */
export function anchorPoint(
  node: Pick<ArchitectNode, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  side: Side,
): Point {
  const c = centerOf(node);
  const q = 0.25;
  const base: Record<Side, Point> = {
    n: { x: c.x, y: node.y },
    n1: { x: node.x + node.w * q, y: node.y },
    n3: { x: node.x + node.w * (1 - q), y: node.y },
    s: { x: c.x, y: node.y + node.h },
    s1: { x: node.x + node.w * q, y: node.y + node.h },
    s3: { x: node.x + node.w * (1 - q), y: node.y + node.h },
    e: { x: node.x + node.w, y: c.y },
    e1: { x: node.x + node.w, y: node.y + node.h * q },
    e3: { x: node.x + node.w, y: node.y + node.h * (1 - q) },
    w: { x: node.x, y: c.y },
    w1: { x: node.x, y: node.y + node.h * q },
    w3: { x: node.x, y: node.y + node.h * (1 - q) },
    nw: { x: node.x, y: node.y },
    ne: { x: node.x + node.w, y: node.y },
    se: { x: node.x + node.w, y: node.y + node.h },
    sw: { x: node.x, y: node.y + node.h },
  };
  const rotation = ((node.rotation ?? 0) * Math.PI) / 180;
  if (rotation === 0) return base[side];
  const dx = base[side].x - c.x;
  const dy = base[side].y - c.y;
  return {
    x: c.x + dx * Math.cos(rotation) - dy * Math.sin(rotation),
    y: c.y + dx * Math.sin(rotation) + dy * Math.cos(rotation),
  };
}

/** Kierunek wyjścia z boku (normalna na zewnątrz), z obrotem. */
export function sideNormal(side: Side, rotation = 0): Point {
  const d = Math.SQRT1_2; // przekątna znormalizowana do długości 1
  // ćwierć boku wychodzi prostopadle jak jego środek — dzieli z nim normalną.
  const base: Record<Side, Point> = {
    n: { x: 0, y: -1 },
    n1: { x: 0, y: -1 },
    n3: { x: 0, y: -1 },
    s: { x: 0, y: 1 },
    s1: { x: 0, y: 1 },
    s3: { x: 0, y: 1 },
    e: { x: 1, y: 0 },
    e1: { x: 1, y: 0 },
    e3: { x: 1, y: 0 },
    w: { x: -1, y: 0 },
    w1: { x: -1, y: 0 },
    w3: { x: -1, y: 0 },
    nw: { x: -d, y: -d },
    ne: { x: d, y: -d },
    se: { x: d, y: d },
    sw: { x: -d, y: d },
  };
  const rad = (rotation * Math.PI) / 180;
  const v = base[side];
  return { x: v.x * Math.cos(rad) - v.y * Math.sin(rad), y: v.x * Math.sin(rad) + v.y * Math.cos(rad) };
}

/**
 * Bok, z którego linia powinna wyjść, gdy żaden nie jest wybrany: ten, którego
 * normalna najdokładniej patrzy na sąsiada. Dla węzłów po przekątnej wygrywa
 * bok pionowy albo poziomy — nigdy próba „najkrótszej prostopadłej", bo ta
 * produkuje trasy, które wchodzą one w self.
 */
export function autoSide(from: ArchitectNode, to: ArchitectNode): { fromSide: Side; toSide: Side } {
  const a = centerOf(from);
  const b = centerOf(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fromSide = pickSide(dx, dy);
  const toSide = pickSide(-dx, -dy);
  return { fromSide, toSide };
}

function pickSide(dx: number, dy: number): Side {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'e' : 'w';
  return dy >= 0 ? 's' : 'n';
}

/** Bok węzła widocznego w punkcie (marquee, upuszczanie). */
export function sideAtPoint(node: ArchitectNode, p: Point): Side {
  const c = centerOf(node);
  const dx = (p.x - c.x) / (node.w / 2);
  const dy = (p.y - c.y) / (node.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'e' : 'w';
  return dy >= 0 ? 's' : 'n';
}

export function pointInNode(node: ArchitectNode, p: Point): boolean {
  return p.x >= node.x && p.x <= node.x + node.w && p.y >= node.y && p.y <= node.y + node.h;
}

/** Czy rekord zachodzi narekad (z domyślnym luzem). */
export function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  margin = 0,
): boolean {
  return (
    a.x - margin < b.x + b.w &&
    a.x + a.w + margin > b.x &&
    a.y - margin < b.y + b.h &&
    a.y + a.h + margin > b.y
  );
}

/** Znacznik odcinka: punkt na prostej od `a` do `b` w odległości `d` px. */
export function stepAlong(a: Point, b: Point, d: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { ...a };
  const t = Math.min(1, d / len);
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** Kąt (radians) kierunku `from → to`. */
export function angleTo(from: Point, to: Point): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/**
 * Trasa konektora jako łamana przez punkty (orthogonal i polyline) albo
 * próbkowanie krzywej (curve i straight). Wynik to `points` — łamanie, po
 * którym jeździ etykieta i które rysuje minimapa — oraz gotowy atrybut `d`.
 */
export interface EdgeRoute {
  d: string;
  points: Point[];
  start: Point;
  end: Point;
  startAngle: number;
  endAngle: number;
}

const STUB = 14;

/**
 * Pełna trasa: od kotwicy `from` do kotwicy `to`, z ręcznymi punktami
 * przełamania po drodze. Ruchome `waypoints` wstrzykiwane są między ucieczkę
 * zestartu a róg zakrzywienia — człowiek decyduje, gdzie linia ma obejść.
 */
export function routeEdge(
  edge: Pick<ArchitectEdge, 'style' | 'from_side' | 'to_side' | 'waypoints'>,
  from: ArchitectNode,
  to: ArchitectNode,
): EdgeRoute {
  const auto = autoSide(from, to);
  const fromSide = edge.from_side === 'auto' ? auto.fromSide : (edge.from_side as Side);
  const toSide = edge.to_side === 'auto' ? auto.toSide : (edge.to_side as Side);

  const start = anchorPoint(from, fromSide);
  const end = anchorPoint(to, toSide);
  const fromNormal = sideNormal(fromSide, from.rotation ?? 0);
  const toNormal = sideNormal(toSide, to.rotation ?? 0);
  const waypoints = edge.waypoints ?? [];

  if (edge.style === 'straight') {
    const points = [start, ...waypoints, end];
    return finish(points, start, end);
  }

  if (edge.style === 'curve') {
    const distance = Math.max(40, Math.hypot(end.x - start.x, end.y - start.y) / 3);
    const c1 = { x: start.x + fromNormal.x * distance, y: start.y + fromNormal.y * distance };
    const c2 = { x: end.x + toNormal.x * distance, y: end.y + toNormal.y * distance };
    const points = sampleBezier(start, c1, c2, end, waypoints);
    const first = points[0];
    const last = points[points.length - 1];
    return {
      d: bezierD(start, c1, c2, end, waypoints),
      points,
      start: first,
      end: last,
      startAngle: angleTo(points[0], points[1] ?? points[0]),
      endAngle: angleTo(points[points.length - 2] ?? last, last),
    };
  }

  // orthogonal / polyline: najpierw ucieczka zestartu, potem rury.
  const s0 = { x: start.x + fromNormal.x * STUB, y: start.y + fromNormal.y * STUB };
  const s1 = { x: end.x + toNormal.x * STUB, y: end.y + toNormal.y * STUB };

  if (edge.style === 'polyline') {
    const points = [start, s0, ...waypoints, s1, end];
    return finish(points, start, end);
  }

  // Pierwsza litera decyduje o osi wyjścia: ćwiercie (`e1`, `w3`) jadą jak ich
  // bok, rogi (`ne`, `sw`, …) jak dziś — po normalnej swojej gałęzi.
  const horizontalFrom = fromSide.startsWith('e') || fromSide.startsWith('w');
  const horizontalTo = toSide.startsWith('e') || toSide.startsWith('w');
  const points: Point[] = [start, s0];

  if (waypoints.length > 0) points.push(...waypoints);

  if (horizontalFrom && horizontalTo) {
    // Współliniowe ujścia (ta sama wysokość): łokcie leżałyby na linii — jedziemy prosto.
    if (Math.abs(s0.y - s1.y) >= 1) {
      const midX = (s0.x + s1.x) / 2;
      points.push({ x: midX, y: s0.y }, { x: midX, y: s1.y });
    }
    points.push(s1);
  } else if (!horizontalFrom && !horizontalTo) {
    if (Math.abs(s0.x - s1.x) >= 1) {
      const midY = (s0.y + s1.y) / 2;
      points.push({ x: s0.x, y: midY }, { x: s1.x, y: midY });
    }
    points.push(s1);
  } else if (horizontalFrom && !horizontalTo) {
    // Źródło na wysokości kotwicy: róg łokcia spadłby dokładnie na `end`, a
    // ogon `s1 → end` narysowałby słupek wystający nad portem (tam i z
    // powrotem po tych samych pikselach). Wtedy linia wjeżdża prosto w port.
    if (Math.abs(s0.y - end.y) >= 1) points.push({ x: s1.x, y: s0.y }, s1);
  } else {
    if (Math.abs(s0.x - end.x) >= 1) points.push({ x: s0.x, y: s1.y }, s1);
  }

  points.push(end);
  return finish(dedupe(points), start, end);
}

/** Łamana przez punkty: `d` + kąty końców do strzałek. */
function finish(points: Point[], start: Point, end: Point): EdgeRoute {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)} ${round(p.y)}`).join(' ');
  const second = points[1] ?? points[0];
  const secondLast = points[points.length - 2] ?? points[points.length - 1];
  return {
    d,
    points,
    start: start ?? points[0],
    end: end ?? points[points.length - 1],
    startAngle: angleTo(points[0], second),
    endAngle: angleTo(secondLast, points[points.length - 1]),
  };
}

/** Krzywa z ręcznymi punktami: każdy punkt pociąga krzywą za siebie. */
function bezierD(start: Point, c1: Point, c2: Point, end: Point, waypoints: Point[]): string {
  if (waypoints.length === 0) {
    return `M${round(start.x)} ${round(start.y)} C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(end.x)} ${round(end.y)}`;
  }
  // Z punktami: fragmenty krzywych przez kolejne punkty (każdy odcinek swoje Q).
  const chain = [start, ...waypoints, end];
  let d = `M${round(start.x)} ${round(start.y)}`;
  for (let i = 1; i < chain.length; i += 1) {
    const a = chain[i - 1];
    const b = chain[i];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    d += ` Q${round(a.x + (mid.x - a.x) * 0.5)} ${round(a.y + (mid.y - a.y) * 0.5)} ${round(mid.x)} ${round(mid.y)}`;
    d += ` Q${round(b.x - (b.x - mid.x) * 0.5)} ${round(b.y - (b.y - mid.y) * 0.5)} ${round(b.x)} ${round(b.y)}`;
  }
  return d;
}

function sampleBezier(start: Point, c1: Point, c2: Point, end: Point, waypoints: Point[], steps = 24): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push(bezierPoint(start, c1, c2, end, t));
  }
  if (waypoints.length > 0) {
    // Z punktami przełamania próbka i tak przybliża — etykita i minimapa
    // potrzebują kształtu, nie dokładności do piksela.
    const chain = [start, ...waypoints, end];
    return chain;
  }
  return points;
}

function bezierPoint(a: Point, c1: Point, c2: Point, b: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * mt * a.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * b.x,
    y: mt * mt * mt * a.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * b.y,
  };
}

/** Punkt na łamanej w funkcji `t` (0..1 długości) — miejsce etykiety. */
export function pointOnPolyline(points: Point[], t: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(len);
    total += len;
  }
  if (total === 0) return points[0];
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const ratio = lengths[i] === 0 ? 0 : target / lengths[i];
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
    }
    target -= lengths[i];
  }
  return points[points.length - 1];
}

/**
 * Geometria końcówek (trójkąt, romb, koło, dziedziczenie) rysowana ręcznie
 * zamiast markerów SVG, bo marker nie dziedziczy koloru linii
 * w wszystkich przeglądarkach, a konektory bywają kolorowane.
 */
export function headPath(kind: string, tip: Point, angle: number, size = 10): string | null {
  if (kind === 'none') return null;
  const back = { x: tip.x - Math.cos(angle) * size, y: tip.y - Math.sin(angle) * size };
  const perp = { x: -Math.sin(angle), y: Math.cos(angle) };
  const wing = size * 0.55;

  if (kind === 'arrow' || kind === 'open') {
    const a = { x: back.x + perp.x * wing, y: back.y + perp.y * wing };
    const b = { x: back.x - perp.x * wing, y: back.y - perp.y * wing };
    if (kind === 'arrow') {
      return `M${round(tip.x)} ${round(tip.y)} L${round(a.x)} ${round(a.y)} L${round(b.x)} ${round(b.y)} Z`;
    }
    return `M${round(a.x)} ${round(a.y)} L${round(tip.x)} ${round(tip.y)} L${round(b.x)} ${round(b.y)}`;
  }

  if (kind === 'triangle' || kind === 'inheritance') {
    const wide = kind === 'inheritance' ? size * 0.9 : size * 0.7;
    const a = { x: back.x + perp.x * wide, y: back.y + perp.y * wide };
    const b = { x: back.x - perp.x * wide, y: back.y - perp.y * wide };
    return `M${round(tip.x)} ${round(tip.y)} L${round(a.x)} ${round(a.y)} L${round(b.x)} ${round(b.y)} Z`;
  }

  if (kind === 'diamond') {
    const mid = { x: tip.x - Math.cos(angle) * size * 0.6, y: tip.y - Math.sin(angle) * size * 0.6 };
    const back2 = { x: tip.x - Math.cos(angle) * size * 1.2, y: tip.y - Math.sin(angle) * size * 1.2 };
    const a = { x: mid.x + perp.x * size * 0.5, y: mid.y + perp.y * size * 0.5 };
    const b = { x: mid.x - perp.x * size * 0.5, y: mid.y - perp.y * size * 0.5 };
    return `M${round(tip.x)} ${round(tip.y)} L${round(a.x)} ${round(a.y)} L${round(back2.x)} ${round(back2.y)} L${round(b.x)} ${round(b.y)} Z`;
  }

  if (kind === 'circle') {
    const r = size * 0.45;
    const c = { x: tip.x - Math.cos(angle) * r, y: tip.y - Math.sin(angle) * r };
    return `M${round(c.x - r)} ${round(c.y)} a${round(r)} ${round(r)} 0 1 0 ${round(r * 2)} 0 a${round(r)} ${round(r)} 0 1 0 ${round(-r * 2)} 0`;
  }

  return null;
}

/** Oblast zwrotna: bbox widocznych węzłów z zapasem. */
export function nodesBounds(nodes: Array<Pick<ArchitectNode, 'x' | 'y' | 'w' | 'h'>>, padding = 40) {
  if (nodes.length === 0) return { x: 0, y: 0, w: 800, h: 600 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.w);
    maxY = Math.max(maxY, node.y + node.h);
  }
  return { x: minX - padding, y: minY - padding, w: maxX - minX + padding * 2, h: maxY - minY + padding * 2 };
}

/** Zawijanie tekstu po przybliżonej szerokości znaku (stała krojów UI). */
export function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const charWidth = fontSize * 0.58;
  const perLine = Math.max(4, Math.floor(maxWidth / charWidth));
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of paragraph.split(' ')) {
      const candidate = current === '' ? word : `${current} ${word}`;
      if (candidate.length > perLine && current !== '') {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
      while (current.length > perLine) {
        lines.push(current.slice(0, perLine));
        current = current.slice(perLine);
      }
    }
    lines.push(current);
  }
  return lines;
}

function dedupe(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last.x - p.x) > 0.01 || Math.abs(last.y - p.y) > 0.01) out.push(p);
  }
  return out;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}