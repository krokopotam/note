/**
 * Model diagramu: reguły, które decydują o zachowaniu edytora. Wszystko bez
 * DOM-u — funkcje dostają dane i zwracają nowe dane, więc testuje się je jak
 * czyste obliczenia.
 */
import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addNode,
  alignNodes,
  autoSizeContainer,
  childNodes,
  connectedTo,
  deleteEdges,
  deleteNodes,
  distributeNodes,
  dropTarget,
  duplicateNodes,
  edgeById,
  emptyDiagram,
  groupNodes,
  moveNodes,
  normalizeData,
  patchNodes,
  reconnectEdge,
  reorderNodes,
  searchNodes,
  snapValue,
  ungroupNodes,
  validateDiagram,
} from './model';
import type { ArchitectNode } from '../../api/types';

const template = (overrides: Partial<Parameters<typeof addNode>[1]> = {}) => ({
  id: 'rect',
  base: 'rect' as const,
  category: 'basic',
  w: 100,
  h: 60,
  fill: '#eee',
  ...overrides,
});

const withNodes = (count: number) => {
  let data = emptyDiagram();
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const result = addNode(data, template(), 100 + i * 200, 100);
    data = result.data;
    ids.push(result.node.id);
  }
  return { data, ids };
};

describe('model — węzły', () => {
  it('dodaje węzeł z elementu biblioteki w podanym punkcie', () => {
    const { data, node } = (() => {
      const base = emptyDiagram();
      const result = addNode(base, template(), 40, 60);
      return { data: result.data, node: result.node };
    })();

    expect(data.nodes).toHaveLength(1);
    expect(node).toMatchObject({ x: 40, y: 60, w: 100, h: 60, shape: 'rect', layer_id: 'default' });
  });

  it('przesuwa węzły razem z dziećmi kontenera', () => {
    let data = emptyDiagram();
    const container = addNode(data, template({ id: 'container', base: 'container', w: 300, h: 200 }), 0, 0);
    data = container.data;
    const child = addNode(data, template(), 50, 50);
    data = { ...child.data, nodes: child.data.nodes.map((node) => (node.id === child.node.id ? { ...node, parent_id: container.node.id } : node)) };

    const moved = moveNodes(data, [container.node.id], 100, 200);
    const movedChild = moved.nodes.find((node) => node.id === child.node.id)!;
    expect(movedChild.x).toBe(150);
    expect(movedChild.y).toBe(250);
  });

  it('usunięcie węzła zabiera jego konektory', () => {
    const { data, ids } = withNodes(2);
    const connected = addEdge(data, ids[0], ids[1]);

    const deleted = deleteNodes(connected.data, [ids[0]]);
    expect(deleted.nodes).toHaveLength(1);
    expect(deleted.edges).toHaveLength(0);
  });

  it('usunięcie kontenera zabiera zawartość', () => {
    let data = emptyDiagram();
    const container = addNode(data, template({ base: 'container', w: 300, h: 200 }), 0, 0);
    data = container.data;
    const child = addNode(data, template(), 50, 50);
    data = { ...child.data, nodes: child.data.nodes.map((node) => (node.id === child.node.id ? { ...node, parent_id: container.node.id } : node)) };

    const deleted = deleteNodes(data, [container.node.id]);
    expect(deleted.nodes).toHaveLength(0);
  });

  it('duplikuje zaznaczenie z nowymi identyfikatorami', () => {
    const { data, ids } = withNodes(2);
    const connected = addEdge(data, ids[0], ids[1]);

    const result = duplicateNodes(connected.data, ids);
    expect(result.newIds).toHaveLength(2);
    expect(result.data.nodes).toHaveLength(4);
    expect(result.data.edges).toHaveLength(2);
    expect(result.data.nodes[2].x).toBe(connected.data.nodes[0].x + 24);
  });

  it('grupowanie tworzy kontener dokładny do zawartości, rozgrupowanie go znosi', () => {
    const { data, ids } = withNodes(3);
    const grouped = groupNodes(data, ids);
    expect(grouped.containerId).toBeTruthy();

    const container = grouped.data.nodes.find((node) => node.id === grouped.containerId)!;
    expect(container.container).toBe(true);
    // Kontener obejmuje wszystkie dzieci z zapasem.
    for (const id of ids) {
      const node = grouped.data.nodes.find((item) => item.id === id)!;
      expect(node.parent_id).toBe(grouped.containerId);
      expect(node.x).toBeGreaterThanOrEqual(container.x);
      expect(node.y).toBeGreaterThanOrEqual(container.y);
    }

    const ungrouped = ungroupNodes(grouped.data, grouped.containerId);
    expect(ungrouped.nodes).toHaveLength(3);
    expect(ungrouped.nodes.every((node) => node.parent_id === null)).toBe(true);
  });

  it('grupuje mniej niż dwa węzły tylko po cichu', () => {
    const { data, ids } = withNodes(1);
    const result = groupNodes(data, ids);
    expect(result.containerId).toBe('');
    expect(result.data).toBe(data);
  });
});

