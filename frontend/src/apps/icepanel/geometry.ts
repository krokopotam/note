/**
 * Geometria widoku: bok elementu, kotwica i trasa ortogonalnego konektora.
 *
 * Celowo mała: C4 rysuje pudełka ze strzałkami, więc wystarczy wybrać bok,
 * z którego relacja wychodzi (ten bliższy sąsiadowi) i poprowadzić lamane
 * odcinki z zaokrąglonym łukiem przy wyjściu. Żadnych algorytmów A* —
 * użytkownik i tak przeciąga elementy, a trasa pilnuje się sama.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export type Side = 'n' | 's' | 'e' | 'w';

export function centerOf(box: Box): Point {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** Punkt styku na boku pudełka. */
export function anchorOf(box: Box, side: Side): Point {
  switch (side) {
    case 'n':
      return { x: box.x + box.w / 2, y: box.y };
    case 's':
      return { x: box.x + box.w / 2, y: box.y + box.h };
    case 'e':
      return { x: box.x + box.w, y: box.y + box.h / 2 };
    default:
      return { x: box.x, y: box.y + box.h / 2 };
  }
}

/** Wektor wyjścia z boku (w którą stronę linia opuszcza pudełko). */
function outward(side: Side): Point {
  switch (side) {
    case 'n':
      return { x: 0, y: -1 };
    case 's':
      return { x: 0, y: 1 };
    case 'e':
      return { x: 1, y: 0 };
    default:
      return { x: -1, y: 0 };
  }
}

/**
 * Boki, z których relacja wychodzi i na które wchodzi: te naprzeciw siebie,
 * jeśli sąsiad stoi z boku, inaczej pionowo. Elementy się nakładające
 * dostają bok „na zewnątrz" od siebie, żeby strzała nie zniknęła w pudełku.
 */
export function pickSides(from: Box, to: Box): { fromSide: Side; toSide: Side } {
  const a = centerOf(from);
  const b = centerOf(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: 'e', toSide: 'w' } : { fromSide: 'w', toSide: 'e' };
  }
  return dy >= 0 ? { fromSide: 's', toSide: 'n' } : { fromSide: 'n', toSide: 's' };
}

const STUB = 22;

/**
 * Trasa ortogonalna: krótki odcinek od kotwicy, potem łamanie H/V w zależności
 * od boków, potem wejście do celu. Zwraca punkty (łamanie) + finalny cel.
 */
export function routePoints(from: Box, to: Box): Point[] {
  const { fromSide, toSide } = pickSides(from, to);
  const a = anchorOf(from, fromSide);
  const b = anchorOf(to, toSide);
  const da = outward(fromSide);
  const db = outward(toSide);
  const a2 = { x: a.x + da.x * STUB, y: a.y + da.y * STUB };
  const b2 = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };

  const horizontalA = fromSide === 'e' || fromSide === 'w';
  const horizontalB = toSide === 'e' || toSide === 'w';
  const points: Point[] = [a, a2];

  if (horizontalA === horizontalB) {
    // Równoległe: jedno łamanie na środku odstępu.
    if (horizontalA) {
      const midX = (a2.x + b2.x) / 2;
      points.push({ x: midX, y: a2.y }, { x: midX, y: b2.y });
    } else {
      const midY = (a2.y + b2.y) / 2;
      points.push({ x: a2.x, y: midY }, { x: b2.x, y: midY });
    }
  } else {
    // Prostopadłe: jedno łamanie w narożniku.
    points.push(horizontalA ? { x: b2.x, y: a2.y } : { x: a2.x, y: b2.y });
  }

  points.push(b2, b);
  return points;
}

/** Ścieżka SVG z punktów łamania (zaokrąglone narożniki po 6 px). */
export function pathFromPoints(points: Point[], radius = 6): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const current = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(current.x - prev.x, current.y - prev.y);
    const outLen = Math.hypot(next.x - current.x, next.y - current.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r < 1) {
      d += ` L ${current.x} ${current.y}`;
      continue;
    }
    const inPoint = {
      x: current.x - ((current.x - prev.x) / inLen) * r,
      y: current.y - ((current.y - prev.y) / inLen) * r,
    };
    const outPoint = {
      x: current.x + ((next.x - current.x) / outLen) * r,
      y: current.y + ((next.y - current.y) / outLen) * r,
    };
    d += ` L ${inPoint.x} ${inPoint.y} Q ${current.x} ${current.y} ${outPoint.x} ${outPoint.y}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/** Środek trasy — miejsce na etykietę relacji. */
export function midPoint(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  // Połowa długości łamanej.
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const segment = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (walked + segment >= total / 2) {
      const rest = (total / 2 - walked) / segment;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * rest,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * rest,
      };
    }
    walked += segment;
  }
  return points[points.length - 1];
}

/** Punkt w prostokącie (z zapasem) — do zaznaczania рамką i upuszczania w kontener. */
export function pointInBox(point: Point, box: Box, slack = 0): boolean {
  return (
    point.x >= box.x - slack &&
    point.x <= box.x + box.w + slack &&
    point.y >= box.y - slack &&
    point.y <= box.y + box.h + slack
  );
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
