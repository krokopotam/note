/**
 * Geometria konektorów: kotwice, trasy, końcówki, zawijanie tekstu. Te same
 * funkcje rysują ekran, eksport SVG i minimapę — więc liczą się precyzyjnie.
 */
import { describe, expect, it } from 'vitest';
import {
  anchorPoint,
  angleTo,
  autoSide,
  headPath,
  nodesBounds,
  pointInNode,
  pointOnPolyline,
  rectsOverlap,
  routeEdge,
  sideAtPoint,
  sideNormal,
  stepAlong,
  wrapText,
} from './geometry';
import type { ArchitectNode } from '../../api/types';

const node = (overrides: Partial<ArchitectNode> = {}): ArchitectNode => ({
  id: 'n',
  shape: 'rect',
  base: 'rect',
  category: 'basic',
  x: 0,
  y: 0,
  w: 100,
  h: 60,
  rotation: 0,
  text: '',
  fill: '',
  stroke: '',
  stroke_width: 1,
  opacity: 1,
  font_size: 13,
  font_color: '',
  bold: false,
  italic: false,
  underline: false,
  align: 'center',
  icon: '',
  container: false,
  auto_size: false,
  locked: false,
  hidden: false,
  layer_id: 'default',
  parent_id: null,
  z: 0,
  props: {},
  custom_fields: [],
  ...overrides,
});

describe('geometria — kotwice', () => {
  it('liczy punkty styku boków', () => {
    const n = node();
    expect(anchorPoint(n, 'n')).toEqual({ x: 50, y: 0 });
    expect(anchorPoint(n, 's')).toEqual({ x: 50, y: 60 });
    expect(anchorPoint(n, 'e')).toEqual({ x: 100, y: 30 });
    expect(anchorPoint(n, 'w')).toEqual({ x: 0, y: 30 });
  });

  it('obraca kotwicę razem z węzłem', () => {
    const n = node({ rotation: 90 });
    const point = anchorPoint(n, 'n');
    // obrót o 90° wokół środka (50, 30): górna krawędź idzie w prawo
    expect(point.x).toBeCloseTo(80, 5);
    expect(point.y).toBeCloseTo(30, 5);
  });

  it('normalna boków wskazuje na zewnątrz', () => {
    expect(sideNormal('n').y).toBeCloseTo(-1, 10);
    expect(sideNormal('e').x).toBeCloseTo(1, 10);
    // obrót o 180° odwraca normalną południa
    expect(sideNormal('s', 180).y).toBeCloseTo(-1, 10);
  });

  it('liczy rogi prostokąta, a normalna przekątnej ma długość 1', () => {
    const n = node();
    expect(anchorPoint(n, 'nw')).toEqual({ x: 0, y: 0 });
    expect(anchorPoint(n, 'ne')).toEqual({ x: 100, y: 0 });
    expect(anchorPoint(n, 'se')).toEqual({ x: 100, y: 60 });
    expect(anchorPoint(n, 'sw')).toEqual({ x: 0, y: 60 });

    // obrót o 180° wokół środka: płd.-wsch. róg jedzie na północno-zachodni
    const rotated = anchorPoint(node({ rotation: 180 }), 'se');
    expect(rotated.x).toBeCloseTo(0, 5);
    expect(rotated.y).toBeCloseTo(0, 5);

    const normal = sideNormal('nw');
    expect(normal.x).toBeCloseTo(-Math.SQRT1_2, 10);
    expect(normal.y).toBeCloseTo(-Math.SQRT1_2, 10);
    expect(Math.hypot(normal.x, normal.y)).toBeCloseTo(1, 10);
  });

  it('kotwice ćwierciowe leżą w 1/4 i 3/4 boku, z rotacją też', () => {
    const n = node(); // (0, 0, 100, 60)
    expect(anchorPoint(n, 'n1')).toEqual({ x: 25, y: 0 });
    expect(anchorPoint(n, 'n3')).toEqual({ x: 75, y: 0 });
    expect(anchorPoint(n, 's1')).toEqual({ x: 25, y: 60 });
    expect(anchorPoint(n, 'e1')).toEqual({ x: 100, y: 15 });
    expect(anchorPoint(n, 'e3')).toEqual({ x: 100, y: 45 });
    expect(anchorPoint(n, 'w3')).toEqual({ x: 0, y: 45 });

    // obrót o 180° wokół środka: n1 (25, 0) jedzie tam, gdzie normalnie s3
    const rotated = anchorPoint(node({ rotation: 180 }), 'n1');
    expect(rotated.x).toBeCloseTo(75, 5);
    expect(rotated.y).toBeCloseTo(60, 5);
  });

  it('ćwierć ma normalną swojego boku', () => {
    expect(sideNormal('e3')).toEqual({ x: 1, y: 0 });
    expect(sideNormal('n1')).toEqual({ x: 0, y: -1 });
    expect(sideNormal('w1')).toEqual({ x: -1, y: 0 });
    expect(sideNormal('s3')).toEqual({ x: 0, y: 1 });
  });

  it('autoSide wybiera bok patrzący na sąsiada i nigdy nie wybiera rogu', () => {
    const a = node({ x: 0, y: 0 });
    const b = node({ x: 300, y: 0 });
    expect(autoSide(a, b)).toEqual({ fromSide: 'e', toSide: 'w' });

    const c = node({ x: 0, y: 300 });
    expect(autoSide(a, c)).toEqual({ fromSide: 's', toSide: 'n' });

    // diagonalne pary też lądują na bokach, nie na rogach
    const d = node({ x: 300, y: 300 });
    const sides = new Set(['n', 's', 'e', 'w']);
    for (const other of [b, c, d]) {
      const picked = autoSide(a, other);
      expect(sides.has(picked.fromSide)).toBe(true);
      expect(sides.has(picked.toSide)).toBe(true);
    }
  });

  it('sideAtPoint i pointInNode zgadzają się ze sobą', () => {
    const n = node();
    expect(pointInNode(n, { x: 50, y: 30 })).toBe(true);
    expect(pointInNode(n, { x: 150, y: 30 })).toBe(false);
    expect(sideAtPoint(n, { x: 90, y: 30 })).toBe('e');
    expect(sideAtPoint(n, { x: 50, y: 55 })).toBe('s');
  });
});

