import { useMemo, useState } from 'react';
import { addNode } from './model';
import { searchLibrary, type LibraryItem } from './library';
import { useArchitect } from './architectStore';
import { CustomShapeDialog } from './CustomShapeDialog';
import styles from './LibraryPanel.module.css';

/**
 * Lewy panel: katalog elementów z wyszukiwarką i kategoriami. Element
 * przeciąga się na obszar roboczy (HTML5 drag & drop) albo kliknij dwukrotnie,
 * żeby położył go na środku widoku.
 */
export function LibraryPanel({ readOnly }: { readOnly: boolean }) {
  const shapes = useArchitect((state) => state.shapes);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [customOpen, setCustomOpen] = useState(false);

  const categories = useMemo(() => searchLibrary(query, shapes), [query, shapes]);

  return (
    <aside className={styles.panel} data-testid="library-panel">
      <div className={styles.searchRow}>
        <input
          className={styles.search}
          type="search"
          placeholder="Szukaj elementu…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Szukaj w bibliotece"
        />
        {!readOnly && (
          <button type="button" className={styles.addCustom} onClick={() => setCustomOpen(true)} title="Dodaj własny element">
            +
          </button>
        )}
      </div>

      <div className={styles.list}>
        {categories.map((category) => (
          <section key={category.id} className={styles.category}>
            <button
              type="button"
              className={styles.categoryHead}
              onClick={() => setCollapsed((state) => ({ ...state, [category.id]: !state[category.id] }))}
            >
              <span>{category.label}</span>
              <span className={styles.chevron}>{collapsed[category.id] ? '▸' : '▾'}</span>
            </button>
            {!collapsed[category.id] && (
              <div className={styles.items}>
                {category.items.map((item) => (
                  <LibraryCard key={item.id} item={item} readOnly={readOnly} />
                ))}
              </div>
            )}
          </section>
        ))}
        {categories.length === 0 && <p className={styles.empty}>Nic nie pasuje do „{query}".</p>}
      </div>

      {customOpen && <CustomShapeDialog onClose={() => setCustomOpen(false)} />}
    </aside>
  );
}

function LibraryCard({ item, readOnly }: { item: LibraryItem; readOnly: boolean }) {
  const dropAtCenter = () => {
    // Dwuklik kładzie element na środku obecnego widoku — wygodniejsze niż
    // celowanie, kiedy mysz jest już w panelu.
    if (readOnly) return;
    const state = useArchitect.getState();
    const current = state.data;
    if (!current) return;
    const { width, height } = state.canvasSize;
    const centerX = (width / 2 - state.viewport.x) / state.viewport.zoom;
    const centerY = (height / 2 - state.viewport.y) / state.viewport.zoom;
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
      centerX - item.w / 2,
      centerY - item.h / 2,
    );
    state.commit(result.data);
    state.setSelection([result.node.id]);
  };

  return (
    <div
      className={styles.card}
      draggable={!readOnly}
      data-library-item={item.id}
      title={item.label}
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-architect-item', item.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={dropAtCenter}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter') dropAtCenter();
      }}
    >
      <svg width="44" height="32" viewBox="0 0 140 100" aria-hidden>
        <PreviewShape item={item} />
      </svg>
      <span className={styles.cardLabel}>{item.label}</span>
    </div>
  );
}

/** Miniatura elementu: ten sam kształt podstawowy co na diagramie, tylko mniejszy. */
function PreviewShape({ item }: { item: LibraryItem }) {
  const fill = item.fill;
  const stroke = item.stroke ?? '#5b6b85';
  const common = { fill, stroke, strokeWidth: 4 };
  switch (item.base) {
    case 'ellipse':
    case 'circle':
      return <ellipse cx="70" cy="50" rx="60" ry="40" {...common} />;
    case 'diamond':
      return <path d="M70 8 L132 50 L70 92 L8 50 Z" {...common} />;
    case 'hexagon':
      return <path d="M35 8 L105 8 L132 50 L105 92 L35 92 L8 50 Z" {...common} />;
    case 'trapez':
      return <path d="M30 8 L110 8 L132 92 L8 92 Z" {...common} />;
    case 'cylinder':
      return (
        <g {...common}>
          <path d="M10 20 A60 14 0 0 1 130 20 L130 80 A60 14 0 0 1 10 80 Z" />
          <ellipse cx="70" cy="20" rx="60" ry="14" />
        </g>
      );
    case 'cloud':
      return <path d="M35 78 a22 22 0 0 1 -4 -42 a28 28 0 0 1 52 -12 a24 24 0 0 1 30 22 a20 20 0 0 1 -8 32 Z" {...common} />;
    case 'actor':
      return (
        <g fill="none" stroke={stroke} strokeWidth="6">
          <circle cx="70" cy="22" r="14" fill={fill} />
          <path d="M70 36 L70 66 M40 48 L100 48 M70 66 L48 94 M70 66 L92 94" />
        </g>
      );
    case 'note':
      return <path d="M10 8 L112 8 L132 28 L132 92 L10 92 Z" {...common} />;
    case 'container':
    case 'package':
      return <rect x="8" y="16" width="124" height="76" rx="6" {...common} />;
    case 'line':
      return <line x1="8" y1="50" x2="132" y2="50" stroke={stroke} strokeWidth="6" />;
    case 'label':
    case 'text':
      return <rect x="8" y="24" width="124" height="52" rx="4" fill="none" stroke={stroke} strokeWidth="3" strokeDasharray="8 6" />;
    default:
      return <rect x="10" y="14" width="120" height="72" rx="10" {...common} />;
  }
}