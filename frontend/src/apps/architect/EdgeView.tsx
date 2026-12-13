import React, { memo } from 'react';
import type { ArchitectEdge, ArchitectNode } from '../../api/types';
import { edgeParts } from './exporters';
import { Shape } from './NodeView';

/**
 * Konektor: trasa, końcówki i etykieta z `edgeParts` — ten sam kod co w
 * eksporcie. Cała linia ma przezroczystą, szerszą kopię pod spodem
 * (`hitWidth`), żeby dało się ją złapać myszą nawet przy cienkiej linii.
 */
export const EdgeView = memo(function EdgeView({
  edge,
  from,
  to,
  selected,
  dimmed,
  onPointerDown,
  onDoubleClick,
  onContextMenu,
}: {
  edge: ArchitectEdge;
  from: ArchitectNode;
  to: ArchitectNode;
  selected: boolean;
  dimmed: boolean;
  onPointerDown: (event: React.PointerEvent, edge: ArchitectEdge) => void;
  onDoubleClick: (edge: ArchitectEdge) => void;
  onContextMenu: (event: React.MouseEvent, edge: ArchitectEdge) => void;
}) {
  const parts = edgeParts(edge, from, to);

  return (
    <g
      opacity={dimmed ? 0.2 : 1}
      onPointerDown={(event) => onPointerDown(event, edge)}
      onDoubleClick={() => onDoubleClick(edge)}
      onContextMenu={(event) => onContextMenu(event, edge)}
      data-edge-id={edge.id}
    >
      {/* Powiększacz obszaru chwytania: niewidoczna, grubsza kopia trasy. */}
      <path d={parts[0]?.attrs.d as string} fill="none" stroke="transparent" strokeWidth={12} />
      {parts.map((part, index) => (
        <Shape key={index} part={part} />
      ))}
      {selected && (
        <path
          d={parts[0]?.attrs.d as string}
          fill="none"
          stroke="#2f6fed"
          strokeWidth={Number(edge.width) + 2.5}
          strokeOpacity="0.35"
          pointerEvents="none"
        />
      )}
      <title>{edge.label || 'połączenie'}</title>
    </g>
  );
});