describe('geometria — trasy', () => {
  const edge = (overrides: Record<string, unknown> = {}) => ({
    style: 'orthogonal' as const,
    from_side: 'auto' as const,
    to_side: 'auto' as const,
    waypoints: [],
    ...overrides,
  });

  it('kotwice rogów przechodzą przez trasowanie bez uszczerbku', () => {
    const a = node();
    const b = node({ x: 200, y: 100 });
    const route = routeEdge(edge({ style: 'straight', from_side: 'se', to_side: 'nw' }), a, b);
    expect(route.start).toEqual({ x: 100, y: 60 }); // róg se węzła a
    expect(route.end).toEqual({ x: 200, y: 100 }); // róg nw węzła b

    // ortogonalna z rogów też startuje i kończy się na rogach
    const ortho = routeEdge(edge({ from_side: 'se', to_side: 'nw' }), a, b);
    expect(ortho.points[0]).toEqual({ x: 100, y: 60 });
    expect(ortho.points[ortho.points.length - 1]).toEqual({ x: 200, y: 100 });
  });

  it('router prowadzi kotwice e/w-ćwierciowe poziomo jak ich bok', () => {
    const from = node({ x: 0, y: 70, w: 100, h: 60 }); // e1: (100, 85)
    const to = node({ x: 300, y: 0, w: 100, h: 60 }); // w: (300, 30)
    const route = routeEdge(edge({ from_side: 'e1', to_side: 'w' }), from, to);
    // jak dla 'e': pozioma ucieczka ze startu, potem łamanina między rurami
    expect(route.points[1]).toEqual({ x: 114, y: 85 });

    // degeneracja też dziedziczy: e1 → cel dokładnie na wysokości startu —
    // trasa pozostaje jedną poziomą linią prosto do portu (bez słupka)
    const flat = routeEdge(
      edge({ from_side: 'e1', to_side: 'w' }),
      from,
      node({ x: 300, y: 55, w: 100, h: 60 }), // w: (300, 85)
    );
    expect(flat.points.every((point) => point.y === 85)).toBe(true);
    expect(flat.points[0]).toEqual({ x: 100, y: 85 });
    expect(flat.points[flat.points.length - 1]).toEqual({ x: 300, y: 85 });
  });

  it('poziome podejście na wysokości kotwicy północnej — słupek nie wystaje nad port', () => {
    // Zdjęcie od użytkownika: źródło na tej samej wysokości co górna krawędź
    // celu. Róg łokcia pada dokładnie na end, a ucieczka do s1 rysuje kreskę
    // w górę i z powrotem na tych samych pikselach.
    const from = node({ x: 0, y: 70, w: 100, h: 60 }); // wsch. kotwica (100, 100)
    const to = node({ x: 200, y: 100, w: 200, h: 120 }); // północna kotwica (300, 100)
    const route = routeEdge(edge({ from_side: 'e', to_side: 'n' }), from, to);
    expect(route.points).toEqual([
      { x: 100, y: 100 },
      { x: 114, y: 100 },
      { x: 300, y: 100 },
    ]);
  });

  it('lustrzany wypadek: kotwica południowa źródła w osi X z kotwicą wschodnią celu', () => {
    const from = node({ x: 200, y: 0, w: 200, h: 100 }); // pd. kotwica (300, 100)
    const to = node({ x: 200, y: 200, w: 100, h: 60 }); // wsch. kotwica (300, 230)
    const route = routeEdge(edge({ from_side: 's', to_side: 'e' }), from, to);
    expect(route.points).toEqual([
      { x: 300, y: 100 },
      { x: 300, y: 114 },
      { x: 300, y: 230 },
    ]);
  });

  it('linia prosta łączy kotwice', () => {
    const route = routeEdge(edge({ style: 'straight' }), node(), node({ x: 200, y: 0 }));
    expect(route.points).toHaveLength(2);
    // e węzła (0,0,100,60) to (100, 30); w węzła (200,0) to (200, 30)
    expect(route.d).toMatch(/^M100 30 L200 30$/);
  });

  it('ortogonalna robi rury przez środek między bokami', () => {
    const route = routeEdge(edge(), node(), node({ x: 200, y: 0 }));
    // e→w: wyjście, przełom pionowy pośrodku, wejście
    expect(route.points.length).toBeGreaterThanOrEqual(4);
    expect(route.points[0]).toEqual({ x: 100, y: 30 });
    expect(route.points[route.points.length - 1]).toEqual({ x: 200, y: 30 });
    // wszystkie odcinki prostopadłe lub równoległe do osi
    for (let i = 1; i < route.points.length; i += 1) {
      const dx = Math.abs(route.points[i].x - route.points[i - 1].x);
      const dy = Math.abs(route.points[i].y - route.points[i - 1].y);
      expect(dx < 0.01 || dy < 0.01).toBe(true);
    }
  });

  it('krzywa Beziera ma próbki i kąty końców', () => {
    const route = routeEdge(edge({ style: 'curve' }), node(), node({ x: 240, y: 40 }));
    expect(route.points.length).toBeGreaterThan(5);
    expect(Number.isFinite(route.startAngle)).toBe(true);
    expect(Number.isFinite(route.endAngle)).toBe(true);
  });

  it('łamana jedzie przez ręczne punkty przełamania', () => {
    const route = routeEdge(
      edge({ style: 'polyline', waypoints: [{ x: 150, y: -50 }] }),
      node(),
      node({ x: 200, y: 0 }),
    );
    expect(route.points.some((p) => p.x === 150 && p.y === -50)).toBe(true);
  });

  it('pointOnPolyline jeździ po długości łamanej', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(pointOnPolyline(points, 0)).toEqual({ x: 0, y: 0 });
    expect(pointOnPolyline(points, 0.5)).toEqual({ x: 100, y: 0 });
    expect(pointOnPolyline(points, 1)).toEqual({ x: 100, y: 100 });
  });
});

