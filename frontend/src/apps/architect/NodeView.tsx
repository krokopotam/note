import React, { memo } from 'react';
import type { ArchitectNode } from '../../api/types';
import { nodeParts, type ShapePart } from './exporters';

/**
 * Węzeł diagramu: kształt + tekst z jednego zestawu deskryptów, który rysuje
 * też eksport — to, co widać na ekranie, tym samym kodem jedzie do PNG.
 *
 * Memoizacja jest tu ważniejsza niż gdzie indziej: przy tysiącu węzłów
 * przeciąganie jednego nie może przerysować pozostałych dziewięciuset.
 */
export const NodeView = memo(function NodeView({
  node,
  selected,
  dimmed,
  onPointerDown,
  onDoubleClick,
  onContextMenu,
  onHover,
}: {
  node: ArchitectNode;
  selected: boolean;
  dimmed: boolean;
  onPointerDown: (event: React.PointerEvent, node: ArchitectNode) => void;
  onDoubleClick: (node: ArchitectNode) => void;
  onContextMenu: (event: React.MouseEvent, node: ArchitectNode) => void;
  onHover?: (hovered: boolean) => void;
}) {
  const parts = nodeParts(node);
  const transform = node.rotation
    ? `rotate(${node.rotation} ${node.x + node.w / 2} ${node.y + node.h / 2})`
    : undefined;

  return (
    <g
      transform={transform}
      opacity={dimmed ? 0.25 : 1}
      onPointerDown={(event) => onPointerDown(event, node)}
      onDoubleClick={() => onDoubleClick(node)}
      onContextMenu={(event) => onContextMenu(event, node)}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
      style={{ cursor: node.locked ? 'default' : 'move' }}
      data-node-id={node.id}
    >
      {parts.map((part, index) => (
        <Shape key={index} part={part} />
      ))}
      {node.locked && (
        <text x={node.x + node.w - 6} y={node.y + 14} textAnchor="end" fontSize="11" opacity="0.6">
          🔒
        </text>
      )}
      {selected && (
        <rect
          x={node.x - 3}
          y={node.y - 3}
          width={node.w + 6}
          height={node.h + 6}
          rx="4"
          fill="none"
          stroke="#2f6fed"
          strokeWidth="1.6"
          strokeDasharray="5 3"
          pointerEvents="none"
        />
      )}
    </g>
  );
});

/**
 * Jeden deskryptor → element SVG. Atrybuty deskryptora żyją w kebab-case
 * (tak je zjada eksport), więc tutaj tylko przechodzimy na camelCase Reacta.
 */
export function Shape({ part }: { part: ShapePart }) {
  const { tag, attrs } = part;
  const text = typeof attrs['data-text'] === 'string' ? attrs['data-text'] : undefined;

  const reactProps: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'data-text') continue;
    if (value === undefined || value === null || value === '') continue;
    reactProps[camel(key)] = value;
  }

  if (tag === 'text' && text !== undefined) {
    return React.createElement('text', { ...reactProps, children: text });
  }
  return React.createElement(tag, reactProps);
}

function camel(name: string): string {
  return name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}