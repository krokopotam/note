import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { useIcePanel } from './icepanelStore';
import { autoLayout, boundaryBounds, contentBounds, deriveView, nodeSize, type DerivedNode } from './derive';
import { boxesOverlap, pathFromPoints, routePoints, type Box, type Point } from './geometry';
import { canHaveChildren, RELATION_TYPE_LABELS } from './model';
import styles from './Canvas.module.css';

/**
 * Płótno widoku: rysuje JEDEN widok modelu C4 i tłumaczy gesty na akcje store'u.
 *
 * Wszystko, co widać, bierze z `deriveView(model, view, viewData)` — płótno
 * nie trzyma własnej kopii elementów. Interakcje: przeciąganie (snap do siatki),
 * ramka zaznaczania, pan (spacja / narzędzie ✋ / środkowy przycisk), zoom kółkiem,
 * narzędzie łączenia (przeciągnij z elementu na element), dwuklik = zagłębienie
 * się w architekturę elementu.
 */

/** Paleta typów — kolory należą do ELEMENTU (typu C4), nie do motywu okna. */
const KIND_STYLE: Record<string, { fill: string; stroke: string; text: string; dashed?: boolean }> = {
  person: { fill: '#1d3a5f', stroke: '#4b8ef0', text: '#dbe9ff' },
  software_system: { fill: '#16324f', stroke: '#4b8ef0', text: '#dbe9ff' },
  external_system: { fill: '#1a2233', stroke: '#8fa0ba', text: '#c2cfe2', dashed: true },
  container: { fill: '#123338', stroke: '#37b3a3', text: '#d3f3ec' },
  container_instance: { fill: '#123338', stroke: '#37b3a3', text: '#d3f3ec', dashed: true },
  deployment_node: { fill: '#3a2a1a', stroke: '#e0913f', text: '#ffe4c4' },
  component: { fill: '#2a2140', stroke: '#9d7bdc', text: '#e6dcfa' },
  external_component: { fill: '#241f33', stroke: '#8f7bb8', text: '#d8ccf0', dashed: true },
  interface: { fill: '#2a2140', stroke: '#c3a5f0', text: '#e6dcfa' },
  class: { fill: '#33301a', stroke: '#d4b84d', text: '#f5ecc9' },
  abstract_class: { fill: '#33301a', stroke: '#d4b84d', text: '#f5ecc9', dashed: true },
  enum: { fill: '#33301a', stroke: '#d4b84d', text: '#f5ecc9' },
  package: { fill: '#2c2a18', stroke: '#b8a040', text: '#efe6c0' },
  module: { fill: '#2c2a18', stroke: '#b8a040', text: '#efe6c0' },
  function: { fill: '#2c2a18', stroke: '#b8a040', text: '#efe6c0' },
  method: { fill: '#2c2a18', stroke: '#b8a040', text: '#efe6c0' },
  code_interface: { fill: '#2c2a18', stroke: '#e0d080', text: '#efe6c0' },
};
const DEFAULT_STYLE = { fill: '#1b2536', stroke: '#5b6b85', text: '#c9d6ea' };

const STEREOTYPES: Record<string, string> = {
  class: '«klasa»',
  abstract_class: '«abstrakcja»',
  enum: '«wyliczenie»',
  interface: '«interfejs»',
  code_interface: '«interfejs»',
  package: '«pakiet»',
  module: '«moduł»',
  function: '«funkcja»',
  method: '«metoda»',
  deployment_node: '«węzeł»',
  container_instance: '«instancja»',
};

interface DragState {
  ids: string[];
  start: Point;
  origins: Map<string, Point>;
  moved: boolean;
  committed: boolean;
}