describe('model — konektory', () => {
  it('łączy węzły i potrafi policzyć sąsiedztwo', () => {
    const { data, ids } = withNodes(3);
    let next = addEdge(data, ids[0], ids[1]).data;
    next = addEdge(next, ids[1], ids[2]).data;

    expect(connectedTo(next, ids[1]).sort()).toEqual([ids[0], ids[2]].sort());
    expect(deleteEdges(next, [next.edges[0].id]).edges).toHaveLength(1);
  });

  it('konektor dziedziczy podane właściwości', () => {
    const { data, ids } = withNodes(2);
    const result = addEdge(data, ids[0], ids[1], { label: 'TCP : 5432', end_head: 'open', dashed: true });
    expect(result.edge).toMatchObject({ label: 'TCP : 5432', end_head: 'open', dashed: true, from: ids[0], to: ids[1] });
  });

  it('rekoniekt grotu na inny element: to + auto, reszta nietknięta, waypointy skasowane', () => {
    const { data, ids } = withNodes(3);
    const made = addEdge(data, ids[0], ids[1], { waypoints: [{ x: 200, y: 100 }], label: 'HTTPS' });

    const next = reconnectEdge(made.data, made.edge.id, 'to', ids[2], 'auto');
    const edge = edgeById(next, made.edge.id)!;
    expect(edge.to).toBe(ids[2]);
    expect(edge.to_side).toBe('auto');
    expect(edge.waypoints).toEqual([]);
    // reszta konektora bez zmian — kierunek, etykieta, ogon
    expect(edge.from).toBe(ids[0]);
    expect(edge.from_side).toBe('auto');
    expect(edge.label).toBe('HTTPS');
  });

  it('rekoniekt ogona na port: from + wybrany bok', () => {
    const { data, ids } = withNodes(3);
    const made = addEdge(data, ids[0], ids[1]);

    const next = reconnectEdge(made.data, made.edge.id, 'from', ids[2], 'n');
    const edge = edgeById(next, made.edge.id)!;
    expect(edge.from).toBe(ids[2]);
    expect(edge.from_side).toBe('n');
    expect(edge.to).toBe(ids[1]);
  });

  it('rekoniekt na ten sam element zmienia tylko bok', () => {
    const { data, ids } = withNodes(2);
    const made = addEdge(data, ids[0], ids[1], { to_side: 'e', waypoints: [{ x: 5, y: 5 }] });

    const next = reconnectEdge(made.data, made.edge.id, 'to', ids[1], 'w');
    const edge = edgeById(next, made.edge.id)!;
    expect(edge.to).toBe(ids[1]);
    expect(edge.to_side).toBe('w');
    expect(edge.from).toBe(ids[0]);
    expect(edge.waypoints).toEqual([]);
  });

  it('rekoniekt odrzuca pętlę self i niebyłe id — dane bez zmian', () => {
    const { data, ids } = withNodes(2);
    const made = addEdge(data, ids[0], ids[1], { waypoints: [{ x: 9, y: 9 }] });

    // grot na element ogona i odwrotnie — pętla self niedozwolona
    expect(reconnectEdge(made.data, made.edge.id, 'to', ids[0], 'auto')).toBe(made.data);
    expect(reconnectEdge(made.data, made.edge.id, 'from', ids[1], 'auto')).toBe(made.data);
    // niebyły konektor / niebyły węzeł
    expect(reconnectEdge(made.data, 'niebyly-konektor', 'to', ids[1], 'auto')).toBe(made.data);
    expect(reconnectEdge(made.data, made.edge.id, 'to', 'nic', 'auto')).toBe(made.data);
    // a stan sprzed próby jest nietknięty
    const edge = edgeById(made.data, made.edge.id)!;
    expect(edge.to).toBe(ids[1]);
    expect(edge.waypoints).toEqual([{ x: 9, y: 9 }]);
  });
});

describe('model — warstwy', () => {
  it('dodaje, zmienia, przenosi i usuwa warstwy', async () => {
    const { addLayer, patchLayer, moveLayer, deleteLayer } = await import('./model');
    let data = emptyDiagram();
    const first = addLayer(data, 'Sieć');
    data = first.data;
    expect(data.layers.map((layer) => layer.name)).toEqual(['Domyślna', 'Sieć']);

    data = patchLayer(data, first.layer.id, { visible: false });
    expect(data.layers[1].visible).toBe(false);

    data = moveLayer(data, first.layer.id, -1);
    expect(data.layers.map((layer) => layer.name)).toEqual(['Sieć', 'Domyślna']);

    data = deleteLayer(data, first.layer.id);
    expect(data.layers).toHaveLength(1);
  });

  it('nie usuwa jedinej warstwy i nie rusza domyślnej', async () => {
    const { deleteLayer } = await import('./model');
    const data = emptyDiagram();
    expect(deleteLayer(data, 'default')).toBe(data);
  });
});

