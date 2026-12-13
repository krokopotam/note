/**
 * Model diagramu: wszystkie operacje edytora jako CZYSTE FUNKCJE.
 *
 * Funkcja dostaje dane i zwraca nową kopię (nie mutuje), więc historia Undo/Redo
 * to stos kopii, a testy nie potrzebują ani DOM-u, ani Reacta. To tutaj żyją
 * reguły, które decydują o zachowaniu edytora: kontener przenosi swoje dzieci,
 * usunięcie węzła zabiera jego konektory, grupowanie tworzy kontener dokładny
 * do zawartości.
 */
import type { ArchitectEdge, ArchitectLayer, ArchitectNode, ArchitectDiagramData } from '../../api/types';
import { centerOf, pointInNode, rectsOverlap } from './geometry';

/** Licznik + losowość: id węzła ma być unikalne w sesji, nie w kosmosie. */
let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}_${counter}_${Math.random().toString(36).slice(2, 8)}`;
}

export const DEFAULT_LAYER_ID = 'default';

/** Pusty diagram z jedną warstwą — tak zaczyna się każdy nowy diagram. */
export function emptyDiagram(): ArchitectDiagramData {
  return {
    format: 1,
    nodes: [],
    edges: [],
    layers: [{ id: DEFAULT_LAYER_ID, name: 'Domyślna', visible: true, locked: false }],
    view: { grid: true, snap: true, grid_size: 20 },
  };
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function nodeById(data: ArchitectDiagramData, id: string): ArchitectNode | undefined {
  return data.nodes.find((node) => node.id === id);
}

export function edgeById(data: ArchitectDiagramData, id: string): ArchitectEdge | undefined {
  return data.edges.find((edge) => edge.id === id);
}

/**
 * Naprawa/ podniesienie danych z pliku lub starszej wersji aplikacji.
 * Zwraca null, gdy kształtu nie da się odczytać (format z przyszłości).
 */
export function normalizeData(raw: unknown): ArchitectDiagramData | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const format = Number(source.format ?? 1);
  if (!Number.isInteger(format) || format < 1 || format > 1) return null;

  const base = emptyDiagram();
  const nodes = Array.isArray(source.nodes) ? source.nodes : [];
  const edges = Array.isArray(source.edges) ? source.edges : [];
  const layers = Array.isArray(source.layers) ? source.layers : [];

  return {
    format: 1,
    nodes: nodes
      .filter((node): node is Record<string, unknown> => Boolean(node) && typeof node === 'object')
      .map((node) => ({
        ...base.nodes[0],
        ...(node as object),
        id: String(node.id ?? newId('n')),
        x: Number(node.x ?? 0),
        y: Number(node.y ?? 0),
        w: Math.max(1, Number(node.w ?? 140)),
        h: Math.max(1, Number(node.h ?? 70)),
      })) as ArchitectNode[],
    edges: edges
      .filter((edge): edge is Record<string, unknown> => Boolean(edge) && typeof edge === 'object')
      .map((edge) => ({ ...edge, id: String(edge.id ?? newId('e')) })) as ArchitectEdge[],
    layers:
      layers.length > 0
        ? (layers as ArchitectLayer[])
        : base.layers,
    view: { ...base.view, ...(typeof source.view === 'object' && source.view ? source.view : {}) },
  };
}

// --- węzły -------------------------------------------------------------------------

export interface NodeTemplate {
  id: string;
  base: ArchitectNode['base'];
  category: string;
  w: number;
  h: number;
  fill: string;
  stroke?: string;
  icon?: string;
  text?: string;
  fields?: string;
}

/** Nowy węzeł z elementu biblioteki, ustawiony w punkcie (x,y = lewy-górny). */
export function addNode(
  data: ArchitectDiagramData,
  template: NodeTemplate,
  x: number,
  y: number,
  layerId: string = activeLayer(data),
): { data: ArchitectDiagramData; node: ArchitectNode } {
  const node: ArchitectNode = {
    id: newId('n'),
    shape: template.id,
    base: template.base,
    category: template.category,
    x: Math.round(x),
    y: Math.round(y),
    w: template.w,
    h: template.h,
    rotation: 0,
    text: template.text ?? template.id,
    fill: template.fill,
    stroke: template.stroke ?? '',
    stroke_width: 1.5,
    opacity: 1,
    font_size: 13,
    font_color: '',
    bold: false,
    italic: false,
    underline: false,
    align: 'center',
    icon: template.icon ?? '',
    container: template.base === 'container',
    auto_size: false,
    locked: false,
    hidden: false,
    layer_id: layerId,
    parent_id: null,
    z: data.nodes.length,
    props: {},
    custom_fields: [],
  };
  return { data: { ...data, nodes: [...data.nodes, node] }, node };
}

/**
 * Przesunięcie zaznaczonych węzłów. Dzieci kontenerów jadą razem z rodzicem —
 * bez tego przeciągnięcie domeny rozjeżdżałaby jej zawartość po całym diagramie.
 */
export function moveNodes(data: ArchitectDiagramData, ids: string[], dx: number, dy: number): ArchitectDiagramData {
  const moving = new Set(ids);
  // Dzieci każdego ruszanego kontenera też jadą, nawet jeśli nie były zaznaczone.
  const withChildren = expandWithChildren(data, moving);
  return {
    ...data,
    nodes: data.nodes.map((node) =>
      withChildren.has(node.id) ? { ...node, x: node.x + dx, y: node.y + dy } : node,
    ),
  };
}

function expandWithChildren(data: ArchitectDiagramData, seeds: Set<string>): Set<string> {
  const result = new Set(seeds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of data.nodes) {
      if (node.parent_id && result.has(node.parent_id) && !result.has(node.id)) {
        result.add(node.id);
        grew = true;
      }
    }
  }
  return result;
}

/** Zmiana stylu/tekstu/właściwości jednego lub wielu węzłów. */
export function patchNodes(
  data: ArchitectDiagramData,
  ids: string[],
  patch: Partial<ArchitectNode>,
): ArchitectDiagramData {
  const targets = new Set(ids);
  return {
    ...data,
    nodes: data.nodes.map((node) => (targets.has(node.id) ? { ...node, ...patch, id: node.id } : node)),
  };
}

/**
 * Usunięcie węzłów: ich konektory znikają razem z nimi, a kontener zabiera
 * ze sobą zawartość (tak jak w Visio — puste „gniazdo" po domenie nic nie wnosi).
 */
export function deleteNodes(data: ArchitectDiagramData, ids: string[]): ArchitectDiagramData {
  const doomed = expandWithChildren(data, new Set(ids));
  return {
    ...data,
    nodes: data.nodes.filter((node) => !doomed.has(node.id)),
    edges: data.edges.filter((edge) => !doomed.has(edge.from) && !doomed.has(edge.to)),
  };
}

/** Duplikat zaznaczenia z przesunięciem; zwraca nowe id (do zaznaczenia kopii). */
export function duplicateNodes(
  data: ArchitectDiagramData,
  ids: string[],
  offsetX = 24,
  offsetY = 24,
): { data: ArchitectDiagramData; newIds: string[] } {
  const source = expandWithChildren(data, new Set(ids));
  const idMap = new Map<string, string>();
  const copies: ArchitectNode[] = [];
  for (const node of data.nodes) {
    if (!source.has(node.id)) continue;
    const newIdValue = newId('n');
    idMap.set(node.id, newIdValue);
    copies.push({
      ...clone(node),
      id: newIdValue,
      x: node.x + offsetX,
      y: node.y + offsetY,
      parent_id: node.parent_id && idMap.has(node.parent_id) ? idMap.get(node.parent_id) ?? null : node.parent_id && source.has(node.parent_id) ? node.parent_id : null,
      z: data.nodes.length + copies.length,
    });
  }
  const edgeCopies: ArchitectEdge[] = [];
  for (const edge of data.edges) {
    if (!source.has(edge.from) || !source.has(edge.to)) continue;
    edgeCopies.push({
      ...clone(edge),
      id: newId('e'),
      from: idMap.get(edge.from) ?? edge.from,
      to: idMap.get(edge.to) ?? edge.to,
    });
  }
  return {
    data: { ...data, nodes: [...data.nodes, ...copies], edges: [...data.edges, ...edgeCopies] },
    newIds: [...idMap.values()],
  };
}

/**
 * Grupowanie: kontener dokładny do obwodu zawartości, dzieci z `parent_id`.
 * Zwraca id kontenera (żeby okno mogło je zaznaczyć).
 */
export function groupNodes(data: ArchitectDiagramData, ids: string[]): { data: ArchitectDiagramData; containerId: string } {
  const members = data.nodes.filter((node) => ids.includes(node.id) && !node.container);
  if (members.length < 2) return { data, containerId: '' };

  const minX = Math.min(...members.map((node) => node.x));
  const minY = Math.min(...members.map((node) => node.y));
  const maxX = Math.max(...members.map((node) => node.x + node.w));
  const maxY = Math.max(...members.map((node) => node.y + node.h));

  const container: ArchitectNode = {
    id: newId('n'),
    shape: 'container',
    base: 'container',
    category: 'basic',
    x: minX - 20,
    y: minY - 44,
    w: maxX - minX + 40,
    h: maxY - minY + 64,
    rotation: 0,
    text: 'Grupa',
    fill: '#eef2f9',
    stroke: '#5b6b85',
    stroke_width: 1.5,
    opacity: 1,
    font_size: 13,
    font_color: '',
    bold: false,
    italic: false,
    underline: false,
    align: 'left',
    icon: '',
    container: true,
    auto_size: true,
    locked: false,
    hidden: false,
    layer_id: members[0]?.layer_id ?? DEFAULT_LAYER_ID,
    parent_id: null,
    z: Math.max(...data.nodes.map((node) => node.z)) + 1,
    props: {},
    custom_fields: [],
  };

  const memberIds = new Set(members.map((node) => node.id));
  return {
    data: {
      ...data,
      nodes: [
        ...data.nodes.map((node) => (memberIds.has(node.id) ? { ...node, parent_id: container.id } : node)),
        container,
      ],
    },
    containerId: container.id,
  };
}

/** Rozgrupowanie: dzieci wychodzą na wierzch, kontener znika. */
export function ungroupNodes(data: ArchitectDiagramData, containerId: string): ArchitectDiagramData {
  return {
    ...data,
    nodes: data.nodes
      .filter((node) => node.id !== containerId)
      .map((node) => (node.parent_id === containerId ? { ...node, parent_id: null } : node)),
  };
}

/** Najgłębszy kontener, w którego środek węzła wpada (albo null). */
export function dropTarget(data: ArchitectDiagramData, node: ArchitectNode): string | null {
  const center = centerOf(node);
  let best: ArchitectNode | null = null;
  for (const candidate of data.nodes) {
    if (!candidate.container || candidate.id === node.id) continue;
    if (candidate.layer_id !== node.layer_id) continue;
    if (pointInNode(candidate, center)) {
      if (!best || candidate.w * candidate.h < best.w * best.h) best = candidate;
    }
  }
  return best?.id ?? null;
}

export function setParent(data: ArchitectDiagramData, nodeId: string, parentId: string | null): ArchitectDiagramData {
  return patchNodes(data, [nodeId], { parent_id: parentId });
}

/** Dzieci kontenera (bez zagnieżdżonych wnuków — one jadą razem z rodzicem). */
export function childNodes(data: ArchitectDiagramData, containerId: string): ArchitectNode[] {
  return data.nodes.filter((node) => node.parent_id === containerId);
}

/** Obwód zawartości kontenera — do `auto_size`. */
export function contentBounds(data: ArchitectDiagramData, containerId: string): { x: number; y: number; w: number; h: number } | null {
  const kids = childNodes(data, containerId);
  if (kids.length === 0) return null;
  const minX = Math.min(...kids.map((node) => node.x));
  const minY = Math.min(...kids.map((node) => node.y));
  const maxX = Math.max(...kids.map((node) => node.x + node.w));
  const maxY = Math.max(...kids.map((node) => node.y + node.h));
  return { x: minX - 20, y: minY - 44, w: maxX - minX + 40, h: maxY - minY + 64 };
}

/** Dopasowanie rozmiaru kontenera do zawartości (opcja `auto_size`). */
export function autoSizeContainer(data: ArchitectDiagramData, containerId: string): ArchitectDiagramData {
  const bounds = contentBounds(data, containerId);
  if (!bounds) return data;
  return patchNodes(data, [containerId], bounds);
}

// --- konektory --------------------------------------------------------------------------

export function addEdge(
  data: ArchitectDiagramData,
  from: string,
  to: string,
  patch: Partial<ArchitectEdge> = {},
  layerId: string = activeLayer(data),
): { data: ArchitectDiagramData; edge: ArchitectEdge } {
  const edge: ArchitectEdge = {
    id: newId('e'),
    from,
    to,
    from_side: 'auto',
    to_side: 'auto',
    style: 'orthogonal',
    start_head: 'none',
    end_head: 'arrow',
    dashed: false,
    color: '',
    width: 1.5,
    label: '',
    label_t: 0.5,
    layer_id: layerId,
    waypoints: [],
    props: {},
    custom_fields: [],
    ...patch,
  };
  return { data: { ...data, edges: [...data.edges, edge] }, edge };
}

export function patchEdges(data: ArchitectDiagramData, ids: string[], patch: Partial<ArchitectEdge>): ArchitectDiagramData {
  const targets = new Set(ids);
  return {
    ...data,
    edges: data.edges.map((edge) => (targets.has(edge.id) ? { ...edge, ...patch, id: edge.id } : edge)),
  };
}

export function deleteEdges(data: ArchitectDiagramData, ids: string[]): ArchitectDiagramData {
  const targets = new Set(ids);
  return { ...data, edges: data.edges.filter((edge) => !targets.has(edge.id)) };
}

/**
 * Przeklejenie końca konektora na inny punkt styku — inny element albo inny
 * bok tego samego. `end` mówi, który koniec jedzie: `'from'` (ogon) czy
 * `'to'` (grot); kierunek strzałki zostaje. Warunki brzegowe rozstrzygane po
 * cichu, tak jak przy tworzeniu połączenia: niebyłe id i pętla na siebie
 * (koniec wskazujący element drugiego końca) zwracają dane bez zmian.
 * Ręczne `waypoints` wylatują — trasa liczy się od nowa od nowej kotwicy.
 */
export function reconnectEdge(
  data: ArchitectDiagramData,
  edgeId: string,
  end: 'from' | 'to',
  nodeId: string,
  side: ArchitectEdge['from_side'],
): ArchitectDiagramData {
  const edge = edgeById(data, edgeId);
  if (!edge) return data;
  if (!nodeById(data, nodeId)) return data;
  if (end === 'to' ? nodeId === edge.from : nodeId === edge.to) return data;
  const patch: Partial<ArchitectEdge> =
    end === 'to'
      ? { to: nodeId, to_side: side, waypoints: [] }
      : { from: nodeId, from_side: side, waypoints: [] };
  return patchEdges(data, [edgeId], patch);
}

/** Id węzłów połączonych z wybranym (zaznaczanie „sąsiedztwa"). */
export function connectedTo(data: ArchitectDiagramData, nodeId: string): string[] {
  const result = new Set<string>();
  for (const edge of data.edges) {
    if (edge.from === nodeId) result.add(edge.to);
    if (edge.to === nodeId) result.add(edge.from);
  }
  return [...result];
}

// --- warstwy ------------------------------------------------------------------------------

export function activeLayer(data: ArchitectDiagramData): string {
  return data.layers[0]?.id ?? DEFAULT_LAYER_ID;
}

export function addLayer(data: ArchitectDiagramData, name: string): { data: ArchitectDiagramData; layer: ArchitectLayer } {
  const layer: ArchitectLayer = { id: newId('l'), name, visible: true, locked: false };
  return { data: { ...data, layers: [...data.layers, layer] }, layer };
}

export function patchLayer(data: ArchitectDiagramData, id: string, patch: Partial<ArchitectLayer>): ArchitectDiagramData {
  return {
    ...data,
    layers: data.layers.map((layer) => (layer.id === id ? { ...layer, ...patch, id: layer.id } : layer)),
  };
}

export function moveLayer(data: ArchitectDiagramData, id: string, direction: -1 | 1): ArchitectDiagramData {
  const index = data.layers.findIndex((layer) => layer.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= data.layers.length) return data;
  const layers = [...data.layers];
  [layers[index], layers[target]] = [layers[target], layers[index]];
  return { ...data, layers };
}

/** Usunięcie warstwy przenosi jej elementy na warstwę domyślną. */
export function deleteLayer(data: ArchitectDiagramData, id: string): ArchitectDiagramData {
  if (id === DEFAULT_LAYER_ID || data.layers.length <= 1) return data;
  return {
    ...data,
    layers: data.layers.filter((layer) => layer.id !== id),
    nodes: data.nodes.map((node) => (node.layer_id === id ? { ...node, layer_id: DEFAULT_LAYER_ID } : node)),
    edges: data.edges.map((edge) => (edge.layer_id === id ? { ...edge, layer_id: DEFAULT_LAYER_ID } : edge)),
  };
}

// --- kolejność i wyrównanie -------------------------------------------------------------------

export type ZOrder = 'front' | 'back' | 'forward' | 'backward';

export function reorderNodes(data: ArchitectDiagramData, ids: string[], action: ZOrder): ArchitectDiagramData {
  const targets = new Set(ids);
  const sorted = [...data.nodes].sort((a, b) => a.z - b.z);
  const picked = sorted.filter((node) => targets.has(node.id));
  const rest = sorted.filter((node) => !targets.has(node.id));

  let order: ArchitectNode[];
  if (action === 'front') order = [...rest, ...picked];
  else if (action === 'back') order = [...picked, ...rest];
  else if (action === 'forward') order = interleave(sorted, targets, 1);
  else order = interleave(sorted, targets, -1);

  const zOf = new Map(order.map((node, index) => [node.id, index]));
  return { ...data, nodes: data.nodes.map((node) => ({ ...node, z: zOf.get(node.id) ?? node.z })) };
}

function interleave(sorted: ArchitectNode[], targets: Set<string>, step: number): ArchitectNode[] {
  const order = [...sorted];
  const indices = order
    .map((node, index) => (targets.has(node.id) ? index : -1))
    .filter((index) => index >= 0);
  if (step > 0) indices.reverse();
  for (const index of indices) {
    const target = index + step;
    if (target < 0 || target >= order.length) continue;
    if (targets.has(order[target].id)) continue;
    [order[index], order[target]] = [order[target], order[index]];
  }
  return order;
}

export type AlignMode = 'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom';

export function alignNodes(data: ArchitectDiagramData, ids: string[], mode: AlignMode): ArchitectDiagramData {
  const members = data.nodes.filter((node) => ids.includes(node.id) && !node.container);
  if (members.length < 2) return data;
  const minX = Math.min(...members.map((node) => node.x));
  const maxX = Math.max(...members.map((node) => node.x + node.w));
  const minY = Math.min(...members.map((node) => node.y));
  const maxY = Math.max(...members.map((node) => node.y + node.h));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const patch = new Map<string, Partial<ArchitectNode>>();
  for (const node of members) {
    const next: Partial<ArchitectNode> = {};
    if (mode === 'left') next.x = minX;
    if (mode === 'right') next.x = maxX - node.w;
    if (mode === 'centerH') next.x = centerX - node.w / 2;
    if (mode === 'top') next.y = minY;
    if (mode === 'bottom') next.y = maxY - node.h;
    if (mode === 'centerV') next.y = centerY - node.h / 2;
    patch.set(node.id, next);
  }
  return {
    ...data,
    nodes: data.nodes.map((node) => (patch.has(node.id) ? { ...node, ...patch.get(node.id) } : node)),
  };
}

export function distributeNodes(data: ArchitectDiagramData, ids: string[], axis: 'h' | 'v'): ArchitectDiagramData {
  const members = data.nodes
    .filter((node) => ids.includes(node.id) && !node.container)
    .sort((a, b) => (axis === 'h' ? a.x - b.x : a.y - b.y));
  if (members.length < 3) return data;

  const first = members[0];
  const last = members[members.length - 1];
  const span =
    axis === 'h'
      ? last.x + last.w - first.x
      : last.y + last.h - first.y;
  const totalSize = members.reduce((sum, node) => sum + (axis === 'h' ? node.w : node.h), 0);
  const gap = (span - totalSize) / (members.length - 1);

  let cursor = axis === 'h' ? first.x : first.y;
  const patch = new Map<string, Partial<ArchitectNode>>();
  for (const node of members) {
    if (axis === 'h') {
      patch.set(node.id, { x: cursor });
      cursor += node.w + gap;
    } else {
      patch.set(node.id, { y: cursor });
      cursor += node.h + gap;
    }
  }
  return {
    ...data,
    nodes: data.nodes.map((node) => (patch.has(node.id) ? { ...node, ...patch.get(node.id) } : node)),
  };
}

// --- pomocnicze -------------------------------------------------------------------------------

export function snapValue(value: number, size: number, enabled: boolean): number {
  return enabled ? Math.round(value / size) * size : value;
}

/** Widoczne węzły: warstwa widoczna i element nieukryty. */
export function visibleNodes(data: ArchitectDiagramData): ArchitectNode[] {
  const visibleLayers = new Set(data.layers.filter((layer) => layer.visible).map((layer) => layer.id));
  return data.nodes.filter((node) => !node.hidden && visibleLayers.has(node.layer_id));
}

export function searchNodes(data: ArchitectDiagramData, query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  return data.nodes
    .filter(
      (node) =>
        node.text.toLowerCase().includes(needle) ||
        node.shape.toLowerCase().includes(needle) ||
        Object.values(node.props).some((value) => String(value).toLowerCase().includes(needle)),
    )
    .map((node) => node.id);
}

export interface Issue {
  kind: 'orphan' | 'missing_target' | 'hidden' | 'empty_text';
  nodeId?: string;
  edgeId?: string;
  message: string;
}

/** Walidacja architektury: osierocone komponenty, puste cele, nieczytelne etykiety. */
export function validateDiagram(data: ArchitectDiagramData): Issue[] {
  const issues: Issue[] = [];
  const ids = new Set(data.nodes.map((node) => node.id));

  for (const node of data.nodes) {
    if (node.container) continue;
    const hasEdge = data.edges.some((edge) => edge.from === node.id || edge.to === node.id);
    if (!hasEdge) {
      issues.push({
        kind: 'orphan',
        nodeId: node.id,
        message: `„${node.text || node.shape}” nie ma żadnego połączenia`,
      });
    }
    if (node.text.trim() === '') {
      issues.push({ kind: 'empty_text', nodeId: node.id, message: 'element bez nazwy' });
    }
  }

  for (const edge of data.edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) {
      issues.push({ kind: 'missing_target', edgeId: edge.id, message: 'konektor wskazuje na nieistniejący element' });
    }
  }

  return issues;
}

/** Obwód zaznaczenia (do minimapy i dopasowania widoku). */
export function selectionBounds(data: ArchitectDiagramData, ids: string[]) {
  const members = data.nodes.filter((node) => ids.includes(node.id));
  if (members.length === 0) return null;
  const minX = Math.min(...members.map((node) => node.x));
  const minY = Math.min(...members.map((node) => node.y));
  const maxX = Math.max(...members.map((node) => node.x + node.w));
  const maxY = Math.max(...members.map((node) => node.y + node.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Czy dwa węzły na siebie wchodzą (podpowiedź porządkowania, nie blokada). */
export function overlapping(data: ArchitectDiagramData): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  const nodes = data.nodes.filter((node) => !node.container);
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      if (rectsOverlap(nodes[i], nodes[j], -2)) pairs.push([nodes[i].id, nodes[j].id]);
    }
  }
  return pairs;
}