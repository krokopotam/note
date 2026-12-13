import { describe, expect, it } from 'vitest';
import { circularLayout, forceLayout, gridLayout, hierarchicalLayout, treeLayout } from './layouts';
import { addEdge, addNode, emptyDiagram } from './model';
import type { ArchitectDiagramData } from '../../api/types';

const template = { id: 'rect', base: 'rect' as const, category: 'basic', w: 100, h: 60, fill: '#eee' };

/** Łańcuch 0→1→2→3 plus rozgałęzienie 1→4: coś do poskładania. */
const chain = (): { data: ArchitectDiagramData; ids: string[] } => {
  let data = emptyDiagram();
  const ids: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const result = addNode(data, template, i * 60, i * 40);
    data = result.data;
    ids.push(result.node.id);
  }
  data = addEdge(data, ids[0], ids[1]).data;
  data = addEdge(data, ids[1], ids[2]).data;
  data = addEdge(data, ids[2], ids[3]).data;
  data = addEdge(data, ids[1], ids[4]).data;
  return { data, ids };
};

const positionsOf = (data: ArchitectDiagramData, ids: string[]) =>
  ids.map((id) => {
    const node = data.nodes.find((entry) => entry.id === id)!;
    return { x: node.x, y: node.y };
  });

describe('automatyczne rozmieszczanie', () => {
  it('hierarchiczny ustawia korzeń nad potomkami', () => {
    const { data, ids } = chain();
    const laid = hierarchicalLayout(data);
    const root = laid.nodes.find((node) => node.id === ids[0])!;
    const child = laid.nodes.find((node) => node.id === ids[1])!;
    expect(child.y).toBeGreaterThan(root.y);
  });

  it('drzewo trzyma korzeń na górze, a dzieci pod nim', () => {
    const { data, ids } = chain();
    const laid = treeLayout(data, ids[0]);
    const root = laid.nodes.find((node) => node.id === ids[0])!;
    for (const id of ids.slice(1)) {
      const node = laid.nodes.find((entry) => entry.id === id)!;
      expect(node.y).toBeGreaterThan(root.y);
    }
  });

  it('koło rozstawia elementy wokół środka masy', () => {
    const { data, ids } = chain();
    const laid = circularLayout(data);
    const xs = laid.nodes.map((node) => node.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(100);
    expect(ids).toHaveLength(5);
  });

  it('siatka ustawia wierszami po perRow', () => {
    const { data } = chain();
    const laid = gridLayout(data, 2);
    const rows = new Set(laid.nodes.map((node) => node.y));
    expect(rows.size).toBe(3); // 5 elementów po 2 w wierszu = 3 wiersze
  });

  it('siły nie psują danych (wszystkie węzły na miejscu, liczby skończone)', () => {
    const { data, ids } = chain();
    const laid = forceLayout(data, 30);
    for (const id of ids) {
      const node = laid.nodes.find((entry) => entry.id === id)!;
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
  });

  it('layout nie dotyka kontenerów', () => {
    let data = emptyDiagram();
    const container = addNode(data, { ...template, id: 'container', base: 'container', w: 300, h: 200 }, 500, 500);
    data = container.data;
    const inner = addNode(data, template, 20, 20);
    data = addEdge(inner.data, inner.node.id, container.node.id).data;

    const laid = hierarchicalLayout(data);
    const laidContainer = laid.nodes.find((node) => node.id === container.node.id)!;
    expect(laidContainer.x).toBe(500);
    expect(laidContainer.y).toBe(500);
  });

  it('pusty diagram przechodzi przez każdy layout bez zmian', () => {
    const empty = emptyDiagram();
    expect(hierarchicalLayout(empty).nodes).toEqual([]);
    expect(treeLayout(empty, 'nic').nodes).toEqual([]);
    expect(circularLayout(empty).nodes).toEqual([]);
    expect(gridLayout(empty, 3).nodes).toEqual([]);
    expect(forceLayout(empty).nodes).toEqual([]);
  });

  it('positionsOf czyta to, co layout zapisał', () => {
    const { data, ids } = chain();
    const laid = gridLayout(data, 3);
    expect(positionsOf(laid, ids)).toHaveLength(5);
  });
});