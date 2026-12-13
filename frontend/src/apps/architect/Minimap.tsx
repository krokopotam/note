import { useMemo } from 'react';
import type { ArchitectNode } from '../../api/types';
import styles from './Minimap.module.css';

/**
 * Minimap całego diagramu: cały diagram w jednym prostokącie plus ramka
 * obecnego widoku. Klik w minimapę centruje widok tam, gdzie kliknął.
 */
export function Minimap({
  nodes,
  viewport,
  containerSize,
  onCenter,
}: {
  nodes: ArchitectNode[];
  viewport: { x: number; y: number; zoom: number };
  containerSize: { width: number; height: number };
  onCenter: (x: number, y: number) => void;
}) {
  const width = 180;
  const height = 120;

  const layout = useMemo(() => {
    if (nodes.length === 0) return null;
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const maxX = Math.max(...nodes.map((node) => node.x + node.w));
    const maxY = Math.max(...nodes.map((node) => node.y + node.h));
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = Math.min((width - 12) / spanX, (height - 12) / spanY);
    return { minX, minY, scale };
  }, [nodes]);

  if (!layout) return null;
  const { minX, minY, scale } = layout;

  const viewX = (-viewport.x / viewport.zoom - minX) * scale + 6;
  const viewY = (-viewport.y / viewport.zoom - minY) * scale + 6;
  const viewW = (containerSize.width / viewport.zoom) * scale;
  const viewH = (containerSize.height / viewport.zoom) * scale;

  return (
    <div className={styles.minimap} data-testid="minimap">
      <svg
        width={width}
        height={height}
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left - 6) / scale + minX;
          const y = (event.clientY - rect.top - 6) / scale + minY;
          onCenter(x, y);
        }}
      >
        {nodes.map((node) => (
          <rect
            key={node.id}
            x={(node.x - minX) * scale + 6}
            y={(node.y - minY) * scale + 6}
            width={Math.max(2, node.w * scale)}
            height={Math.max(2, node.h * scale)}
            rx="1"
            fill={node.fill || '#5b6b85'}
            opacity="0.85"
          />
        ))}
        <rect
          x={viewX}
          y={viewY}
          width={Math.max(4, viewW)}
          height={Math.max(4, viewH)}
          fill="none"
          stroke="#7cc0ff"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}