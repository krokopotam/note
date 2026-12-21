/**
 * Widok = funkcja modelu. Ten moduł odpowiada na pytanie „co widać na tym
 * diagramu", biorąc JEDEN model architektury i jeden opis widoku (fokus,
 * poziom, przypięte/ukryte, układ) i wyciągając z niego elementy + relacje.
 *
 * Reguły wywodu (serce koncepcji IcePanel — jeden model, wiele widoków):
 *
 * - krajobraz (fokus = null): wszystkie systemy i ludzie najwyższego poziomu
 *   plus ich sąsiedzi z niższych lub równorzędnych poziomów,
 * - widok z fokusem: fokus (jako granica, jeśli poziom pokazuje wnętrze) i
 *   WSZYSTKIE jego bezpośrednie dzieci — hierarchia dozwala zagnieżdżać typy
 *   grupujące (kontener w kontenerze, węzeł w kontenerze), więc widok nie może
 *   ich chować; węzły wdrożenia wprost na systemie zostają widokowi wdrożenia.
 *   Dodatkowo elementy zewnętrzne powiązane relacjami z fokusem lub jego
 *   dziećmi — ale tylko z poziomów „zewnętrznych" (aktorzy i systemy w C2,
 *   … kontenery w C3), żeby C2 nie brodziło w cudzych komponentach,
 * - przypięte elementy dołączają się do widoku, ukryte z niego wypadają,
 * - relacja widać tylko wtedy, gdy OBIE jej końce są w widoku — dlatego te
 *   same relacje modelowe pojawiają się na właściwych poziomach automatycznie.
 *
 * Pozycje biorą z układu widoku; elementów bez pozycji pilotuje
 * `autoLayout` (deterministyczny, używany też przez przycisk „Rozmieść").
 */
import type { IcePanelElement, IcePanelModel, IcePanelRelation, IcePanelView, IcePanelViewData } from '../../api/types';
import { ancestorsOf, childrenOf, tierOf } from './model';

/** Wymiary rysowanego elementu (px) — person ma figurę, więc jest węższy/wyższy. */
export const NODE_SIZES: Partial<Record<IcePanelElement['kind'], { w: number; h: number }>> = {
  person: { w: 150, h: 120 },
  deployment_node: { w: 250, h: 130 },
};
export const DEFAULT_NODE_SIZE = { w: 220, h: 100 };

export function nodeSize(element: IcePanelElement): { w: number; h: number } {
  return NODE_SIZES[element.kind] ?? DEFAULT_NODE_SIZE;
}

export interface DerivedNode {
  element: IcePanelElement;
  x: number;
  y: number;
  /** Fokus widoku — rysowany jako granica (dashed), jeśli poziom pokazuje wnętrze. */
  isFocus: boolean;
  isBoundary: boolean;
}

export interface DerivedEdge {
  relation: IcePanelRelation;
  from: IcePanelElement;
  to: IcePanelElement;
}

export interface DerivedView {
  focus: IcePanelElement | null;
  nodes: DerivedNode[];
  edges: DerivedEdge[];
  /** True, gdy fokus wskazuje na element, którego już nie ma w modelu. */
  focusMissing: boolean;
}

/** Poziomy, na których fokus rysujemy jako granicę (show internals). */
const BOUNDARY_LEVELS = new Set(['c2', 'c3', 'c4', 'deployment', 'dynamic']);

/** Sufit poziomu dla elementów zewnętrznych danego poziomu widoku. */
function externalTierCap(level: string, focusTier: number): number {
  switch (level) {
    case 'c1':
      return 1;
    case 'c2':
      return 1;
    case 'c3':
      return 2;
    case 'c4':
      return 3;
    case 'deployment':
      return 1;
    case 'dynamic':
      return Math.max(0, (focusTier === 1 ? 2 : 3) - 1);
    default:
      return 1;
  }
}

/** Docelowy poziom dzieci fokusu dla danego poziomu widoku (null = brak dzieci). */
function childTierForLevel(level: string, focusTier: number): number | null {
  switch (level) {
    case 'c1':
      return null;
    case 'c2':
      return 2;
    case 'c3':
      return 3;
    case 'c4':
      return 4;
    case 'deployment':
      return 2;
    case 'dynamic':
      return focusTier === 1 ? 2 : 3;
    default:
      return null;
  }
}

