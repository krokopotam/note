/**
 * Automatyczne rozmieszczanie: hierarchiczny, drzewo, koło, siatka i siły.
 *
 * Każda funkcja dostaje dane i zwraca je z nowymi współrzędnymi węzłów
 * (czyste — te same testy co reszty modelu). Kontenery zostają tam, gdzie
 * stały: rozmieszczanie ogarnia elementy wewnątrz, a granice systemów
 * człowiek ustawia sam.
 */
import type { ArchitectDiagramData, ArchitectNode } from '../../api/types';
import { centerOf } from './geometry';

export interface LayoutOptions {
  /** Odległość między węzłami wzdłuż poziomu (px). */
  gapX?: number;
  /** Odległość między poziomami (px). */
  gapY?: number;
  /** Węzły pomijane (np. kontenery) — dostają stare miejsca. */
  skip?: (node: ArchitectNode) => boolean;
}

const isContainer = (node: ArchitectNode) => node.container;

/**
 * Hierarchiczny (uproszczony Sugiyama): rzędy z największej drogi od korzeni,
 * w rzędzie węzły po środku masy sąsiadów z rodziców. Dwie przemiany barycentru
 * wystarczają, żeby duże diagramy przestały być krzyżem drutów.
 */
export function hierarchicalLayout(
  data: ArchitectDiagramData,
  options: LayoutOptions = {},
): ArchitectDiagramData {
  const gapX = options.gapX ?? 60;
  const gapY = options.gapY ?? 90;
  const skip = options.skip ?? isContainer;

  const movable = data.nodes.filter((node) => !skip(node));
  if (movable.length === 0) return data;

  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  const byId = new Map(movable.map((node) => [node.id, node]));

  for (const node of movable) {
    parents.set(node.id, []);
    children.set(node.id, []);
  }
  for (const edge of data.edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    children.get(edge.from)!.push(edge.to);
    parents.get(edge.to)!.push(edge.from);
  }

  // Rzędy: najdłuższa ścieżka od korzenia (korzeń = bez rodziców).
  const roots = movable.filter((node) => parents.get(node.id)!.length === 0);
  const rank = new Map<string, number>();
  const queue: Array<{ id: string; r: number }> = roots.map((node) => ({ id: node.id, r: 0 }));
  const guard = new Set<string>();
  while (queue.length > 0) {
    const { id, r } = queue.shift()!;
    if (guard.has(id)) continue;
    guard.add(id);
    rank.set(id, Math.max(rank.get(id) ?? 0, r));
    for (const child of children.get(id) ?? []) {
      if (!rank.has(child) || rank.get(child)! < r + 1) {
        rank.set(child, r + 1);
        queue.push({ id: child, r: r + 1 });
      }
    }
  }
  // Węzły spoza spójności z korzeniami (cykle, osamotnione) dostają swój rząd.
  for (const node of movable) {
    if (!rank.has(node.id)) rank.set(node.id, 0);
  }

  const levels = new Map<number, ArchitectNode[]>();
  for (const node of movable) {
    const r = rank.get(node.id)!;
    const list = levels.get(r) ?? [];
    list.push(node);
    levels.set(r, list);
  }

  const sortedRanks = [...levels.keys()].sort((a, b) => a - b);
  const position = new Map<string, { x: number; y: number }>();

  // Punkt odniesienia: środek ciężkości istniejącej zawartości, żeby layout
  // nie wyskakiwał w rogal diagramu.
  const anchor = centerOf(movable[0]);
  let y = anchor.y;

  for (const r of sortedRanks) {
    const list = levels.get(r)!;
    // Środek masy parentów → porządek w rzędzie (jedna przemiana barycentru).
    list.sort((a, b) => barycenter(a, parents, position) - barycenter(b, parents, position));

    const totalWidth = list.reduce((sum, node) => sum + node.w, 0) + gapX * (list.length - 1);
    let x = anchor.x - totalWidth / 2;
    for (const node of list) {
      position.set(node.id, { x, y });
      x += node.w + gapX;
    }
    const levelHeight = Math.max(...list.map((node) => node.h));
    y += levelHeight + gapY;
  }

  return applyPositions(data, position, skip);
}

function barycenter(
  node: ArchitectNode,
  parents: Map<string, string[]>,
  position: Map<string, { x: number; y: number }>,
): number {
  const parentIds = parents.get(node.id) ?? [];
  const known = parentIds
    .map((id) => position.get(id))
    .filter((point): point is { x: number; y: number } => point !== undefined);
  if (known.length === 0) return centerOf(node).x;
  return known.reduce((sum, point) => sum + point.x + 0, 0) / known.length;
}

/** Drzewo: to samo co hierarchiczne, ale od wskazanego korzenia. */
export function treeLayout(
  data: ArchitectDiagramData,
  rootId: string,
  options: LayoutOptions = {},
): ArchitectDiagramData {
  const gapX = options.gapX ?? 40;
  const gapY = options.gapY ?? 80;
  const skip = options.skip ?? isContainer;

  const children = new Map<string, string[]>();
  for (const node of data.nodes) children.set(node.id, []);
  for (const edge of data.edges) {
    if (children.has(edge.from)) children.get(edge.from)!.push(edge.to);
  }

  const position = new Map<string, { x: number; y: number }>();
  let nextX = 0;
  const root = data.nodes.find((node) => node.id === rootId);
  if (!root) return data;

  const walk = (id: string, depth: number): number => {
    const node = data.nodes.find((entry) => entry.id === id);
    if (!node) return 0;
    const kids = (children.get(id) ?? []).filter((childId) => {
      const child = data.nodes.find((entry) => entry.id === childId);
      return child && !skip(child);
    });
    let x: number;
    if (kids.length === 0) {
      x = nextX;
      nextX += node.w + gapX;
    } else {
      const centers = kids.map((kidId) => walk(kidId, depth + 1));
      x = (Math.min(...centers) + Math.max(...centers)) / 2;
    }
    position.set(id, { x: x - node.w / 2, y: depth * (node.h + gapY) });
    return x;
  };

  walk(rootId, 0);
  return applyPositions(data, position, skip);
}