describe('geometria — końcówki i pomocnicze', () => {
  it('końcówka „brak" nie rysuje nic, inne dają ścieżkę', () => {
    expect(headPath('none', { x: 0, y: 0 }, 0)).toBeNull();
    for (const kind of ['arrow', 'open', 'triangle', 'diamond', 'circle', 'inheritance']) {
      expect(headPath(kind, { x: 10, y: 10 }, 0.5)).toBeTruthy();
    }
  });

  it('bbox widocznych węzłów z zapasem', () => {
    const bounds = nodesBounds([node(), node({ x: 200, y: 100 })], 10);
    // oba węzły 100×60: od (0,0) do (300,160), plus zapas 10 z każdej strony
    expect(bounds).toEqual({ x: -10, y: -10, w: 320, h: 180 });
    expect(nodesBounds([], 0)).toEqual({ x: 0, y: 0, w: 800, h: 600 });
  });

  it('zachodzą na siebie i krok wzdłuż prostej', () => {
    expect(rectsOverlap(node(), node({ x: 50, y: 30 }))).toBe(true);
    expect(rectsOverlap(node(), node({ x: 500, y: 500 }))).toBe(false);
    expect(stepAlong({ x: 0, y: 0 }, { x: 10, y: 0 }, 4)).toEqual({ x: 4, y: 0 });
    expect(angleTo({ x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2);
  });

  it('zawija tekst po szerokości i nie gubi akapitów', () => {
    const lines = wrapText('raz dwa trzy cztery pięć sześć siedem', 60, 13);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('raz dwa trzy cztery pięć sześć siedem');

    const paragraphs = wrapText('a\n\nb', 100, 13);
    expect(paragraphs).toEqual(['a', '', 'b']);
  });
});