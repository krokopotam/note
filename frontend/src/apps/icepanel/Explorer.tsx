import { useMemo, useState } from 'react';
import { ICEPANEL_ELEMENT_KINDS } from '@note/shared/manifest';
import { useIcePanel } from './icepanelStore';
import { canBeChildOf, childrenOf, KIND_LABELS, searchModel, tierOf } from './model';
import type { IcePanelElement, IcePanelModel } from '../../api/types';
import styles from './Explorer.module.css';

/**
 * Architecture Explorer: CAŁA architektura jako drzewo, niezależnie od tego,
 * który widok jest otwarty. Kliknięcie zaznacza element (i pokazuje jego
 * właściwości), dwuklik zagłębia się w jego architekturę. Szukajka filtruje
 * po nazwie, opisie, technologii, właścicielu i odpowiedzialności.
 */

const TIER_DOT: Record<number, string> = {
  0: '#4b8ef0',
  1: '#37b3a3',
  2: '#9d7bdc',
  3: '#d4b84d',
  4: '#e0913f',
};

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
            results.map((element) => (
              <Row
                key={element.id}
                element={element}
                model={model}
                depth={0}
                selected={selection.includes(element.id)}
                collapsed={false}
                hasChildren={childrenOf(model, element.id).length > 0}
                readOnly={readOnly}
                onSelect={() => useIcePanel.getState().setSelection([element.id])}
                onDrill={() => void useIcePanel.getState().drillInto(element.id)}
                onToggle={() => {}}
                onAdd={() => setAddMenuFor(element.id)}
                addMenuFor={addMenuFor}
                setAddMenuFor={setAddMenuFor}
              />
            ))
          )
        ) : (
          roots.map((element) => (
            <Row
              key={element.id}
              element={element}
              model={model}
              depth={0}
              selected={selection.includes(element.id)}
              collapsed={collapsed.has(element.id)}
              hasChildren={childrenOf(model, element.id).length > 0}
              readOnly={readOnly}
              onSelect={() => useIcePanel.getState().setSelection([element.id])}
              onDrill={() => void useIcePanel.getState().drillInto(element.id)}
              onToggle={() => toggle(element.id)}
              onAdd={() => setAddMenuFor(element.id)}
              addMenuFor={addMenuFor}
              setAddMenuFor={setAddMenuFor}
            />
          ))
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

function Row({
  element,
  model,
  depth,
  selected,
  collapsed,
  hasChildren,
  readOnly,
  onSelect,
  onDrill,
  onToggle,
  onAdd,
  addMenuFor,
  setAddMenuFor,
}: {
  element: IcePanelElement;
  model: IcePanelModel;
  depth: number;
  selected: boolean;
  collapsed: boolean;
  hasChildren: boolean;
  readOnly: boolean;
  onSelect: () => void;
  onDrill: () => void;
  onToggle: () => void;
  onAdd: () => void;
  addMenuFor: string | null;
  setAddMenuFor: (value: string | null) => void;
}) {
  const kids = collapsed ? [] : childrenOf(model, element.id);
  const drillable = tierOf(element) >= 1 && tierOf(element) <= 4;

  return (
    <div role="treeitem" aria-expanded={hasChildren ? !collapsed : undefined} aria-selected={selected}>
      <div
        className={`${styles.row} ${selected ? styles.rowSelected : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={onSelect}
        onDoubleClick={() => drillable && onDrill()}
        data-element-row={element.id}
        title={element.description || element.name}
      >
        {hasChildren ? (
          <button
            type="button"
            className={styles.caret}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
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
        {!readOnly && (
          <button
            type="button"
            className={styles.rowAdd}
            title="Dodaj element podrzędny"
            onClick={(event) => {
              event.stopPropagation();
              onAdd();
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
          selected={selected}
          collapsed={collapsed}
          hasChildren={childrenOf(model, kid.id).length > 0}
          readOnly={readOnly}
          onSelect={onSelect}
          onDrill={onDrill}
          onToggle={onToggle}
          onAdd={onAdd}
          addMenuFor={addMenuFor}
          setAddMenuFor={setAddMenuFor}
        />
      ))}
    </div>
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
    if (parentId === null) return kind === 'person' || kind === 'software_system' || kind === 'deployment_node';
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
    return parent ? canBeChildOf(model, dummy, parent) : false;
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
            const name = window.prompt(`Nazwa (${KIND_LABELS[kind]}):`, '');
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