/** Koło: elementy wokół środka masy, od najstarszego. */
export function circularLayout(
  data: ArchitectDiagramData,
  options: LayoutOptions = {},
): ArchitectDiagramData {
  const skip = options.skip ?? isContainer;
  const radius = options.gapX ?? 260;
  const movable = data.nodes.filter((node) => !skip(node));
  if (movable.length === 0) return data;

  const cx = movable.reduce((sum, node) => sum + centerOf(node).x, 0) / movable.length;
  const cy = movable.reduce((sum, node) => sum + centerOf(node).y, 0) / movable.length;

  const position = new Map<string, { x: number; y: number }>();
  movable.forEach((node, index) => {
    const angle = (index / movable.length) * Math.PI * 2 - Math.PI / 2;
    position.set(node.id, {
      x: cx + Math.cos(angle) * radius - node.w / 2,
      y: cy + Math.sin(angle) * radius * 0.7 - node.h / 2,
    });
  });
  return applyPositions(data, position, skip);
}

/** Siatka: porządek wojskowy — wiersze po `perRow` elementów. */
export function gridLayout(
  data: ArchitectDiagramData,
  perRow: number,
  options: LayoutOptions = {},
): ArchitectDiagramData {
  const gapX = options.gapX ?? 40;
  const gapY = options.gapY ?? 40;
  const skip = options.skip ?? isContainer;
  const movable = data.nodes.filter((node) => !skip(node));
  if (movable.length === 0) return data;

  const cellW = Math.max(...movable.map((node) => node.w)) + gapX;
  const cellH = Math.max(...movable.map((node) => node.h)) + gapY;
  const anchor = centerOf(movable[0]);

  const position = new Map<string, { x: number; y: number }>();
  movable.forEach((node, index) => {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    position.set(node.id, {
      x: anchor.x + col * cellW - node.w / 2,
      y: anchor.y + row * cellH - node.h / 2,
    });
  });
  return applyPositions(data, position, skip);
}

/**
 * Siły (Fruchterman–Reingold w uproszczeniu): odpychanie par + przyciąganie
 * konektorów, ~120 iteracji. Nie jest to rysunek do publikacji — to sugestia
 * układu, kiedy człowiek nie wie, gdzie to postawić.
 */
export function forceLayout(
  data: ArchitectDiagramData,
  iterations = 120,
): ArchitectDiagramData {
  const skip = isContainer;
  const movable = data.nodes.filter((node) => !skip(node));
  if (movable.length < 2) return data;

  // Obszar referencyjny: 1000×700 px na element — odległość k skaluje się
  // do liczby węzłów, więc małe grafiki nie rozjeżdżają się na całą scenę.
  const k = Math.sqrt(700_000 / movable.length);
  const positions = new Map<string, { x: number; y: number }>();
  for (const node of movable) {
    const center = centerOf(node);
    positions.set(node.id, { x: center.x, y: center.y });
  }

  let temperature = k * 4;
  for (let step = 0; step < iterations; step += 1) {
    const delta = new Map<string, { x: number; y: number }>();
    for (const node of movable) delta.set(node.id, { x: 0, y: 0 });

    // Odpychanie wszystkich par.
    for (let i = 0; i < movable.length; i += 1) {
      for (let j = i + 1; j < movable.length; j += 1) {
        const a = positions.get(movable[i].id)!;
        const b = positions.get(movable[j].id)!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const force = (k * k) / distance;
        const ux = (dx / distance) * force;
        const uy = (dy / distance) * force;
        const da = delta.get(movable[i].id)!;
        const db = delta.get(movable[j].id)!;
        da.x += ux;
        da.y += uy;
        db.x -= ux;
        db.y -= uy;
      }
    }

    // Przyciąganie po konektorach.
    for (const edge of data.edges) {
      if (!positions.has(edge.from) || !positions.has(edge.to)) continue;
      const a = positions.get(edge.from)!;
      const b = positions.get(edge.to)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = (distance * distance) / k;
      const ux = (dx / distance) * force;
      const uy = (dy / distance) * force;
      const da = delta.get(edge.from)!;
      const db = delta.get(edge.to)!;
      da.x -= ux;
      da.y -= uy;
      db.x += ux;
      db.y += uy;
    }

    // Ruch z ograniczeniem temperatury.
    for (const node of movable) {
      const point = positions.get(node.id)!;
      const move = delta.get(node.id)!;
      const length = Math.max(0.01, Math.hypot(move.x, move.y));
      point.x += (move.x / length) * Math.min(length, temperature);
      point.y += (move.y / length) * Math.min(length, temperature);
    }
    temperature *= 0.95;
  }

  const position = new Map<string, { x: number; y: number }>();
  for (const node of movable) {
    const point = positions.get(node.id)!;
    position.set(node.id, { x: point.x - node.w / 2, y: point.y - node.h / 2 });
  }
  return applyPositions(data, position, skip);
}

function applyPositions(
  data: ArchitectDiagramData,
  position: Map<string, { x: number; y: number }>,
  skip: (node: ArchitectNode) => boolean,
): ArchitectDiagramData {
  return {
    ...data,
    nodes: data.nodes.map((node) => {
      if (skip(node)) return node;
      const next = position.get(node.id);
      return next ? { ...node, x: Math.round(next.x), y: Math.round(next.y) } : node;
    }),
  };
}