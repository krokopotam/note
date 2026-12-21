import { useMemo, useState } from 'react';
import { ICEPANEL_ELEMENT_KINDS } from '@note/shared/manifest';
import { useIcePanel } from './icepanelStore';
import { canBeChildOf, canHaveChildren, childrenOf, KIND_LABELS, searchModel, tierOf } from './model';
import type { IcePanelElement, IcePanelModel } from '../../api/types';
import styles from './Explorer.module.css';

/**
 * Architecture Explorer: CAŁA architektura jako drzewo, niezależnie od tego,
 * który widok jest otwarty. Kliknięcie zaznacza element (i pokazuje jego
 * właściwości), dwuklik zagłębia się w jego architekturę. Szukajka filtruje
 * po nazwie, opisie, technologii, właścicielu i odpowiedzialności.
 *
 * Każdy wiersz liczy swoje akcje ze SWOGO id — wiersze zagnieżdżone nie
 * dziedziczą handlerów rodzica (to by zaznaczało rodzica zamiast dziecka).
 */

const TIER_DOT: Record<number, string> = {
  0: '#4b8ef0',
  1: '#37b3a3',
  2: '#9d7bdc',
  3: '#d4b84d',
  4: '#e0913f',
};

interface RowProps {
  element: IcePanelElement;
  model: IcePanelModel;
  depth: number;
  selection: string[];
  collapsedSet: Set<string>;
  onToggle: (id: string) => void;
  readOnly: boolean;
  addMenuFor: string | null;
  setAddMenuFor: (value: string | null) => void;
}

function Row({ element, model, depth, selection, collapsedSet, onToggle, readOnly, addMenuFor, setAddMenuFor }: RowProps) {
  const kids = collapsedSet.has(element.id) ? [] : childrenOf(model, element.id);
  const selected = selection.includes(element.id);
  const hasChildren = childrenOf(model, element.id).length > 0;
  const collapsed = collapsedSet.has(element.id);
  const drillable = tierOf(element) >= 1 && tierOf(element) <= 4;

  return (
    <div role="treeitem" aria-expanded={hasChildren ? !collapsed : undefined} aria-selected={selected}>
      <div
        className={`${styles.row} ${selected ? styles.rowSelected : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => useIcePanel.getState().setSelection([element.id])}
        onDoubleClick={() => drillable && void useIcePanel.getState().drillInto(element.id)}
        data-element-row={element.id}
        title={element.description || element.name}
      >
        {hasChildren ? (
          <button
            type="button"
            className={styles.caret}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(element.id);
            }}
            aria-label={collapsed ? 'Rozwiń' : 'Zwiń'}
          >
            {collapsed ? '▸' : '▾'}
          </button>
        ) : (
          <span className={styles.caretPlaceholder} />
        )}
        <span className={styles.dot} style={{ background: TIER_DOT[tierOf(element)] ?? '#5b6b85' }} />
        <span className={styles.name}>{element.name || element.id}</span>
        <span className={styles.kind}>{KIND_LABELS[element.kind] ?? element.kind}</span>
        {!readOnly && canHaveChildren(element) && (
          <button
            type="button"
            className={styles.rowAdd}
            title="Dodaj element podrzędny"
            onClick={(event) => {
              event.stopPropagation();
              setAddMenuFor(element.id);
            }}
          >
            +
          </button>
        )}
      </div>
      {addMenuFor === element.id && (
        <AddMenu model={model} parentId={element.id} onClose={() => setAddMenuFor(null)} />
      )}
      {kids.map((kid) => (
        <Row
          key={kid.id}
          element={kid}
          model={model}
          depth={depth + 1}
          selection={selection}
          collapsedSet={collapsedSet}
          onToggle={onToggle}
          readOnly={readOnly}
          addMenuFor={addMenuFor}
          setAddMenuFor={setAddMenuFor}
        />
      ))}
    </div>
  );
}

export function Explorer({ readOnly }: { readOnly: boolean }) {
  const model = useIcePanel((state) => state.model);
  const selection = useIcePanel((state) => state.selection);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addMenuFor, setAddMenuFor] = useState<string | null>(null);

  const results = useMemo(() => (model && query.trim() !== '' ? searchModel(model, query) : null), [model, query]);

  if (!model) return null;

  const roots = model.elements
    .filter((element) => element.parent_id === null)
    .sort((a, b) => tierOf(a) - tierOf(b) || a.name.localeCompare(b.name, 'pl'));

  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  const rowProps = { model, selection, collapsedSet: collapsed, onToggle: toggle, readOnly, addMenuFor, setAddMenuFor };

  return (
    <aside className={styles.panel} data-testid="explorer-panel">
      <div className={styles.header}>
        <span className={styles.title}>Architektura</span>
        {!readOnly && (
          <button
            type="button"
            className={styles.addRoot}
            title="Dodaj element główny"
            onClick={() => setAddMenuFor('__root__')}
          >
            +
          </button>
        )}
      </div>

      <input
        className={styles.search}
        type="search"
        placeholder="Szukaj w architekturze…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Szukaj w architekturze"
      />

      <div className={styles.tree} role="tree" aria-label="Drzewo architektury">
        {results !== null ? (
          results.length === 0 ? (
            <p className={styles.noResults}>Nic nie pasuje do „{query}”.</p>
          ) : (
            results.map((element) => <Row key={element.id} element={element} depth={0} {...rowProps} />)
          )
        ) : (
          roots.map((element) => <Row key={element.id} element={element} depth={0} {...rowProps} />)
        )}
      </div>

      {addMenuFor !== null && (
        <AddMenu
          model={model}
          parentId={addMenuFor === '__root__' ? null : addMenuFor}
          onClose={() => setAddMenuFor(null)}
        />
      )}
    </aside>
  );
}

/** Menu typów: tylko te, które mieszczą się hierarchicznie w rodzicu. */
function AddMenu({
  model,
  parentId,
  onClose,
}: {
  model: IcePanelModel;
  parentId: string | null;
  onClose: () => void;
}) {
  const parent = parentId === null ? null : model.elements.find((element) => element.id === parentId);
  const kinds = ICEPANEL_ELEMENT_KINDS.filter((kind) => {
    if (parentId === null) {
      return kind === 'person' || kind === 'software_system' || kind === 'external_system' || kind === 'deployment_node';
    }
    const dummy: IcePanelElement = {
      id: '__dummy__',
      kind,
      name: '',
      description: '',
      technology: '',
      responsibility: '',
      protocol: '',
      environment: '',
      owner: '',
      parent_id: parentId,
      props: {},
      custom_fields: [],
    };
    return parent ? canHaveChildren(parent) && canBeChildOf(model, dummy, parent) : false;
  });

  return (
    <div className={styles.addMenu} role="menu" data-testid="explorer-add-menu">
      {kinds.length === 0 && <p className={styles.noResults}>Brak typów dla tego rodzica.</p>}
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          role="menuitem"
          onClick={() => {
            const name = window.prompt(`Nazwa (${KIND_LABELS[kind] ?? kind}):`, '');
            if (name !== null && name.trim() !== '') {
              const error = useIcePanel.getState().addElementToModel({ kind, name, parentId });
              if (error) window.alert(error);
            }
            onClose();
          }}
        >
          {KIND_LABELS[kind] ?? kind}
        </button>
      ))}
      <button type="button" className={styles.cancel} onClick={onClose}>
        Anuluj
      </button>
    </div>
  );
}