/**
 * Wyprowadzenie widoku: elementy, relacje i ich pozycje. Czysta funkcja —
 * to samo (model, widok) zawsze daje ten sam obraz, więc testy mogą liczzić
 * pixele bez Reacta.
 */
export function deriveView(
  model: IcePanelModel,
  view: Pick<IcePanelView, 'focus_id' | 'level'>,
  data: IcePanelViewData,
): DerivedView {
  const byId = new Map(model.elements.map((element) => [element.id, element]));
  const hidden = new Set(data.hidden ?? []);
  const pinned = new Set(data.pinned ?? []);
  const visible = new Set<string>();

  let focus: IcePanelElement | null = null;
  let focusMissing = false;

  if (!view.focus_id) {
    // Krajobraz: systemy i ludzie najwyższego poziomu + ich sąsiedzi (poziom ≤ 1).
    for (const element of model.elements) {
      if (element.parent_id === null && tierOf(element) <= 1) visible.add(element.id);
    }
    for (const relation of model.relations) {
      for (const id of [relation.from, relation.to]) {
        const element = byId.get(id);
        if (element && tierOf(element) <= 1 && visible.has(relation.from === id ? relation.to : relation.from)) {
          visible.add(id);
        }
      }
    }
  } else {
    focus = byId.get(view.focus_id) ?? null;
    if (!focus) {
      focusMissing = true;
    } else {
      visible.add(focus.id);
      const focusTier = tierOf(focus);
      const childTier = childTierForLevel(view.level, focusTier);

      if (view.level === 'deployment') {
        // Deployment is scoped to the focus subtree. If the focus is hosted by
        // a deployment node, that node and its containers are in scope too;
        // other systems must never leak into this view.
        const focusAndHosts = new Set([focus.id]);
        for (const ancestor of ancestorsOf(model, focus.id)) {
          if (ancestor.kind === 'deployment_node') focusAndHosts.add(ancestor.id);
        }
        for (const element of model.elements) {
          const ancestors = ancestorsOf(model, element.id).map((ancestor) => ancestor.id);
          const inScope =
            element.id === focus.id ||
            ancestors.includes(focus.id) ||
            ancestors.some((id) => focusAndHosts.has(id)) ||
            focusAndHosts.has(element.id);
          if (inScope && (element.kind === 'deployment_node' || tierOf(element) === 2)) {
            visible.add(element.id);
          }
        }
      } else if (childTier !== null) {
        // Wnętrze fokusu to jego bezpośrednie dzieci — co w nich zagnieżdżysz,
        // to u rodzica widzisz, nawet gdy typ nie pasuje do poziomu widoku
        // (kontener w kontenerze, węzeł w kontenerze — hierarchia na to zezwala,
        // więc widok nie może ich chować). Wyjątek: węzły wdrożenia siedzące
        // bezpośrednio na systemie — te należą do widoku wdrożenia.
        for (const child of childrenOf(model, focus.id)) {
          if (child.kind === 'deployment_node' && focusTier <= 1) continue;
          visible.add(child.id);
        }
      }

      // Elementy zewnętrzne: poziomy „zewnętrzne" powiązane relacjami z fokusem lub dziećmi.
      const cap = externalTierCap(view.level, focusTier);
      const insideVisible = new Set(visible);
      for (const relation of model.relations) {
        for (const [endpoint, other] of [
          [relation.from, relation.to],
          [relation.to, relation.from],
        ] as const) {
          if (!insideVisible.has(endpoint)) continue;
          const candidate = byId.get(other);
          if (!candidate || visible.has(candidate.id)) continue;
          if (tierOf(candidate) > cap) continue;
          // Cudzej architektury podrzędnej nie wyciągamy: dziecko fokusa już jest w widoku,
          // a zagnieżdżone obiekty innych systemów zostawiamy ich własnym widokom.
          const ancestors = ancestorsOf(model, candidate.id).map((ancestor) => ancestor.id);
          if (ancestors.includes(focus.id)) continue;
          visible.add(candidate.id);
        }
      }
    }
  }

  // Przypięcia dołączają, ukryte wypuszczają — niezależnie od powyższych reguł.
  for (const id of pinned) {
    if (byId.has(id)) visible.add(id);
  }
  for (const id of hidden) {
    visible.delete(id);
  }

  const nodes: DerivedNode[] = [];
  for (const element of model.elements) {
    if (!visible.has(element.id)) continue;
    const isFocus = focus !== null && element.id === focus.id;
    nodes.push({
      element,
      x: 0,
      y: 0,
      isFocus,
      isBoundary: isFocus && BOUNDARY_LEVELS.has(view.level),
    });
  }

  const edges: DerivedEdge[] = [];
  for (const relation of model.relations) {
    if (!visible.has(relation.from) || !visible.has(relation.to)) continue;
    const from = byId.get(relation.from);
    const to = byId.get(relation.to);
    if (!from || !to) continue;
    edges.push({ relation, from, to });
  }

  // Pozycje: układ widoku wygrywa; resztę pilotuje deterministyczny autoLayout.
  const auto = autoLayout(nodes);
  for (const node of nodes) {
    const placed = data.layout?.[node.element.id];
    const spot = placed ?? auto.get(node.element.id) ?? { x: 0, y: 0 };
    node.x = spot.x;
    node.y = spot.y;
  }

  return { focus, nodes, edges, focusMissing };
}

