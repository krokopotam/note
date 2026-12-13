import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArchitectEdge, ArchitectNode } from '../../api/types';
import { useAuth } from '../../shell/authStore';
import { useContextMenu } from '../../shell/contextMenuStore';
import { findItem } from './library';
import {
  addEdge,
  addNode,
  autoSizeContainer,
  connectedTo,
  deleteEdges,
  deleteNodes,
  dropTarget,
  duplicateNodes,
  groupNodes,
  moveNodes,
  patchEdges,
  patchNodes,
  reconnectEdge,
  reorderNodes,
  setParent,
  snapValue,
  ungroupNodes,
  type ZOrder,
} from './model';
import { ANCHOR_SIDES, anchorPoint, pointInNode, routeEdge, type Side } from './geometry';
import { Minimap } from './Minimap';
import { NodeView } from './NodeView';
import { EdgeView } from './EdgeView';
import { copySelection, hasClipboard, pasteClipboard } from './clipboard';
import { useArchitect } from './architectStore';
import styles from './Canvas.module.css';

type DragState =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; originX: number; originY: number }
  | { kind: 'move'; startX: number; startY: number; ids: string[] }
  | { kind: 'resize'; handle: string; startX: number; startY: number; node: ArchitectNode }
  | { kind: 'rotate'; node: ArchitectNode; centerX: number; centerY: number }
  | { kind: 'marquee'; startX: number; startY: number; currentX: number; currentY: number; additive: boolean }
  | { kind: 'connect'; fromId: string; fromSide: Side; currentX: number; currentY: number; targetId: string | null }
  | {
      kind: 'reconnect';
      edgeId: string;
      end: 'from' | 'to';
      currentX: number;
      currentY: number;
      targetId: string | null;
      targetSide: Side | 'auto' | null;
    };

interface Guide {
  axis: 'x' | 'y';
  position: number;
}

const MIN_SIZE = 24;
const SNAP_PX = 6;

/**
 * Obszar roboczy: SVG z panem, zoomem, zaznaczaniem, przeciąganiem, konektorami
 * i prowadnicami. Model trzyma store, ten komponent tylko tłumaczy gesty na
 * operacje z `model.ts`.
 *
 * Podgląd przeciągania NIE dotyka store: węzły w ruchu jadą opacitycznie przez
 * `movePreview` (przesunięcie renderowanych kopii), a store dostaje jedną
 * finalną operację przy puszczeniu przycisku — jedno wejście do historii na
 * gest, nie setki na each piksel ruchu.
 */