export function Canvas({ readOnly }: { readOnly: boolean }) {
  const model = useIcePanel((state) => state.model);
  const view = useIcePanel((state) => state.view);
  const viewData = useIcePanel((state) => state.viewData);
  const selection = useIcePanel((state) => state.selection);
  const relationSelection = useIcePanel((state) => state.relationSelection);
  const tool = useIcePanel((state) => state.tool);
  const viewport = useIcePanel((state) => state.viewport);
  const fitViewToken = useIcePanel((state) => state.fitViewToken);
  const autoArrangeToken = useIcePanel((state) => state.autoArrangeToken);

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [connect, setConnect] = useState<{ fromId: string; origin: Point; point: Point } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<{ start: Point; origin: { x: number; y: number } } | null>(null);

  const derived = useMemo(() => {
    if (!model || !view || !viewData) return null;
    return deriveView(model, view, viewData);
  }, [model, view, viewData]);

  // Rozmiar płótna — minimapa i dopasowanie widoku liczą się od realnych pikseli.
  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Spacja = pan tymczasem (jak w prawdziwych edytorach).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !isEditable(event.target)) setSpaceDown(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const worldPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport],
  );

  const boxOf = useCallback((node: DerivedNode): Box => {
    if (node.isBoundary) {
      const bounds = boundaryBounds(derived?.nodes ?? []);
      return bounds ?? { x: node.x, y: node.y, w: 460, h: 300 };
    }
    const sizeOfNode = nodeSize(node.element);
    return { x: node.x, y: node.y, w: sizeOfNode.w, h: sizeOfNode.h };
  }, [derived]);

  const nodeAt = useCallback(
    (point: Point): DerivedNode | null => {
      if (!derived) return null;
      // Od najmniejszych: małe elementy nie chowają się pod granicą.
      const ordered = [...derived.nodes].sort((a, b) => areaOf(boxOf(a)) - areaOf(boxOf(b)));
      for (const node of ordered) {
        if (node.isBoundary) continue;
        if (pointIn(point, boxOf(node))) return node;
      }
      return null;
    },
    [derived, boxOf],
  );

  // --- dopasowanie widoku i automatyczne rozmieszczanie ---------------------------------

  useEffect(() => {
    if (fitViewToken === 0 || !derived) return;
    const bounds = contentBounds(derived.nodes);
    if (!bounds) return;
    const zoom = Math.min(2, Math.max(0.2, Math.min((size.width - 80) / bounds.w, (size.height - 80) / bounds.h)));
    useIcePanel.getState().setViewport({
      x: (size.width - bounds.w * zoom) / 2 - bounds.x * zoom,
      y: (size.height - bounds.h * zoom) / 2 - bounds.y * zoom,
      zoom,
    });
  }, [fitViewToken, derived, size]);

  useEffect(() => {
    if (autoArrangeToken === 0 || !derived || !viewData || readOnly) return;
    const placed = autoLayout(derived.nodes);
    const layout: Record<string, { x: number; y: number }> = {};
    for (const node of derived.nodes) {
      const spot = placed.get(node.element.id);
      if (spot) layout[node.element.id] = spot;
    }
    useIcePanel.getState().commitView({ ...viewData, layout });
    // Po rozmieszczeniu centrujemy zawartość.
    useIcePanel.getState().requestFitView();
    // Celowe bez derived/viewData w zależności: licznik próśb jest jedynym bodźcem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoArrangeToken]);

  // --- gesty -------------------------------------------------------------------------------

  const onNodePointerDown = (event: ReactPointerEvent, node: DerivedNode) => {
    if (event.button === 1) return; // Środkowy = pan, obsłużony niżej.
    event.stopPropagation();
    if (readOnly) {
      useIcePanel.getState().setSelection([node.element.id]);
      return;
    }
    if (tool === 'connect') {
      const point = worldPoint(event.clientX, event.clientY);
      setConnect({ fromId: node.element.id, origin: point, point });
      (event.target as Element).setPointerCapture?.(event.pointerId);
      return;
    }
    const currentSelection = useIcePanel.getState().selection;
    const ids = currentSelection.includes(node.element.id) ? currentSelection : [node.element.id];
    useIcePanel.getState().setSelection(ids);
    const origins = new Map<string, Point>();
    for (const id of ids) {
      const found = derived?.nodes.find((item) => item.element.id === id);
      if (found) origins.set(id, { x: found.x, y: found.y });
    }
    dragRef.current = { ids, start: worldPoint(event.clientX, event.clientY), origins, moved: false, committed: false };
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const point = worldPoint(event.clientX, event.clientY);

    if (connect) {
      setConnect({ ...connect, point });
      return;
    }

    const drag = dragRef.current;
    if (drag) {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      const snap = viewData?.view.snap ?? true;
      const grid = viewData?.view.grid_size ?? 20;
      const nextPositions = new Map<string, Point>();
      for (const id of drag.ids) {
        const origin = drag.origins.get(id);
        if (!origin) continue;
        let x = origin.x + dx;
        let y = origin.y + dy;
        if (snap) {
          x = Math.round(x / grid) * grid;
          y = Math.round(y / grid) * grid;
        }
        nextPositions.set(id, { x, y });
      }
      if (nextPositions.size === 0 || !viewData) return;
      const layout = { ...(viewData.layout ?? {}) };
      for (const [id, spot] of nextPositions) layout[id] = spot;
      useIcePanel.getState().commitView({ ...viewData, layout }, { history: drag.committed ? false : true });
      drag.committed = true;
      return;
    }

    if (panRef.current) {
      const dx = event.clientX - panRef.current.start.x;
      const dy = event.clientY - panRef.current.start.y;
      useIcePanel.getState().setViewport({
        x: panRef.current.origin.x + dx,
        y: panRef.current.origin.y + dy,
        zoom: viewport.zoom,
      });
      return;
    }

    if (marquee) {
      setMarquee({ ...marquee, current: point });
    }
  };

  const onPointerUp = (event: ReactPointerEvent) => {
    if (connect) {
      const target = nodeAt(worldPoint(event.clientX, event.clientY));
      if (target && target.element.id !== connect.fromId) {
        const error = useIcePanel.getState().addRelationToModel({ from: connect.fromId, to: target.element.id });
        if (error) window.alert(error);
      }
      setConnect(null);
      return;
    }

    if (dragRef.current) {
      dragRef.current = null;
      return;
    }

    if (panRef.current) {
      panRef.current = null;
      return;
    }

    if (marquee) {
      const box = marqueeBox(marquee);
      const hit = (derived?.nodes ?? [])
        .filter((node) => !node.isBoundary && boxesOverlap(box, boxOf(node)))
        .map((node) => node.element.id);
      useIcePanel.getState().setSelection(hit);
      setMarquee(null);
    }
  };

  const onBackgroundPointerDown = (event: ReactPointerEvent) => {
    if (event.button === 1 || tool === 'pan' || spaceDown) {
      panRef.current = { start: { x: event.clientX, y: event.clientY }, origin: { x: viewport.x, y: viewport.y } };
      (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
      return;
    }
    if (event.button !== 0) return;
    useIcePanel.getState().clearSelection();
    if (!readOnly) {
      setMarquee({ start: worldPoint(event.clientX, event.clientY), current: worldPoint(event.clientX, event.clientY) });
    }
  };

  const onWheel = (event: ReactWheelEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    const zoom = Math.min(3, Math.max(0.15, viewport.zoom * factor));
    const cx = event.clientX - rect.left;
    const cy = event.clientY - rect.top;
    const wx = (cx - viewport.x) / viewport.zoom;
    const wy = (cy - viewport.y) / viewport.zoom;
    useIcePanel.getState().setViewport({ x: cx - wx * zoom, y: cy - wy * zoom, zoom });
  };

  const onNodeDoubleClick = (node: DerivedNode) => {
    if (readOnly) return;
    if (canHaveChildren(node.element)) void useIcePanel.getState().drillInto(node.element.id);
  };

  // --- rysowanie ------------------------------------------------------------------------------

  if (!model || !view || !viewData || !derived) {
    return (
      <div className={styles.empty} data-testid="canvas-empty">
        Wczytywanie widoku…
      </div>
    );
  }

  const grid = viewData.view.grid_size ?? 20;
  const bounds = contentBounds(derived.nodes);
  const focusNode = derived.nodes.find((node) => node.isFocus) ?? null;
  const boundary = focusNode?.isBoundary ? boundaryBounds(derived.nodes) : null;

  return (
    <div className={styles.wrap} ref={wrapRef} data-testid="icepanel-canvas">
      <svg
        ref={svgRef}
        className={styles.canvas}
        width={size.width}
        height={size.height}
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        data-testid="canvas-svg"
      >
        <defs>
          <pattern id="icepanel-grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--a-grid, #2c3a52)" />
          </pattern>
          <marker id="icepanel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#9fb0cc" />
          </marker>
          <marker id="icepanel-arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10" fill="none" stroke="#9fb0cc" strokeWidth="1.6" />
          </marker>
        </defs>

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {viewData.view.grid && (
            <rect
              x={-5000}
              y={-5000}
              width={10000}
              height={10000}
              fill="url(#icepanel-grid)"
              pointerEvents="none"
            />
          )}

          {/* Granica fokusu: architektura wewnętrzna elementu, w który patrzy widok. */}
          {boundary && (
            <g pointerEvents="none">
              <rect
                x={boundary.x}
                y={boundary.y}
                width={boundary.w}
                height={boundary.h}
                rx="10"
                fill="rgba(75, 142, 240, 0.05)"
                stroke="#4b8ef0"
                strokeWidth="1.4"
                strokeDasharray="7 5"
              />
              <text x={boundary.x + 14} y={boundary.y + 24} className={styles.boundaryTitle}>
                {focusNode?.element.name || '—'}
              </text>
            </g>
          )}

          {/* Relacje: ścieżka + hit-area + etykieta. */}
          {derived.edges.map(({ relation, from, to }) => {
            const fromNode = derived.nodes.find((node) => node.element.id === from.id);
            const toNode = derived.nodes.find((node) => node.element.id === to.id);
            if (!fromNode || !toNode) return null;
            const fromBox = fromNode.isBoundary ? boundaryBoxOf(boundary, fromNode) : boxOf(fromNode);
            const toBox = toNode.isBoundary ? boundaryBoxOf(boundary, toNode) : boxOf(toNode);
            const points = routePoints(fromBox, toBox);
            const path = pathFromPoints(points);
            const mid = midpointOf(points);
            const selected = relationSelection === relation.id;
            const label = relation.label || RELATION_TYPE_LABELS[relation.type] || relation.type;
            return (
              <g key={relation.id} data-edge-id={relation.id}>
                <path d={path} fill="none" stroke="transparent" strokeWidth="14" className={styles.edgeHit}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    useIcePanel.getState().setRelationSelection(relation.id);
                  }}
                />
                <path
                  d={path}
                  fill="none"
                  stroke={selected ? '#7fb3ff' : relation.interaction === 'async' || relation.dashed ? '#8fa0ba' : '#9fb0cc'}
                  strokeWidth={selected ? 2.4 : 1.6}
                  strokeDasharray={relation.interaction === 'async' || relation.dashed ? '6 4' : undefined}
                  markerEnd="url(#icepanel-arrow)"
                  markerStart={relation.direction === 'bidirectional' ? 'url(#icepanel-arrow-open)' : undefined}
                  pointerEvents="none"
                />
                <text x={mid.x} y={mid.y - 6} textAnchor="middle" className={styles.edgeLabel} pointerEvents="none">
                  {label}
                  {relation.interaction === 'async' ? ' ⇢' : ''}
                </text>
              </g>
            );
          })}

          {/* Elementy. */}
          {derived.nodes.map((node) => {
            if (node.isBoundary) return null;
            return (
              <NodeGlyph
                key={node.element.id}
                node={node}
                selected={selection.includes(node.element.id)}
                readOnly={readOnly}
                onPointerDown={onNodePointerDown}
                onDoubleClick={onNodeDoubleClick}
              />
            );
          })}

          {/* Linia tymczasowa przy łączeniu. */}
          {connect && (
            <line
              x1={connect.origin.x}
              y1={connect.origin.y}
              x2={connect.point.x}
              y2={connect.point.y}
              className={styles.connectLine}
              pointerEvents="none"
            />
          )}

          {/* Ramka zaznaczania. */}
          {marquee && (
            <rect
              x={Math.min(marquee.start.x, marquee.current.x)}
              y={Math.min(marquee.start.y, marquee.current.y)}
              width={Math.abs(marquee.current.x - marquee.start.x)}
              height={Math.abs(marquee.current.y - marquee.start.y)}
              className={styles.marquee}
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {derived.focusMissing && (
        <div className={styles.notice} data-testid="focus-missing">
          Fokus tego widoku nie istnieje w modelu.{' '}
          <button type="button" onClick={() => void useIcePanel.getState().openBreadcrumb(null)}>
            Przejdź do krajobrazu
          </button>
        </div>
      )}

      {derived.nodes.length === 0 && !derived.focusMissing && (
        <div className={styles.notice} data-testid="canvas-empty-hint">
          {model.elements.length === 0
            ? 'Model jest pusty — dodaj system w eksploratorze (lewy panel) albo utwórz projekt z szablonu.'
            : 'Ten widok nie ma jeszcze czego pokazać — dodaj elementy w eksploratorze lub przypnij je do widoku.'}
        </div>
      )}

      <Minimap nodes={derived.nodes} bounds={bounds} viewport={viewport} size={size} />
    </div>
  );
}

/** Pojedynczy element: pudełko typu C4 z nazwą, technologią i stereotypem. */
function NodeGlyph({
  node,
  selected,
  readOnly,
  onPointerDown,
  onDoubleClick,
}: {
  node: DerivedNode;
  selected: boolean;
  readOnly: boolean;
  onPointerDown: (event: ReactPointerEvent, node: DerivedNode) => void;
  onDoubleClick: (node: DerivedNode) => void;
}) {
  const element = node.element;
  const sizeOfNode = nodeSize(element);
  const style = KIND_STYLE[element.kind] ?? DEFAULT_STYLE;
  const stereotype = STEREOTYPES[element.kind];
  const drillable = canHaveChildren(element);

  return (
    <g
      transform={`translate(${node.x}, ${node.y})`}
      data-node-id={element.id}
      data-node-kind={element.kind}
      className={`${styles.node} ${drillable ? styles.nodeDrill : ''}`}
      onPointerDown={(event) => onPointerDown(event, node)}
      onDoubleClick={() => onDoubleClick(node)}
      style={{ cursor: readOnly ? 'default' : drillable ? 'pointer' : 'grab' }}
    >
      {element.kind === 'person' ? (
        <>
          <PersonGlyph selected={selected} style={style} />
          <text x="75" y="112" textAnchor="middle" className={styles.nodeName} fill={style.text}>
            {truncate(element.name || element.id, 18)}
          </text>
        </>
      ) : (
        <>
          <rect
            width={sizeOfNode.w}
            height={sizeOfNode.h}
            rx="8"
            fill={style.fill}
            stroke={selected ? '#7fb3ff' : style.stroke}
            strokeWidth={selected ? 2.4 : 1.4}
            strokeDasharray={style.dashed ? '6 4' : undefined}
          />
          {stereotype && (
            <text x={sizeOfNode.w / 2} y="18" textAnchor="middle" className={styles.stereotype} fill={style.text}>
              {stereotype}
            </text>
          )}
          <text
            x={sizeOfNode.w / 2}
            y={stereotype ? 40 : sizeOfNode.h / 2 - 4}
            textAnchor="middle"
            className={styles.nodeName}
            fill={style.text}
          >
            {truncate(element.name || element.id, 26)}
          </text>
          {element.technology && (
            <text x={sizeOfNode.w / 2} y={stereotype ? 58 : sizeOfNode.h / 2 + 16} textAnchor="middle" className={styles.nodeTech} fill={style.text}>
              {truncate(element.technology, 30)}
            </text>
          )}
          {drillable && (
            <text x={sizeOfNode.w - 10} y={sizeOfNode.h - 8} textAnchor="end" className={styles.drillHint} fill={style.text}>
              ▸
            </text>
          )}
        </>
      )}
    </g>
  );
}

/** Człowiek: figura + etykieta pod spodem (jak w IcePanel). */
function PersonGlyph({ selected, style }: { selected: boolean; style: { fill: string; stroke: string; text: string } }) {
  return (
    <>
      <circle cx="75" cy="30" r="16" fill={style.fill} stroke={selected ? '#7fb3ff' : style.stroke} strokeWidth={selected ? 2.4 : 1.4} />
      <path
        d="M 45 92 C 45 66 58 54 75 54 C 92 54 105 66 105 92"
        fill={style.fill}
        stroke={selected ? '#7fb3ff' : style.stroke}
        strokeWidth={selected ? 2.4 : 1.4}
      />
      <rect x="20" y="6" width="110" height="108" rx="8" fill="transparent" stroke={selected ? '#7fb3ff' : style.stroke} strokeWidth={selected ? 2 : 1} strokeDasharray="4 4" opacity="0.6" />
    </>
  );
}

/** minimapa: cały widok w pudełku 176×120 + ramka obecnego okna. */
function Minimap({
  nodes,
  bounds,
  viewport,
  size,
}: {
  nodes: DerivedNode[];
  bounds: { x: number; y: number; w: number; h: number } | null;
  viewport: { x: number; y: number; zoom: number };
  size: { width: number; height: number };
}) {
  if (!bounds || nodes.length === 0) return null;
  const scale = Math.min(160 / Math.max(bounds.w, 1), 104 / Math.max(bounds.h, 1));
  const viewWorld = {
    x: -viewport.x / viewport.zoom,
    y: -viewport.y / viewport.zoom,
    w: size.width / viewport.zoom,
    h: size.height / viewport.zoom,
  };
  return (
    <svg className={styles.minimap} width="176" height="120" data-testid="minimap">
      <rect width="176" height="120" rx="6" fill="rgba(13, 19, 29, 0.85)" stroke="#2c3a52" />
      <g transform={`translate(${8 - bounds.x * scale}, ${8 - bounds.y * scale}) scale(${scale})`}>
        {nodes.map((node) => {
          const box = node.isBoundary ? { x: node.x, y: node.y, w: 460, h: 300 } : { x: node.x, y: node.y, ...nodeSize(node.element) };
          return <rect key={node.element.id} x={box.x} y={box.y} width={box.w} height={box.h} rx="3" fill="#3d4c66" />;
        })}
        <rect
          x={viewWorld.x}
          y={viewWorld.y}
          width={viewWorld.w}
          height={viewWorld.h}
          fill="rgba(127, 179, 255, 0.12)"
          stroke="#7fb3ff"
          strokeWidth={2 / scale}
        />
      </g>
    </svg>
  );
}

// --- pomocnicze -------------------------------------------------------------------------------

function areaOf(box: Box): number {
  return box.w * box.h;
}

function pointIn(point: Point, box: Box): boolean {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

function marqueeBox(marquee: { start: Point; current: Point }): Box {
  return {
    x: Math.min(marquee.start.x, marquee.current.x),
    y: Math.min(marquee.start.y, marquee.current.y),
    w: Math.abs(marquee.current.x - marquee.start.x),
    h: Math.abs(marquee.current.y - marquee.start.y),
  };
}

function boundaryBoxOf(boundary: { x: number; y: number; w: number; h: number } | null, node: DerivedNode): Box {
  return boundary ?? { x: node.x, y: node.y, w: 460, h: 300 };
}

function midpointOf(points: { x: number; y: number }[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const segment = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (walked + segment >= total / 2) {
      const rest = segment === 0 ? 0 : (total / 2 - walked) / segment;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * rest,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * rest,
      };
    }
    walked += segment;
  }
  return points[points.length - 1];
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