/**
 * Deterministyczne rozmieszczenie: fokus jako granica w lewym-górnym rogu,
 * dzieci w siatce w środku, elementy zewnętrzne w kolumnach po bokach; krajobraz
 * bez fokusu rozkłada siatką. Używane i przy pierwszym rysowaniu, co przy
 * przycisku „Rozmieść automatycznie".
 */
export function autoLayout(nodes: DerivedNode[]): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return result;

  const focusNode = nodes.find((node) => node.isFocus) ?? null;
  const others = nodes.filter((node) => node !== focusNode);

  if (!focusNode) {
    // Krajobraz: siatka 3 kolumny.
    others.forEach((node, index) => {
      result.set(node.element.id, { x: 60 + (index % 3) * 320, y: 60 + Math.floor(index / 3) * 180 });
    });
    return result;
  }

  const focusSize = { w: 460, h: 300 };
  result.set(focusNode.element.id, { x: 520, y: 60 });

  // Dzieci fokusu — siatce w środku granicy.
  const focusChildren = others.filter((node) => node.element.parent_id === focusNode!.element.id);
  const outside = others.filter((node) => node.element.parent_id !== focusNode!.element.id);

  const columns = Math.max(1, Math.ceil(Math.sqrt(focusChildren.length)));
  focusChildren.forEach((node, index) => {
    const size = nodeSize(node.element);
    result.set(node.element.id, {
      x: 520 + 40 + (index % columns) * (size.w + 40),
      y: 60 + 90 + Math.floor(index / columns) * (size.h + 36),
    });
  });

  // Zewnętrzne: kolumna po lewej i po prawej od granicy.
  const half = Math.ceil(outside.length / 2);
  outside.forEach((node, index) => {
    const size = nodeSize(node.element);
    const left = index < half;
    const row = left ? index : index - half;
    result.set(node.element.id, {
      x: left ? 80 : 520 + focusSize.w + 120,
      y: 80 + row * (size.h + 40),
    });
  });

  return result;
}

/**
 * Obwód granicy fokusu: zawartość dzieci + zapas na tytuł i oddechy.
 * Pusty fokus ma rozmiar domyślny — pusty diagram to poprawny stan.
 */
export function boundaryBounds(nodes: DerivedNode[]): { x: number; y: number; w: number; h: number } | null {
  const focus = nodes.find((node) => node.isFocus);
  if (!focus) return null;
  const kids = nodes.filter((node) => node.element.parent_id === focus.element.id);
  if (kids.length === 0) {
    return { x: focus.x, y: focus.y, w: 460, h: 300 };
  }
  let minX = focus.x;
  let minY = focus.y;
  let maxX = focus.x + 460;
  let maxY = focus.y + 300;
  for (const kid of kids) {
    const size = nodeSize(kid.element);
    minX = Math.min(minX, kid.x);
    minY = Math.min(minY, kid.y);
    maxX = Math.max(maxX, kid.x + size.w);
    maxY = Math.max(maxY, kid.y + size.h);
  }
  return { x: minX - 36, y: minY - 64, w: maxX - minX + 72, h: maxY - minY + 100 };
}

/** Content bounds wszystkich węzłów — do minimapy i dopasowania widoku. */
export function contentBounds(nodes: DerivedNode[]): { x: number; y: number; w: number; h: number } | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const size = node.isBoundary ? { w: 460, h: 300 } : nodeSize(node.element);
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + size.w);
    maxY = Math.max(maxY, node.y + size.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