describe('model — wyrównanie i kolejność', () => {
  it('wyrównuje do lewej, środka i góry', () => {
    const { data, ids } = withNodes(3);
    // Ustawiam węzły nierówno ręcznie.
    let next = data;
    next = { ...next, nodes: next.nodes.map((node, index) => ({ ...node, x: [300, 100, 200][index], y: [50, 250, 150][index] })) };

    const left = alignNodes(next, ids, 'left');
    expect(left.nodes.every((node) => node.x === 100)).toBe(true);

    const top = alignNodes(next, ids, 'top');
    expect(top.nodes.every((node) => node.y === 50)).toBe(true);
  });

  it('rozkłada równomiernie w poziomie', () => {
    const { data, ids } = withNodes(3);
    let next = data;
    next = { ...next, nodes: next.nodes.map((node, index) => ({ ...node, x: [0, 500, 100][index] })) };

    const spread = distributeNodes(next, ids, 'h');
    const xs = spread.nodes.map((node) => node.x).sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBe(xs[2] - xs[1]);
  });

  it('zmienia kolejność na wierzch i na spód', () => {
    const { data, ids } = withNodes(3);
    const front = reorderNodes(data, [ids[0]], 'front');
    const ordered = [...front.nodes].sort((a, b) => a.z - b.z);
    expect(ordered[ordered.length - 1].id).toBe(ids[0]);

    const back = reorderNodes(data, [ids[2]], 'back');
    const orderedBack = [...back.nodes].sort((a, b) => a.z - b.z);
    expect(orderedBack[0].id).toBe(ids[2]);
  });
});

describe('model — pomocnicze', () => {
  it('przyciąga do siatki tylko kiedy włączone', () => {
    expect(snapValue(23, 20, true)).toBe(20);
    expect(snapValue(23, 20, false)).toBe(23);
  });

  it('znajduje kontener, w który upuszcza się środek węzła', () => {
    let data = emptyDiagram();
    const container = addNode(data, template({ base: 'container', w: 400, h: 300 }), 0, 0);
    data = container.data;
    const inside = addNode(data, template(), 100, 100);
    const outside = addNode(inside.data, template(), 800, 800);

    expect(dropTarget(outside.data, inside.node)).toBe(container.node.id);
    expect(dropTarget(outside.data, outside.node)).toBeNull();
  });

  it('dociąga kontener auto-size do zawartości', () => {
    let data = emptyDiagram();
    const container = addNode(data, template({ base: 'container', w: 400, h: 300 }), 0, 0);
    data = container.data;
    // Dziecko (50, 50) o rozmiarze 100×60: obwód z zapasem to 140×124.
    const child = addNode(data, template(), 50, 50);
    data = {
      ...child.data,
      nodes: child.data.nodes.map((node) =>
        node.id === container.node.id ? { ...node, auto_size: true } : node.id === child.node.id ? { ...node, parent_id: container.node.id } : node,
      ),
    };

    const sized = autoSizeContainer(data, container.node.id);
    const sizedContainer = sized.nodes.find((node) => node.id === container.node.id)!;
    expect(sizedContainer.w).toBe(140);
    expect(sizedContainer.h).toBe(124);
  });

  it('szuka po nazwie, typie i właściwościach', () => {
    const { data, ids } = withNodes(2);
    const named = patchNodes(data, [ids[0]], { text: 'Baza produkcyjna' });
    expect(searchNodes(named, 'produkcyj')).toEqual([ids[0]]);
    expect(searchNodes(named, 'rect')).toHaveLength(2);
    expect(searchNodes(named, '')).toEqual([]);
  });

  it('walidacja wyłapuje osierocone elementy i puste cele', () => {
    const { data, ids } = withNodes(2);
    const issues = validateDiagram(data);
    expect(issues.filter((issue) => issue.kind === 'orphan')).toHaveLength(2);

    const connected = addEdge(data, ids[0], ids[1]).data;
    expect(validateDiagram(connected).filter((issue) => issue.kind === 'orphan')).toHaveLength(0);
  });

  it('normalizuje dane z pliku i odrzuca nieznany format', () => {
    const { data } = withNodes(1);
    const normalized = normalizeData(JSON.parse(JSON.stringify(data)));
    expect(normalized).not.toBeNull();
    expect(normalized!.nodes).toHaveLength(1);

    expect(normalizeData({ format: 99 })).toBeNull();
    expect(normalizeData('śmieci')).toBeNull();
    expect(normalizeData(null)).toBeNull();
  });

  it('childNodes zwraca tylko bezpośrednie dzieci', () => {
    let data = emptyDiagram();
    const container = addNode(data, template({ base: 'container', w: 300, h: 200 }), 0, 0);
    data = container.data;
    const child = addNode(data, template(), 50, 50);
    data = { ...child.data, nodes: child.data.nodes.map((node) => (node.id === child.node.id ? { ...node, parent_id: container.node.id } : node)) };
    const grandchild = addNode(data, template(), 60, 60);
    data = { ...grandchild.data, nodes: grandchild.data.nodes.map((node) => (node.id === grandchild.node.id ? { ...node, parent_id: child.node.id } : node)) };

    expect(childNodes(data, container.node.id).map((node: ArchitectNode) => node.id)).toEqual([child.node.id]);
  });
});