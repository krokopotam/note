/**
 * Canvas: gest przeciągania końca konektora na inny punkt styku. Store realny
 * (gest kończy się w `commit`), API nie jest w ogóle potrzebne — Canvas
 * rozmawia wyłącznie ze store'em. Punkty przeliczamy przez bieżący viewport,
 * bo Mount dopasowuje widok do zawartości.
 */
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Canvas } from './Canvas';
import { resetArchitect, useArchitect } from './architectStore';
import { addEdge, addNode, emptyDiagram } from './model';
import { ANCHOR_SIDES } from './geometry';
import type { ArchitectDiagramData } from '../../api/types';

const template = { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' } as const;

interface Fixture {
  data: ArchitectDiagramData;
  a: { id: string; x: number; y: number; w: number; h: number };
  b: { id: string; x: number; y: number; w: number; h: number };
  c: { id: string; x: number; y: number; w: number; h: number };
  edgeId: string;
}

function fixture(): Fixture {
  let data = emptyDiagram();
  const a = addNode(data, template, 0, 0);
  data = a.data;
  const b = addNode(data, template, 300, 0);
  data = b.data;
  const c = addNode(data, template, 0, 300);
  data = c.data;
  const made = addEdge(data, a.node.id, b.node.id, { waypoints: [{ x: 200, y: 10 }] });
  return { data: made.data, a: a.node, b: b.node, c: c.node, edgeId: made.edge.id };
}

/** Punkt układu diagramu → współrzędne klienta (jsdom: rect SVG w zerze). */
function client(point: { x: number; y: number }) {
  const { x, y, zoom } = useArchitect.getState().viewport;
  return { clientX: x + point.x * zoom, clientY: y + point.y * zoom };
}

function edgeOf(data: ArchitectDiagramData, id: string) {
  return data.edges.find((edge) => edge.id === id)!;
}

/** pointerdown na uchwycie, ruch przez punkty, puszczenie na ostatnim. */
function dragEnd(handle: Element, path: Array<{ x: number; y: number }>) {
  const svg = document.querySelector('svg')!;
  fireEvent.pointerDown(handle, client(path[0]));
  for (const point of path.slice(1)) fireEvent.pointerMove(svg, client(point));
  fireEvent.pointerUp(svg, client(path[path.length - 1]));
}

let fix: Fixture;

beforeEach(() => {
  resetArchitect();
  fix = fixture();
  useArchitect.setState({
    projectId: 1,
    diagramId: 10,
    data: fix.data,
    selection: [],
    edgeSelection: [fix.edgeId],
    saveState: 'saved',
  });
});

/**
 * Montaż: po `render` efekt `fitView` policzy widok od zera (jsdom ma prostokąt
 * 0×0), więc ustawiamy viewport jawnie — inaczej tolerancja portów
 * (`11 / zoom`) rozjedzie się w skali diagramu.
 */
function mounted() {
  const view = render(<Canvas readOnly={false} />);
  useArchitect.setState({ viewport: { x: 0, y: 0, zoom: 1 } });
  return view;
}

describe('Canvas — przeciąganie końca konektora', () => {
  it('AC-1: jedno zaznaczenie konektora daje dwa uchwyty; brak ich bez zaznaczenia i w read-only', () => {
    const { rerender } = mounted();
    expect(document.querySelector('[data-edge-end="from"]')).toBeTruthy();
    expect(document.querySelector('[data-edge-end="to"]')).toBeTruthy();

    // zaznaczenie węzła, nie konektora → uchwytów brak
    useArchitect.setState({ selection: [fix.a.id], edgeSelection: [] });
    rerender(<Canvas readOnly={false} />);
    expect(document.querySelector('[data-edge-end]')).toBeNull();

    // dwa konektory naraz → uchwytów brak
    const two = addEdge(fix.data, fix.a.id, fix.c.id);
    useArchitect.setState({ selection: [], edgeSelection: [fix.edgeId, two.edge.id] });
    rerender(<Canvas readOnly={false} />);
    expect(document.querySelector('[data-edge-end]')).toBeNull();

    // read-only → uchwytów brak
    useArchitect.setState({ edgeSelection: [fix.edgeId] });
    rerender(<Canvas readOnly />);
    expect(document.querySelector('[data-edge-end]')).toBeNull();
  });

  it('AC-2: grot przeciągnięty na ciało innego elementu — to siada, to_side auto, kierunek zostaje', () => {
    mounted();
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 }, // start: kotwica 'w' węzła B (autoSide A→B)
      { x: fix.c.x + 60, y: fix.c.y + 30 }, // ciało C, z daleka od portów
    ]);

    const edge = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(edge.to).toBe(fix.c.id);
    expect(edge.to_side).toBe('auto');
    expect(edge.from).toBe(fix.a.id); // ogon i kierunek nietknięte
    expect(useArchitect.getState().saveState).toBe('dirty');
  });

  it('AC-3: upuszczenie na kółku portu ustawia bok tego portu', () => {
    mounted();
    // wschodni port C: (c.x + c.w, c.y + h/2)
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.c.x + fix.c.w, y: fix.c.y + fix.c.h / 2 },
    ]);

    const edge = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(edge.to).toBe(fix.c.id);
    expect(edge.to_side).toBe('e');
  });

  it('AC-4: upuszczenie na tym samym elemencie zmienia tylko bok', () => {
    mounted();
    // północny port B — grot zostaje przy B, zmienia się bok 'auto' → 'n'
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.b.x + fix.b.w / 2, y: fix.b.y },
    ]);

    const edge = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(edge.to).toBe(fix.b.id);
    expect(edge.to_side).toBe('n');
    expect(edge.from).toBe(fix.a.id);
  });

  it('AC-5: tło, pętla self i ukryty element anulują gest bez zmian w danych i historii', () => {
    const before = useArchitect.getState().data!;
    mounted();

    // upuszczenie w tle
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: 250, y: 250 },
    ]);
    expect(useArchitect.getState().data).toBe(before);
    expect(useArchitect.getState().saveState).toBe('saved');

    // grot na węzeł ogona → pętla self, kandydat wykluczony
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.a.x + 50, y: fix.a.y + 30 },
    ]);
    expect(useArchitect.getState().data).toBe(before);

    // ukryty element nie jest kandydatem
    const d = addNode(before, template, 600, 0);
    useArchitect.setState({
      data: { ...d.data, nodes: d.data.nodes.map((node) => (node.id === d.node.id ? { ...node, hidden: true } : node)) },
    });
    const beforeHidden = useArchitect.getState().data;
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: 650, y: 30 },
    ]);
    expect(useArchitect.getState().data).toBe(beforeHidden);

    // brak wpisu w historii — undo nadal nieaktywne
    expect(useArchitect.getState().canUndo).toBe(false);
  });

  it('AC-1/AC-5: w read-only gest nie ma czym zacząć i nie zmienia danych', () => {
    render(<Canvas readOnly />);
    useArchitect.setState({ viewport: { x: 0, y: 0, zoom: 1 } });
    const before = useArchitect.getState().data!;
    const edgeEl = document.querySelector('[data-edge-id]')!;
    // próba po miejscu, gdzie w edytorze byłby uchwyt grotu
    fireEvent.pointerDown(edgeEl, client({ x: fix.b.x, y: fix.b.y + fix.b.h / 2 }));
    fireEvent.pointerMove(document.querySelector('svg')!, client({ x: fix.c.x + 60, y: fix.c.y + 30 }));
    fireEvent.pointerUp(document.querySelector('svg')!, client({ x: fix.c.x + 60, y: fix.c.y + 30 }));

    expect(document.querySelector('[data-edge-end]')).toBeNull();
    expect(useArchitect.getState().data).toBe(before);
  });

  it('AC-4: rekoniekt na kotwicę 1/4 górnego boku — to_side = n1', () => {
    mounted();
    // północna ćwierć C: (25, 300) — od środka (50,300) dalej niż zasięg chwytu
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.c.x + fix.c.w * 0.25, y: fix.c.y },
    ]);

    const edge = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(edge.to).toBe(fix.c.id);
    expect(edge.to_side).toBe('n1');
  });

  it('AC-4: rekoniekt wpuszczony w głąb ciała bliżej rogu — to_side = róg', () => {
    mounted();
    // punkt (98,358) leży w ciele C, ale najbliższa kotwica to róg `se`
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.c.x + fix.c.w - 2, y: fix.c.y + fix.c.h - 2 },
    ]);

    const edge = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(edge.to).toBe(fix.c.id);
    expect(edge.to_side).toBe('se');
  });

  it('AC-3/AC-4: węzeł wystawia szesnaście portów, a złapanie rogu startuje połączenie z tym rogiem', () => {
    useArchitect.setState({ selection: [fix.a.id], edgeSelection: [] });
    mounted();
    const svg = document.querySelector('svg')!;
    expect(ANCHOR_SIDES).toHaveLength(16);
    for (const side of ANCHOR_SIDES) {
      expect(document.querySelector(`circle[data-port-node="${fix.a.id}"][data-port-side="${side}"]`)).toBeTruthy();
    }

    // chwyt = niewidoczny powiększacz przed widocznym kółkiem portu
    const grab = document
      .querySelector(`circle[data-port-node="${fix.a.id}"][data-port-side="se"]`)!
      .previousElementSibling!;
    fireEvent.pointerDown(grab, client({ x: fix.a.x + fix.a.w, y: fix.a.y + fix.a.h }));
    fireEvent.pointerMove(svg, client({ x: fix.c.x + 50, y: fix.c.y + 30 }));
    fireEvent.pointerUp(svg, client({ x: fix.c.x + 50, y: fix.c.y + 30 }));

    const created = useArchitect
      .getState()
      .data!.edges.find((item) => item.from === fix.a.id && item.to === fix.c.id);
    expect(created).toBeTruthy();
    expect(created!.from_side).toBe('se'); // złapany port zostaje przy starcie
    expect(created!.to_side).toBe('auto'); // meta wybrała trasę sama
  });

  it('AC-6: udany rekoniekt kasuje waypointy, a cofnięcie przywraca poprzedni stan', () => {
    mounted();
    dragEnd(document.querySelector('[data-edge-end="to"]')!, [
      { x: fix.b.x, y: fix.b.y + fix.b.h / 2 },
      { x: fix.c.x + 60, y: fix.c.y + 30 },
    ]);

    const after = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(after.to).toBe(fix.c.id);
    expect(after.waypoints).toEqual([]);

    useArchitect.getState().undo();
    const back = edgeOf(useArchitect.getState().data!, fix.edgeId);
    expect(back.to).toBe(fix.b.id);
    expect(back.to_side).toBe('auto');
    expect(back.waypoints).toEqual([{ x: 200, y: 10 }]);
  });
});