export function Canvas({ readOnly }: { readOnly: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState>({ kind: 'none' });
  const previewRef = useRef<{ dx: number; dy: number } | null>(null);
  const spaceRef = useRef(false);

  const [drag, setDrag] = useState<DragState>({ kind: 'none' });
  const [movePreview, setMovePreview] = useState<{ dx: number; dy: number } | null>(null);
  const [override, setOverride] = useState<{ id: string; patch: Partial<ArchitectNode> } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  /**
   * Którego węzła port trzyma kursor. Port żyje POZA `<g>` węzła, więc przejście
   * z węzła na port wypala `pointerleave` węzła — bez tego stanu port zniknąłby
   * dokładnie w momencie, gdy człowiek chce go złapać.
   */
  const [portHover, setPortHover] = useState<string | null>(null);
  const [editing, setEditing] = useState<
    { kind: 'node'; id: string; value: string } | { kind: 'edge'; id: string; value: string } | null
  >(null);
  const [minimapOpen, setMinimapOpen] = useState(true);

  const data = useArchitect((state) => state.data);
  const selection = useArchitect((state) => state.selection);
  const edgeSelection = useArchitect((state) => state.edgeSelection);
  const tool = useArchitect((state) => state.tool);
  const viewport = useArchitect((state) => state.viewport);
  const setViewport = useArchitect((state) => state.setViewport);
  const presence = useArchitect((state) => state.presence);
  const diagramId = useArchitect((state) => state.diagramId);
  const setCursor = useArchitect((state) => state.setCursor);
  const theme = useArchitect((state) => state.theme);
  const me = useAuth((state) => state.user?.id ?? null);

  const nodes = data?.nodes ?? [];
  const edges = data?.edges ?? [];
  const visibleLayerIds = new Set(
    (data?.layers ?? []).filter((layer) => layer.visible).map((layer) => layer.id),
  );

  // --- geometria ekranu ---------------------------------------------------------

  const toDiagram = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport],
  );

  const containerSize = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    return { width: rect?.width ?? 800, height: rect?.height ?? 600 };
  }, []);

  // Rozmiar płótna do store: biblioteka kładzie nowe elementy na jego środku.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const report = () => {
      const rect = element.getBoundingClientRect();
      useArchitect.getState().setCanvasSize({ width: rect.width, height: rect.height });
    };
    report();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  /** Dopasowanie widoku do całej zawartości (klawisz 0 / przycisk „dopasuj"). */
  const fitView = useCallback(() => {
    const visible = nodes.filter((node) => !node.hidden && visibleLayerIds.has(node.layer_id));
    if (visible.length === 0) {
      setViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const minX = Math.min(...visible.map((node) => node.x));
    const minY = Math.min(...visible.map((node) => node.y));
    const maxX = Math.max(...visible.map((node) => node.x + node.w));
    const maxY = Math.max(...visible.map((node) => node.y + node.h));
    const { width, height } = containerSize();
    const padding = 60;
    const zoom = Math.min(
      2,
      Math.max(
        0.1,
        Math.min((width - padding * 2) / (maxX - minX || 1), (height - padding * 2) / (maxY - minY || 1)),
      ),
    );
    setViewport({
      x: width / 2 - ((minX + maxX) / 2) * zoom,
      y: height / 2 - ((minY + maxY) / 2) * zoom,
      zoom,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, setViewport]);

  // Dopasowanie przy otwarciu diagramu (raz na projekt+diagram) i na prośbę
  // z paska (klawisz 0 / „Dopasuj widok").
  const fittedRef = useRef('');
  useEffect(() => {
    const key = `${useArchitect.getState().projectId}:${diagramId}`;
    if (!data || key === fittedRef.current) return;
    fittedRef.current = key;
    fitView();
  }, [data, diagramId, fitView]);

  const fitViewToken = useArchitect((state) => state.fitViewToken);
  const fitRef = useRef(fitViewToken);
  useEffect(() => {
    if (fitViewToken === fitRef.current) return;
    fitRef.current = fitViewToken;
    fitView();
  }, [fitViewToken, fitView]);

  // Spacja = pan tymczasowo, niezależnie od narzędzia.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !isTypingTarget(event.target)) {
        spaceRef.current = true;
        event.preventDefault();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') spaceRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Kursor do pulsu obecności — tylko gdy coś się really rusza.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const onPointerMove = (event: PointerEvent) => {
      setCursor(toDiagram(event.clientX, event.clientY));
    };
    element.addEventListener('pointermove', onPointerMove);
    return () => element.removeEventListener('pointermove', onPointerMove);
  }, [toDiagram, setCursor]);

  // ---gesty -------------------------------------------------------------------------

  const beginMove = (event: React.PointerEvent, node: ArchitectNode) => {
    if (readOnly || node.locked) return;
    event.stopPropagation();
    const point = toDiagram(event.clientX, event.clientY);
    let ids = selection;
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      ids = selection.includes(node.id) ? selection.filter((id) => id !== node.id) : [...selection, node.id];
      useArchitect.getState().setSelection(ids);
      if (!ids.includes(node.id)) return;
    } else if (!selection.includes(node.id)) {
      ids = [node.id];
      useArchitect.getState().setSelection(ids);
    }
    dragRef.current = { kind: 'move', startX: point.x, startY: point.y, ids };
    setDrag(dragRef.current);
  };

  const beginResize = (event: React.PointerEvent, node: ArchitectNode, handle: string) => {
    if (readOnly || node.locked) return;
    event.stopPropagation();
    const point = toDiagram(event.clientX, event.clientY);
    dragRef.current = { kind: 'resize', handle, startX: point.x, startY: point.y, node };
    setDrag(dragRef.current);
  };

  const beginRotate = (event: React.PointerEvent, node: ArchitectNode) => {
    if (readOnly || node.locked) return;
    event.stopPropagation();
    dragRef.current = { kind: 'rotate', node, centerX: node.x + node.w / 2, centerY: node.y + node.h / 2 };
    setDrag(dragRef.current);
  };

  const beginConnect = (event: React.PointerEvent, node: ArchitectNode, side: Side) => {
    if (readOnly) return;
    event.stopPropagation();
    const point = toDiagram(event.clientX, event.clientY);
    dragRef.current = {
      kind: 'connect',
      fromId: node.id,
      fromSide: side,
      currentX: point.x,
      currentY: point.y,
      targetId: null,
    };
    setDrag(dragRef.current);
  };

  /** Złapanie końca konektora: ogon (`from`) albo grot (`to`) jedzie na inny punkt styku. */
  const beginReconnect = (event: React.PointerEvent, edge: ArchitectEdge, end: 'from' | 'to') => {
    if (readOnly) return;
    event.stopPropagation();
    const point = toDiagram(event.clientX, event.clientY);
    dragRef.current = {
      kind: 'reconnect',
      edgeId: edge.id,
      end,
      currentX: point.x,
      currentY: point.y,
      targetId: null,
      targetSide: null,
    };
    setDrag(dragRef.current);
  };

  const onPointerDownBackground = (event: React.PointerEvent) => {
    if (event.button === 1 || tool === 'pan' || spaceRef.current) {
      event.preventDefault();
      dragRef.current = {
        kind: 'pan',
        startX: event.clientX,
        startY: event.clientY,
        originX: viewport.x,
        originY: viewport.y,
      };
      setDrag(dragRef.current);
      return;
    }
    if (event.button !== 0) return;
    const point = toDiagram(event.clientX, event.clientY);
    if (!event.shiftKey) useArchitect.getState().clearSelection();
    dragRef.current = {
      kind: 'marquee',
      startX: point.x,
      startY: point.y,
      currentX: point.x,
      currentY: point.y,
      additive: event.shiftKey,
    };
    setDrag(dragRef.current);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const state = dragRef.current;
    if (state.kind === 'none') return;

    if (state.kind === 'pan') {
      setViewport({
        ...viewport,
        x: state.originX + (event.clientX - state.startX),
        y: state.originY + (event.clientY - state.startY),
      });
      return;
    }

    const point = toDiagram(event.clientX, event.clientY);

    if (state.kind === 'move') {
      const dx = point.x - state.startX;
      const dy = point.y - state.startY;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;

      // Prowadnice: środki i krawędzie sąsiadów w promieniu SNAP_PX.
      const primary = nodes.find((node) => node.id === state.ids[0]);
      const nextGuides: Guide[] = [];
      let snapDx = dx;
      let snapDy = dy;
      if (primary) {
        const tolerance = SNAP_PX / viewport.zoom;
        for (const other of nodes) {
          if (state.ids.includes(other.id)) continue;
          for (const candidate of [other.x, other.x + other.w / 2, other.x + other.w]) {
            for (const edgeX of [primary.x + dx, primary.x + dx + primary.w / 2, primary.x + dx + primary.w]) {
              if (Math.abs(edgeX - candidate) < tolerance) {
                snapDx = dx + (candidate - edgeX);
                nextGuides.push({ axis: 'x', position: candidate });
              }
            }
          }
          for (const candidate of [other.y, other.y + other.h / 2, other.y + other.h]) {
            for (const edgeY of [primary.y + dy, primary.y + dy + primary.h / 2, primary.y + dy + primary.h]) {
              if (Math.abs(edgeY - candidate) < tolerance) {
                snapDy = dy + (candidate - edgeY);
                nextGuides.push({ axis: 'y', position: candidate });
              }
            }
          }
        }
      }
      setGuides(nextGuides);
      previewRef.current = { dx: snapDx, dy: snapDy };
      setMovePreview(previewRef.current);
      return;
    }

    if (state.kind === 'resize') {
      const dx = point.x - state.startX;
      const dy = point.y - state.startY;
      setOverride({ id: state.node.id, patch: resizePatch(state.node, state.handle, dx, dy) });
      return;
    }

    if (state.kind === 'rotate') {
      const angle = (Math.atan2(point.y - state.centerY, point.x - state.centerX) * 180) / Math.PI + 90;
      const snapped = event.altKey ? angle : Math.round(angle / 15) * 15;
      setOverride({
        id: state.node.id,
        patch: { rotation: Math.round(((snapped % 360) + 360) % 360) },
      });
      return;
    }

    if (state.kind === 'marquee') {
      const next = { ...state, currentX: point.x, currentY: point.y };
      dragRef.current = next;
      setDrag(next);
      return;
    }

    if (state.kind === 'connect') {
      const target = nodes.find(
        (node) =>
          node.id !== state.fromId &&
          !node.hidden &&
          point.x >= node.x &&
          point.x <= node.x + node.w &&
          point.y >= node.y &&
          point.y <= node.y + node.h,
      );
      const next = { ...state, currentX: point.x, currentY: point.y, targetId: target?.id ?? null };
      dragRef.current = next;
      setDrag(next);
    }

    if (state.kind === 'reconnect') {
      const edge = edges.find((item) => item.id === state.edgeId);
      if (!edge) return;
      // Kandydat: dowolny widoczny element poza tym, do którego trzyma drugi koniec
      // (to by była pętla self). Kółko portu pod kursorem wybiera bok, ciało — auto.
      const opposite = state.end === 'to' ? edge.from : edge.to;
      const target = nodes.find(
        (node) =>
          node.id !== opposite &&
          !node.hidden &&
          visibleLayerIds.has(node.layer_id) &&
          pointInNode(node, point),
      );
      let targetSide: Side | 'auto' | null = null;
      if (target) {
        // W zasięgu wygrywa najbliższa kotwica — bok kontra róg po prawdziwej
        // odległości, nie po kolejności wyliczenia.
        const tolerance = 11 / viewport.zoom;
        let best: { side: Side; distance: number } | null = null;
        for (const side of ANCHOR_SIDES) {
          const anchor = anchorPoint(target, side);
          const distance = Math.hypot(anchor.x - point.x, anchor.y - point.y);
          if (distance <= tolerance && (!best || distance < best.distance)) best = { side, distance };
        }
        targetSide = best?.side ?? 'auto';
      }
      const next = {
        ...state,
        currentX: point.x,
        currentY: point.y,
        targetId: target?.id ?? null,
        targetSide,
      };
      dragRef.current = next;
      setDrag(next);
    }
  };

  const onPointerUp = (event: React.PointerEvent) => {
    const state = dragRef.current;
    dragRef.current = { kind: 'none' };
    setDrag({ kind: 'none' });
    setGuides([]);

    if (state.kind === 'move') {
      const preview = previewRef.current;
      previewRef.current = null;
      setMovePreview(null);
      const current = useArchitect.getState().data;
      if (!current || !preview || state.ids.length === 0) return;
      if (Math.abs(preview.dx) < 1 && Math.abs(preview.dy) < 1) return;

      let next = moveNodes(current, state.ids, preview.dx, preview.dy);
      if (next.view.snap) {
        next = {
          ...next,
          nodes: next.nodes.map((node) =>
            childOfAny(state.ids, node)
              ? {
                  ...node,
                  x: snapValue(node.x, next.view.grid_size, true),
                  y: snapValue(node.y, next.view.grid_size, true),
                }
              : node,
          ),
        };
      }
      // Kontenery auto-size dociągają obwód po ruszeniu dzieci.
      for (const node of next.nodes) {
        if (node.container && node.auto_size && childOfAny(state.ids, node)) {
          next = autoSizeContainer(next, node.id);
        }
      }
      useArchitect.getState().commit(next);
      return;
    }

    if (state.kind === 'resize') {
      const point = toDiagram(event.clientX, event.clientY);
      const patch = resizePatch(state.node, state.handle, point.x - state.startX, point.y - state.startY);
      setOverride(null);
      const current = useArchitect.getState().data;
      if (current) useArchitect.getState().commit(patchNodes(current, [state.node.id], patch));
      return;
    }

    if (state.kind === 'rotate') {
      const point = toDiagram(event.clientX, event.clientY);
      const angle = (Math.atan2(point.y - state.centerY, point.x - state.centerX) * 180) / Math.PI + 90;
      const snapped = event.altKey ? angle : Math.round(angle / 15) * 15;
      setOverride(null);
      const current = useArchitect.getState().data;
      if (current) {
        useArchitect
          .getState()
          .commit(patchNodes(current, [state.node.id], { rotation: Math.round(((snapped % 360) + 360) % 360) }));
      }
      return;
    }

    if (state.kind === 'marquee') {
      const minX = Math.min(state.startX, state.currentX);
      const maxX = Math.max(state.startX, state.currentX);
      const minY = Math.min(state.startY, state.currentY);
      const maxY = Math.max(state.startY, state.currentY);
      if (Math.abs(maxX - minX) < 3 && Math.abs(maxY - minY) < 3) return;
      const inside = nodes
        .filter(
          (node) =>
            !node.hidden &&
            visibleLayerIds.has(node.layer_id) &&
            node.x < maxX &&
            node.x + node.w > minX &&
            node.y < maxY &&
            node.y + node.h > minY,
        )
        .map((node) => node.id);
      const store = useArchitect.getState();
      store.setSelection(state.additive ? [...new Set([...store.selection, ...inside])] : inside);
      return;
    }

    if (state.kind === 'connect') {
      if (state.targetId && !readOnly) {
        const current = useArchitect.getState().data;
        if (current) {
          const layer = current.layers[0]?.id ?? 'default';
          // Skoro człowiek złapał konkretny port, start zostaje przy nim
          // (bok albo róg); meta pozostaje przy automatycznym wyborze.
          const result = addEdge(current, state.fromId, state.targetId, { from_side: state.fromSide }, layer);
          useArchitect.getState().commit(result.data);
        }
      }
      return;
    }

    if (state.kind === 'reconnect') {
      // Anulowanie po cichu: tło, ukryty element, kandydat-nielegal (self-loop).
      if (!state.targetId || !state.targetSide || readOnly) return;
      const current = useArchitect.getState().data;
      if (!current) return;
      const edge = current.edges.find((item) => item.id === state.edgeId);
      if (!edge) return;
      const samePlace =
        (state.end === 'to' ? edge.to === state.targetId : edge.from === state.targetId) &&
        (state.end === 'to' ? edge.to_side : edge.from_side) === state.targetSide &&
        (edge.waypoints ?? []).length === 0;
      if (samePlace) return;
      const next = reconnectEdge(current, state.edgeId, state.end, state.targetId, state.targetSide);
      if (next === current) return;
      useArchitect.getState().commit(next);
    }
  };

  // --- zoom ----------------------------------------------------------------------------

  const onWheel = (event: React.WheelEvent) => {
    event.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = Math.exp(-event.deltaY * 0.0015);
    const zoom = Math.min(4, Math.max(0.1, viewport.zoom * factor));
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    setViewport({
      zoom,
      x: px - ((px - viewport.x) / viewport.zoom) * zoom,
      y: py - ((py - viewport.y) / viewport.zoom) * zoom,
    });
  };

  // --- edycja tekstu ---------------------------------------------------------------------

  const startTextEdit = (node: ArchitectNode) => {
    if (readOnly || node.locked) return;
    setEditing({ kind: 'node', id: node.id, value: node.text });
  };

  const startEdgeLabelEdit = (edge: ArchitectEdge) => {
    if (readOnly) return;
    setEditing({ kind: 'edge', id: edge.id, value: edge.label });
  };

  const commitTextEdit = () => {
    const editingState = editing;
    setEditing(null);
    if (!editingState) return;
    const current = useArchitect.getState().data;
    if (!current) return;
    if (editingState.kind === 'node') {
      const node = current.nodes.find((item) => item.id === editingState.id);
      if (node && node.text !== editingState.value) {
        useArchitect.getState().commit(patchNodes(current, [editingState.id], { text: editingState.value }));
      }
    } else {
      const edge = current.edges.find((item) => item.id === editingState.id);
      if (edge && edge.label !== editingState.value) {
        useArchitect.getState().commit(patchEdges(current, [editingState.id], { label: editingState.value }));
      }
    }
  };

  // --- menu kontekstowe --------------------------------------------------------------------

  const nodeMenu = (event: React.MouseEvent, node: ArchitectNode) => {
    event.preventDefault();
    event.stopPropagation();
    if (!selection.includes(node.id)) useArchitect.getState().setSelection([node.id]);
    if (readOnly) return;
    const actions = [
      { id: 'copy', label: 'Kopiuj', run: () => copySelection() },
      { id: 'duplicate', label: 'Duplikuj', run: () => duplicateSelection() },
      {
        id: 'connect',
        label: 'Zaznacz połączone',
        run: () =>
          useArchitect
            .getState()
            .setSelection([node.id, ...connectedTo(useArchitect.getState().data!, node.id)]),
      },
      {
        id: 'group',
        label: node.container ? 'Rozgrupuj' : 'Zgrupuj',
        run: () => {
          const state = useArchitect.getState();
          if (!state.data) return;
          if (node.container) {
            state.commit(ungroupNodes(state.data, node.id));
            state.setSelection([]);
            return;
          }
          if (state.selection.length < 2) return;
          const result = groupNodes(state.data, state.selection);
          if (result.containerId) {
            state.commit(result.data);
            state.setSelection([result.containerId]);
          }
        },
      },
      {
        id: 'lock',
        label: node.locked ? 'Odblokuj' : 'Zablokuj',
        run: () =>
          useArchitect
            .getState()
            .commit(patchNodes(useArchitect.getState().data!, [node.id], { locked: !node.locked })),
      },
      { id: 'front', label: 'Na wierzch', run: () => zOrder([node.id], 'front') },
      { id: 'back', label: 'Na spód', run: () => zOrder([node.id], 'back') },
      { id: 'delete', label: 'Usuń', run: () => deleteSelection(), danger: true },
    ];
    useContextMenu.getState().open(event.clientX, event.clientY, actions);
  };

  const edgeMenu = (event: React.MouseEvent, edge: ArchitectEdge) => {
    event.preventDefault();
    event.stopPropagation();
    useArchitect.getState().setEdgeSelection([edge.id]);
    if (readOnly) return;
    const actions = [
      { id: 'label', label: 'Edytuj etykietę', run: () => startEdgeLabelEdit(edge) },
      {
        id: 'reverse',
        label: 'Odwróć kierunek',
        run: () => {
          const current = useArchitect.getState().data!;
          useArchitect.getState().commit({
            ...current,
            edges: current.edges.map((item) =>
              item.id === edge.id ? { ...item, from: item.to, to: item.from } : item,
            ),
          });
        },
      },
      { id: 'delete', label: 'Usuń', run: () => deleteSelection(), danger: true },
    ];
    useContextMenu.getState().open(event.clientX, event.clientY, actions);
  };

  const backgroundMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    const actions = [
      ...(hasClipboard() && !readOnly ? [{ id: 'paste', label: 'Wklej', run: () => pasteClipboard() }] : []),
      { id: 'fit', label: 'Dopasuj widok', run: () => fitView() },
      ...(readOnly
        ? []
        : [
            {
              id: 'select-all',
              label: 'Zaznacz wszystko',
              run: () =>
                useArchitect
                  .getState()
                  .setSelection(nodes.filter((node) => !node.hidden).map((node) => node.id)),
            },
          ]),
    ];
    useContextMenu.getState().open(event.clientX, event.clientY, actions);
  };

  // --- grupowanie, kolejność -----------------------------------------------------------------

  const duplicateSelection = () => {
    const state = useArchitect.getState();
    if (!state.data || state.selection.length === 0 || readOnly) return;
    const result = duplicateNodes(state.data, state.selection);
    state.commit(result.data);
    state.setSelection(result.newIds);
  };

  const deleteSelection = () => {
    const state = useArchitect.getState();
    if (!state.data || readOnly) return;
    if (state.selection.length > 0) {
      state.commit(deleteNodes(state.data, state.selection));
      state.setSelection([]);
    } else if (state.edgeSelection.length > 0) {
      state.commit(deleteEdges(state.data, state.edgeSelection));
      state.setEdgeSelection([]);
    }
  };

  const zOrder = (ids: string[], action: ZOrder) => {
    const state = useArchitect.getState();
    if (!state.data || readOnly) return;
    state.commit(reorderNodes(state.data, ids, action));
  };

  // --- drag & drop z biblioteki ---------------------------------------------------------------

  const onDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    if (readOnly) return;
    const itemId = event.dataTransfer.getData('application/x-architect-item');
    if (!itemId) return;
    const item = findItem(itemId, useArchitect.getState().shapes);
    const current = useArchitect.getState().data;
    if (!item || !current) return;
    const point = toDiagram(event.clientX, event.clientY);
    const result = addNode(
      current,
      {
        id: item.id,
        base: item.base,
        category: item.category,
        w: item.w,
        h: item.h,
        fill: item.fill,
        stroke: item.stroke,
        icon: item.icon,
        text: item.label,
      },
      point.x - item.w / 2,
      point.y - item.h / 2,
    );
    // Upuszczenie w kontener: węzeł dostaje parent_id, kontener dociąga rozmiar.
    const target = dropTarget(result.data, result.node);
    let next = target ? setParent(result.data, result.node.id, target) : result.data;
    if (target) {
      const container = next.nodes.find((node) => node.id === target);
      if (container?.auto_size) next = autoSizeContainer(next, target);
    }
    useArchitect.getState().commit(next);
    useArchitect.getState().setSelection([result.node.id]);
  };

  // --- render ---------------------------------------------------------------------------------

  if (!data) {
    return (
      <div className={styles.empty} data-testid="canvas-empty">
        Brak diagramu.
      </div>
    );
  }

  // Kopia renderowana: podgląd ruchu i resize/rotate nałożone na prawdziwe węzły.
  const movingSet = new Set<string>();
  if (movePreview) {
    for (const node of nodes) {
      if (selection.includes(node.id) || (node.parent_id && selection.includes(node.parent_id))) {
        movingSet.add(node.id);
      }
    }
  }
  const renderNodes = nodes.map((node) => {
    let next = node;
    if (override && override.id === node.id) next = { ...next, ...override.patch };
    if (movePreview && movingSet.has(node.id)) {
      next = { ...next, x: next.x + movePreview.dx, y: next.y + movePreview.dy };
    }
    return next;
  });
  const renderById = new Map(renderNodes.map((node) => [node.id, node]));

  const marquee = drag.kind === 'marquee' ? drag : null;
  const connect = drag.kind === 'connect' ? drag : null;
  const reconnect = drag.kind === 'reconnect' ? drag : null;
  const selectedNode = selection.length === 1 ? renderById.get(selection[0]) : undefined;
  // Uchwyty końców tylko dla jednego zaznaczonego konektora (read-only nie łapie).
  const endEdge =
    !readOnly && edgeSelection.length === 1
      ? edges.find(
          (edge) =>
            edge.id === edgeSelection[0] &&
            visibleLayerIds.has(edge.layer_id) &&
            renderById.has(edge.from) &&
            renderById.has(edge.to),
        )
      : undefined;
  const gridSize = data.view.grid_size * viewport.zoom;

  const remoteCursors = presence.filter(
    (person): person is typeof person & { x: number; y: number } =>
      person.user_id !== me &&
      person.diagram_id === diagramId &&
      person.x !== null &&
      person.y !== null,
  );

  return (
    <div
      ref={containerRef}
      className={styles.canvas}
      data-theme={theme}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onWheel={onWheel}
      onContextMenu={backgroundMenu}
    >
      <svg
        ref={svgRef}
        className={styles.svg}
        onPointerDown={onPointerDownBackground}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
          {/* Konektory pod węzłami. */}
          {edges.map((edge) => {
            const from = renderById.get(edge.from);
            const to = renderById.get(edge.to);
            if (!from || !to) return null;
            if (!visibleLayerIds.has(edge.layer_id)) return null;
            return (
              <EdgeView
                key={edge.id}
                edge={edge}
                from={from}
                to={to}
                selected={edgeSelection.includes(edge.id)}
                dimmed={false}
                onPointerDown={(event, target) => {
                  event.stopPropagation();
                  if (event.shiftKey || event.ctrlKey || event.metaKey) {
                    useArchitect.getState().setEdgeSelection([...edgeSelection, target.id]);
                  } else {
                    useArchitect.getState().setEdgeSelection([target.id]);
                  }
                }}
                onDoubleClick={startEdgeLabelEdit}
                onContextMenu={edgeMenu}
              />
            );
          })}

          {/* Podgląd nowego konektora. */}
          {connect &&
            (() => {
              const node = renderById.get(connect.fromId);
              if (!node) return null;
              const anchor = anchorPoint(node, connect.fromSide);
              return (
                <line
                  x1={anchor.x}
                  y1={anchor.y}
                  x2={connect.currentX}
                  y2={connect.currentY}
                  stroke={connect.targetId ? '#1f7a33' : '#2f6fed'}
                  strokeWidth={1.5 / viewport.zoom}
                  strokeDasharray="6 4"
                  pointerEvents="none"
                />
              );
            })()}

          {/* Podgląd przeciąganego końca konektora: od drugiego końca do kursora. */}
          {reconnect &&
            (() => {
              const edge = edges.find((item) => item.id === reconnect.edgeId);
              const from = edge ? renderById.get(edge.from) : undefined;
              const to = edge ? renderById.get(edge.to) : undefined;
              if (!edge || !from || !to) return null;
              const route = routeEdge(edge, from, to);
              const anchor = reconnect.end === 'to' ? route.start : route.end;
              return (
                <line
                  x1={anchor.x}
                  y1={anchor.y}
                  x2={reconnect.currentX}
                  y2={reconnect.currentY}
                  stroke={reconnect.targetId ? '#1f7a33' : '#2f6fed'}
                  strokeWidth={1.5 / viewport.zoom}
                  strokeDasharray="6 4"
                  pointerEvents="none"
                />
              );
            })()}

          {/* Węzły w kolejności z. */}
          {[...renderNodes]
            .sort((a, b) => a.z - b.z)
            .map((node) => {
              if (node.hidden || !visibleLayerIds.has(node.layer_id)) return null;
              return (
                <NodeView
                  key={node.id}
                  node={node}
                  selected={selection.includes(node.id)}
                  dimmed={false}
                  onPointerDown={beginMove}
                  onDoubleClick={startTextEdit}
                  onContextMenu={nodeMenu}
                  onHover={(hovered) => setHoveredNode(hovered ? node.id : null)}
                />
              );
            })}

          {/* Porty przyłączenia: zaznaczone, najechane, trzymane kursorem i kandydat rekoniektu. */}
          {!readOnly &&
            renderNodes
              .filter(
                (node) =>
                  selection.includes(node.id) ||
                  hoveredNode === node.id ||
                  portHover === node.id ||
                  connect?.fromId === node.id ||
                  reconnect?.targetId === node.id,
              )
              .filter((node) => !node.hidden && visibleLayerIds.has(node.layer_id))
              .map((node) =>
                ANCHOR_SIDES.map((side) => {
                  const point = anchorPoint(node, side);
                  const active = connect?.fromId === node.id && connect.fromSide === side;
                  // Hierarchia chwytów: środek boku > ćwierć > róg — przy małych
                  // węzłach szesnaście kółek nie tłokuje się wzrokowo.
                  const radius = (side.length === 1 ? 5 : /\d/.test(side) ? 4 : 3.5) / viewport.zoom;
                  return (
                    <g key={`${node.id}-${side}`}>
                      {/* Powiększacz chwytu: niewidoczne koło wokół portu. */}
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={11 / viewport.zoom}
                        fill="transparent"
                        style={{ cursor: 'crosshair' }}
                        onPointerEnter={() => setPortHover(node.id)}
                        onPointerLeave={() => setPortHover((current) => (current === node.id ? null : current))}
                        onPointerDown={(event) => beginConnect(event, node, side)}
                      />
                      <circle
                        data-port-node={node.id}
                        data-port-side={side}
                        cx={point.x}
                        cy={point.y}
                        r={radius}
                        fill={active ? '#2f6fed' : '#ffffff'}
                        stroke="#2f6fed"
                        strokeWidth={1.5 / viewport.zoom}
                        style={{ cursor: 'crosshair' }}
                        pointerEvents="none"
                        onPointerDown={(event) => beginConnect(event, node, side)}
                      />
                    </g>
                  );
                }),
              )}

          {/* Uchwyty rozmiaru i obrotu pojedynczego zaznaczenia. */}
          {selectedNode && !selectedNode.locked && !readOnly && (
            <g>
              {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((handle) => {
                const point = handlePoint(selectedNode, handle);
                return (
                  <rect
                    key={handle}
                    x={point.x - 4 / viewport.zoom}
                    y={point.y - 4 / viewport.zoom}
                    width={8 / viewport.zoom}
                    height={8 / viewport.zoom}
                    fill="#ffffff"
                    stroke="#2f6fed"
                    strokeWidth={1.2 / viewport.zoom}
                    style={{ cursor: `${handle}-resize` }}
                    onPointerDown={(event) => beginResize(event, selectedNode, handle)}
                  />
                );
              })}
              <line
                x1={selectedNode.x + selectedNode.w / 2}
                y1={selectedNode.y}
                x2={selectedNode.x + selectedNode.w / 2}
                y2={selectedNode.y - 24 / viewport.zoom}
                stroke="#2f6fed"
                strokeWidth={1.2 / viewport.zoom}
              />
              <circle
                cx={selectedNode.x + selectedNode.w / 2}
                cy={selectedNode.y - 24 / viewport.zoom}
                r={5 / viewport.zoom}
                fill="#ffffff"
                stroke="#2f6fed"
                strokeWidth={1.2 / viewport.zoom}
                style={{ cursor: 'grab' }}
                onPointerDown={(event) => beginRotate(event, selectedNode)}
              />
            </g>
          )}

          {/* Uchwyty końców zaznaczonego konektora — złap i przenieś punkt styku. */}
          {endEdge && (
            <g>
              {(() => {
                const from = renderById.get(endEdge.from)!;
                const to = renderById.get(endEdge.to)!;
                const route = routeEdge(endEdge, from, to);
                return (
                  <>
                    {(
                      [
                        { end: 'from' as const, point: route.start },
                        { end: 'to' as const, point: route.end },
                      ]
                    ).map(({ end, point }) => (
                      <circle
                        key={end}
                        data-edge-end={end}
                        cx={point.x}
                        cy={point.y}
                        r={6 / viewport.zoom}
                        fill="#ffffff"
                        stroke="#2f6fed"
                        strokeWidth={1.5 / viewport.zoom}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={(event) => beginReconnect(event, endEdge, end)}
                      />
                    ))}
                  </>
                );
              })()}
            </g>
          )}

          {/* Prowadnice inteligentne. */}
          {guides.map((guide, index) =>
            guide.axis === 'x' ? (
              <line
                key={index}
                x1={guide.position}
                y1={-100000}
                x2={guide.position}
                y2={100000}
                stroke="#e05656"
                strokeWidth={1 / viewport.zoom}
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            ) : (
              <line
                key={index}
                x1={-100000}
                y1={guide.position}
                x2={100000}
                y2={guide.position}
                stroke="#e05656"
                strokeWidth={1 / viewport.zoom}
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            ),
          )}

          {/* Zaznaczanie obszarem. */}
          {marquee && (
            <rect
              x={Math.min(marquee.startX, marquee.currentX)}
              y={Math.min(marquee.startY, marquee.currentY)}
              width={Math.abs(marquee.currentX - marquee.startX)}
              height={Math.abs(marquee.currentY - marquee.startY)}
              fill="#2f6fed"
              fillOpacity="0.08"
              stroke="#2f6fed"
              strokeWidth={1 / viewport.zoom}
              pointerEvents="none"
            />
          )}

          {/* Kursorski obecności innych osób. */}
          {remoteCursors.map((person) => (
            <g key={person.user_id} pointerEvents="none">
              <path
                d={`M${person.x} ${person.y} l${10 / viewport.zoom} ${4 / viewport.zoom} l${-4 / viewport.zoom} ${1.6 / viewport.zoom} l${2.6 / viewport.zoom} ${4.6 / viewport.zoom} l${-2.4 / viewport.zoom} ${1.2 / viewport.zoom} l${-2.6 / viewport.zoom} ${-4.6 / viewport.zoom} l${-3.2 / viewport.zoom} ${2.8 / viewport.zoom} Z`}
                fill="#e05656"
                stroke="#ffffff"
                strokeWidth={0.8 / viewport.zoom}
              />
              <text x={person.x + 12 / viewport.zoom} y={person.y + 16 / viewport.zoom} fontSize={11 / viewport.zoom} fill="#e05656">
                {person.username}
              </text>
            </g>
          ))}
        </g>
      </svg>

      {/* Siatka: CSS zamiast tysięcy elementów SVG. */}
      {data.view.grid && (
        <div
          className={styles.grid}
          style={{
            backgroundSize: `${gridSize}px ${gridSize}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          }}
          aria-hidden
        />
      )}

      {/* Edycja tekstu węzła / etykiety konektora. */}
      {editing && (
        <div className={styles.textEditor} style={editorStyle(editing, renderById, edges, viewport)}>
          {editing.kind === 'node' ? (
            <textarea
              autoFocus
              value={editing.value}
              onChange={(event) => setEditing({ ...editing, value: event.target.value })}
              onBlur={commitTextEdit}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setEditing(null);
                }
                event.stopPropagation();
              }}
              placeholder="Tekst elementu…"
            />
          ) : (
            <input
              autoFocus
              value={editing.value}
              onChange={(event) => setEditing({ ...editing, value: event.target.value })}
              onBlur={commitTextEdit}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === 'Escape') {
                  event.preventDefault();
                  commitTextEdit();
                }
                event.stopPropagation();
              }}
              placeholder="Etykieta połączenia…"
            />
          )}
        </div>
      )}

      {minimapOpen && (
        <Minimap
          nodes={renderNodes.filter((node) => !node.hidden && visibleLayerIds.has(node.layer_id))}
          viewport={viewport}
          containerSize={containerSize()}
          onCenter={(x, y) => {
            const { width, height } = containerSize();
            setViewport({ ...viewport, x: width / 2 - x * viewport.zoom, y: height / 2 - y * viewport.zoom });
          }}
        />
      )}

      <div className={styles.zoomBar}>
        <button
          type="button"
          onClick={() => setViewport({ ...viewport, zoom: Math.max(0.1, viewport.zoom / 1.2) })}
          title="Pomniejsz"
        >
          −
        </button>
        <button
          type="button"
          className={styles.zoomValue}
          onClick={() => setViewport({ x: viewport.x, y: viewport.y, zoom: 1 })}
          title="Resetuj zoom"
        >
          {Math.round(viewport.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setViewport({ ...viewport, zoom: Math.min(4, viewport.zoom * 1.2) })}
          title="Powiększ"
        >
          +
        </button>
        <button type="button" onClick={fitView} title="Dopasuj widok">
          ⛶
        </button>
        <button type="button" onClick={() => setMinimapOpen((open) => !open)} title="Minimap">
          🗺
        </button>
      </div>
    </div>
  );
}

/** Patch rozmiaru z uchwytu: ujemne delta przy n/w rozciąga w przeciwną stronę. */
function resizePatch(node: ArchitectNode, handle: string, dx: number, dy: number): Partial<ArchitectNode> {
  let { x, y, w, h } = node;
  if (handle.includes('e')) w = Math.max(MIN_SIZE, node.w + dx);
  if (handle.includes('s')) h = Math.max(MIN_SIZE, node.h + dy);
  if (handle.includes('w')) {
    const newW = Math.max(MIN_SIZE, node.w - dx);
    x = node.x + (node.w - newW);
    w = newW;
  }
  if (handle.includes('n')) {
    const newH = Math.max(MIN_SIZE, node.h - dy);
    y = node.y + (node.h - newH);
    h = newH;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function childOfAny(ids: string[], node: ArchitectNode): boolean {
  return ids.includes(node.id) || Boolean(node.parent_id && ids.includes(node.parent_id));
}

function handlePoint(node: ArchitectNode, handle: string) {
  const cx = node.x + node.w / 2;
  const cy = node.y + node.h / 2;
  if (handle === 'nw') return { x: node.x, y: node.y };
  if (handle === 'n') return { x: cx, y: node.y };
  if (handle === 'ne') return { x: node.x + node.w, y: node.y };
  if (handle === 'e') return { x: node.x + node.w, y: cy };
  if (handle === 'se') return { x: node.x + node.w, y: node.y + node.h };
  if (handle === 's') return { x: cx, y: node.y + node.h };
  if (handle === 'sw') return { x: node.x, y: node.y + node.h };
  return { x: node.x, y: cy };
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

/** Pozycja overlayu edycji tekstu nad węzłem / konektorem (w px ekranu). */
function editorStyle(
  editing: { kind: 'node'; id: string; value: string } | { kind: 'edge'; id: string; value: string },
  renderById: Map<string, ArchitectNode>,
  edges: ArchitectEdge[],
  viewport: { x: number; y: number; zoom: number },
): React.CSSProperties {
  if (editing.kind === 'node') {
    const node = renderById.get(editing.id);
    if (!node) return { display: 'none' };
    return {
      left: viewport.x + node.x * viewport.zoom,
      top: viewport.y + node.y * viewport.zoom,
      width: Math.max(80, node.w * viewport.zoom),
      height: Math.max(40, node.h * viewport.zoom),
    };
  }
  const edge = edges.find((item) => item.id === editing.id);
  const from = edge ? renderById.get(edge.from) : undefined;
  const to = edge ? renderById.get(edge.to) : undefined;
  if (!edge || !from || !to) return { display: 'none' };
  const mid = {
    x: (from.x + from.w / 2 + to.x + to.w / 2) / 2,
    y: (from.y + from.h / 2 + to.y + to.h / 2) / 2,
  };
  return {
    left: viewport.x + mid.x * viewport.zoom - 90,
    top: viewport.y + mid.y * viewport.zoom - 16,
    width: 180,
    height: 32,
  };
}