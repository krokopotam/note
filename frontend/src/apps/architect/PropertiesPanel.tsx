import { useState } from 'react';
import {
  ARCHITECT_ARROW_HEADS,
  ARCHITECT_EDGE_STYLES,
  ARCHITECT_SIDES,
} from '@note/shared/manifest';
import type { ArchitectCustomShape, ArchitectDiagramData, ArchitectEdge, ArchitectNode } from '../../api/types';
import { EDGE_FIELD_SET, fieldsFor, type FieldDef } from './propertyFields';

/** Jedno własne pole właściwości węzła (klucz → etykieta → wartość). */
type ArchitectCustomField = ArchitectNode['custom_fields'][number];
import { findItem } from './library';
import {
  alignNodes,
  distributeNodes,
  groupNodes,
  patchEdges,
  patchNodes,
  reorderNodes,
  ungroupNodes,
  type AlignMode,
} from './model';
import { useArchitect } from './architectStore';
import styles from './PropertiesPanel.module.css';

/**
 * Prawy panel: właściwości zaznaczenia. Panuje tu jedna zasada — panel RYSUJE
 * się z listy pól (`propertyFields.ts`), więc dodanie pola typowi elementu to
 * jeden wiersz w katalogu pól, nie zmiana w tym pliku. Zaznaczenie węzła daje
 * pola jego typu (baza: silnik/port/replikacja, mikroserwis: język/endpoint…),
 * zaznaczenie konektora — pola połączenia, a kilka węzłów — wspólne style i
 * narzędzia wyrównania.
 */
export function PropertiesPanel({ readOnly }: { readOnly: boolean }) {
  const data = useArchitect((state) => state.data);
  const selection = useArchitect((state) => state.selection);
  const edgeSelection = useArchitect((state) => state.edgeSelection);
  const shapes = useArchitect((state) => state.shapes);
  const commit = useArchitect((state) => state.commit);

  if (!data) return <aside className={styles.panel}>Brak diagramu.</aside>;

  const selectedNodes = data.nodes.filter((node) => selection.includes(node.id));
  const selectedEdges = data.edges.filter((edge) => edgeSelection.includes(edge.id));

  return (
    <aside className={styles.panel} data-testid="properties-panel">
      <div className={styles.scroll}>
        {selectedNodes.length === 1 && (
          <NodeProperties
            key={selectedNodes[0].id}
            node={selectedNodes[0]}
            data={data}
            readOnly={readOnly}
            customShapes={shapes}
          />
        )}
        {selectedNodes.length > 1 && (
          <MultiNodeProperties nodes={selectedNodes} readOnly={readOnly} commit={commit} data={data} />
        )}
        {selectedEdges.length === 1 && (
          <EdgeProperties
            key={selectedEdges[0].id}
            edge={selectedEdges[0]}
            data={data}
            readOnly={readOnly}
          />
        )}
        {selectedNodes.length === 0 && selectedEdges.length === 0 && <EmptyProperties data={data} />}
      </div>
    </aside>
  );
}

// --- pojedynczy węzeł ------------------------------------------------------------------

function NodeProperties({
  node,
  data,
  readOnly,
  customShapes,
}: {
  node: ArchitectNode;
  data: ArchitectDiagramData;
  readOnly: boolean;
  customShapes: ArchitectCustomShape[];
}) {
  const commit = useArchitect((state) => state.commit);
  const item = findItem(node.shape, customShapes);
  const fields = fieldsFor(node.category, item?.fields);
  const [customKey, setCustomKey] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  const set = (patch: Partial<ArchitectNode>) => {
    commit(patchNodes(data, [node.id], patch));
  };

  const setProps = (key: string, value: string | number | boolean) => {
    commit(patchNodes(data, [node.id], { props: { ...node.props, [key]: value } }));
  };

  const addCustomField = () => {
    const key = customKey.trim();
    if (key === '') return;
    const field: ArchitectCustomField = {
      key,
      label: customLabel.trim() || key,
      value: '',
    };
    const existing = node.custom_fields.findIndex((item2) => item2.key === key);
    const custom_fields =
      existing >= 0
        ? node.custom_fields.map((item2, index) => (index === existing ? field : item2))
        : [...node.custom_fields, field];
    set({ custom_fields });
    setCustomKey('');
    setCustomLabel('');
  };

  const removeCustomField = (key: string) => {
    set({ custom_fields: node.custom_fields.filter((field) => field.key !== key) });
  };

  return (
    <div className={styles.section}>
      <h3 className={styles.title}>
        {item?.label ?? node.shape}
        {node.container && <span className={styles.badge}>kontener</span>}
      </h3>

      <Field label="Nazwa">
        <input value={node.text} disabled={readOnly} onChange={(event) => set({ text: event.target.value })} />
      </Field>

      <details className={styles.group} open>
        <summary>Wygląd</summary>
        <div className={styles.row}>
          <Field label="Wypełnienie">
            <input
              type="color"
              value={node.fill || '#ffffff'}
              disabled={readOnly || node.base === 'label' || node.base === 'text'}
              onChange={(event) => set({ fill: event.target.value })}
            />
          </Field>
          <Field label="Obramowanie">
            <input type="color" value={node.stroke || '#5b6b85'} disabled={readOnly} onChange={(event) => set({ stroke: event.target.value })} />
          </Field>
          <Field label="Grubość">
            <input
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={node.stroke_width}
              disabled={readOnly}
              onChange={(event) => set({ stroke_width: Number(event.target.value) })}
            />
          </Field>
        </div>
        <Field label={`Przezroczystość (${Math.round(node.opacity * 100)}%)`}>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={node.opacity}
            disabled={readOnly}
            onChange={(event) => set({ opacity: Number(event.target.value) })}
          />
        </Field>
        <div className={styles.row}>
          <Field label="Ikona">
            <input value={node.icon} disabled={readOnly} maxLength={8} onChange={(event) => set({ icon: event.target.value })} />
          </Field>
          <Field label="Obrót">
            <input
              type="number"
              min={-360}
              max={360}
              value={node.rotation}
              disabled={readOnly}
              onChange={(event) => set({ rotation: Number(event.target.value) })}
            />
          </Field>
        </div>
      </details>

      <details className={styles.group}>
        <summary>Tekst</summary>
        <div className={styles.row}>
          <Field label="Czcionka">
            <input
              type="number"
              min={6}
              max={96}
              value={node.font_size}
              disabled={readOnly}
              onChange={(event) => set({ font_size: Number(event.target.value) })}
            />
          </Field>
          <Field label="Kolor">
            <input type="color" value={node.font_color || '#1c2430'} disabled={readOnly} onChange={(event) => set({ font_color: event.target.value })} />
          </Field>
        </div>
        <div className={styles.row}>
          <button type="button" disabled={readOnly} className={node.bold ? styles.toggled : ''} onClick={() => set({ bold: !node.bold })}>
            B
          </button>
          <button type="button" disabled={readOnly} className={node.italic ? styles.toggled : ''} onClick={() => set({ italic: !node.italic })}>
            I
          </button>
          <button type="button" disabled={readOnly} className={node.underline ? styles.toggled : ''} onClick={() => set({ underline: !node.underline })}>
            U
          </button>
          {(['left', 'center', 'right'] as const).map((align) => (
            <button
              key={align}
              type="button"
              disabled={readOnly}
              className={node.align === align ? styles.toggled : ''}
              onClick={() => set({ align })}
            >
              {align === 'left' ? '⟸' : align === 'center' ? '⟷' : '⟹'}
            </button>
          ))}
        </div>
        <Field label="Położenie tekstu">
          <select
            value={node.text_pos ?? 'center'}
            disabled={readOnly}
            onChange={(event) => set({ text_pos: event.target.value as 'top' | 'center' | 'bottom' })}
          >
            <option value="top">Nad elementem</option>
            <option value="center">Na środku</option>
            <option value="bottom">Pod elementem</option>
          </select>
        </Field>
      </details>

      {node.base === 'image' && (
        <details className={styles.group} open>
          <summary>Obraz</summary>
          <Field label="Adres obrazu (http/https lub data:image)" hint="Wartości javascript: są odrzucane przy renderze.">
            <input
              value={typeof node.props.src === 'string' ? node.props.src : ''}
              disabled={readOnly}
              onChange={(event) => setProps('src', event.target.value)}
            />
          </Field>
        </details>
      )}

      {node.container && (
        <details className={styles.group}>
          <summary>Kontener</summary>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={node.auto_size}
              disabled={readOnly}
              onChange={(event) => set({ auto_size: event.target.checked })}
            />
            Dopasuj rozmiar do zawartości
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={node.props.trust === true}
              disabled={readOnly}
              onChange={(event) => setProps('trust', event.target.checked)}
            />
            Trust boundary (granica zaufania)
          </label>
        </details>
      )}

      <details className={styles.group} open>
        <summary>Właściwości {item?.label ?? node.shape}</summary>
        {fields.map((field) => (
          <FieldDefInput
            key={field.key}
            field={field}
            value={node.props[field.key]}
            disabled={readOnly}
            onChange={(value) => setProps(field.key, value)}
          />
        ))}
        {node.custom_fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            hint={`klucz: ${field.key}`}
          >
            <input
              value={field.value}
              disabled={readOnly}
              onChange={(event) =>
                set({
                  custom_fields: node.custom_fields.map((item2) =>
                    item2.key === field.key ? { ...item2, value: event.target.value } : item2,
                  ),
                })
              }
            />
          </Field>
        ))}
        {!readOnly && (
          <div className={styles.customRow}>
            <input
              placeholder="klucz (np. cost)"
              value={customKey}
              maxLength={40}
              onChange={(event) => setCustomKey(event.target.value)}
            />
            <input
              placeholder="etykieta (np. Koszt)"
              value={customLabel}
              maxLength={120}
              onChange={(event) => setCustomLabel(event.target.value)}
            />
            <button type="button" onClick={addCustomField}>
              +
            </button>
          </div>
        )}
        {!readOnly && node.custom_fields.length > 0 && (
          <div className={styles.customRemove}>
            {node.custom_fields.map((field) => (
              <button key={field.key} type="button" onClick={() => removeCustomField(field.key)} title={`Usuń pole ${field.label}`}>
                × {field.label}
              </button>
            ))}
          </div>
        )}
      </details>

      <details className={styles.group}>
        <summary>Warstwa i porządek</summary>
        <Field label="Warstwa">
          <select
            value={node.layer_id}
            disabled={readOnly}
            onChange={(event) => set({ layer_id: event.target.value })}
          >
            {data.layers.map((layer) => (
              <option key={layer.id} value={layer.id}>
                {layer.name}
              </option>
            ))}
          </select>
        </Field>
        <div className={styles.row}>
          <button type="button" disabled={readOnly} onClick={() => commit(reorderNodes(data, [node.id], 'front'))}>
            Na wierzch
          </button>
          <button type="button" disabled={readOnly} onClick={() => commit(reorderNodes(data, [node.id], 'forward'))}>
            Wyżej
          </button>
          <button type="button" disabled={readOnly} onClick={() => commit(reorderNodes(data, [node.id], 'backward'))}>
            Niżej
          </button>
          <button type="button" disabled={readOnly} onClick={() => commit(reorderNodes(data, [node.id], 'back'))}>
            Na spód
          </button>
        </div>
        <div className={styles.row}>
          <label className={styles.check}>
            <input type="checkbox" checked={node.locked} disabled={readOnly} onChange={(event) => set({ locked: event.target.checked })} />
            Zablokowany
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={node.hidden} disabled={readOnly} onChange={(event) => set({ hidden: event.target.checked })} />
            Ukryty
          </label>
        </div>
      </details>
    </div>
  );
}

// --- wiele węzłów -------------------------------------------------------------------------

function MultiNodeProperties({
  nodes,
  data,
  readOnly,
  commit,
}: {
  nodes: ArchitectNode[];
  data: ArchitectDiagramData;
  readOnly: boolean;
  commit: (next: ArchitectDiagramData) => void;
}) {
  const ids = nodes.map((node) => node.id);
  const set = (patch: Partial<ArchitectNode>) => commit(patchNodes(data, ids, patch));

  const align = (mode: AlignMode) => commit(alignNodes(data, ids, mode));
  const distribute = (axis: 'h' | 'v') => commit(distributeNodes(data, ids, axis));

  return (
    <div className={styles.section}>
      <h3 className={styles.title}>Zaznaczonych: {nodes.length}</h3>
      <div className={styles.row}>
        <button type="button" disabled={readOnly} onClick={() => set({ fill: '#dcebff' })}>
          Wypełnienie
        </button>
        <button type="button" disabled={readOnly} onClick={() => set({ stroke: '#2f6fed' })}>
          Obramowanie
        </button>
      </div>
      <h4 className={styles.subtitle}>Wyrównanie</h4>
      <div className={styles.grid}>
        <button type="button" disabled={readOnly} onClick={() => align('left')} title="Do lewej">
          ⫷
        </button>
        <button type="button" disabled={readOnly} onClick={() => align('centerH')} title="Środek w poziomie">
          ⫿
        </button>
        <button type="button" disabled={readOnly} onClick={() => align('right')} title="Do prawej">
          ⫸
        </button>
        <button type="button" disabled={readOnly} onClick={() => align('top')} title="Do góry">
          ⫮
        </button>
        <button type="button" disabled={readOnly} onClick={() => align('centerV')} title="Środek w pionie">
          ⫯
        </button>
        <button type="button" disabled={readOnly} onClick={() => align('bottom')} title="Do dołu">
          ⫪
        </button>
      </div>
      <div className={styles.row}>
        <button type="button" disabled={readOnly} onClick={() => distribute('h')}>
          Rozrzuć w poziomie
        </button>
        <button type="button" disabled={readOnly} onClick={() => distribute('v')}>
          Rozrzuć w pionie
        </button>
      </div>
      <div className={styles.row}>
        <button
          type="button"
          disabled={readOnly || nodes.length < 2}
          onClick={() => {
            const result = groupNodes(data, ids);
            if (result.containerId) {
              commit(result.data);
              useArchitect.getState().setSelection([result.containerId]);
            }
          }}
        >
          Zgrupuj
        </button>
        <button
          type="button"
          disabled={readOnly || !nodes.some((node) => node.container)}
          onClick={() => {
            let next = data;
            for (const node of nodes) {
              if (node.container) next = ungroupNodes(next, node.id);
            }
            commit(next);
            useArchitect.getState().setSelection([]);
          }}
        >
          Rozgrupuj
        </button>
      </div>
    </div>
  );
}

// --- konektor ------------------------------------------------------------------------------

function EdgeProperties({
  edge,
  data,
  readOnly,
}: {
  edge: ArchitectEdge;
  data: ArchitectDiagramData;
  readOnly: boolean;
}) {
  const commit = useArchitect((state) => state.commit);
  const set = (patch: Partial<ArchitectEdge>) => commit(patchEdges(data, [edge.id], patch));
  const setProps = (key: string, value: string | number | boolean) => {
    commit(patchEdges(data, [edge.id], { props: { ...edge.props, [key]: value } }));
  };

  return (
    <div className={styles.section}>
      <h3 className={styles.title}>Połączenie</h3>
      <Field label="Etykieta" hint="np. HTTPS / REST API, TCP : 5432, Kafka Event">
        <input value={edge.label} disabled={readOnly} onChange={(event) => set({ label: event.target.value })} />
      </Field>
      <div className={styles.row}>
        <Field label="Linia">
          <select value={edge.style} disabled={readOnly} onChange={(event) => set({ style: event.target.value as (typeof ARCHITECT_EDGE_STYLES)[number] })}>
            {ARCHITECT_EDGE_STYLES.map((style) => (
              <option key={style} value={style}>
                {styleLabel(style)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Kolor">
          <input type="color" value={edge.color || '#425066'} disabled={readOnly} onChange={(event) => set({ color: event.target.value })} />
        </Field>
        <Field label="Grubość">
          <input type="number" min={0} max={24} step={0.5} value={edge.width} disabled={readOnly} onChange={(event) => set({ width: Number(event.target.value) })} />
        </Field>
      </div>
      <div className={styles.row}>
        <Field label="Początek">
          <select value={edge.start_head} disabled={readOnly} onChange={(event) => set({ start_head: event.target.value as (typeof ARCHITECT_ARROW_HEADS)[number] })}>
            {ARCHITECT_ARROW_HEADS.map((head) => (
              <option key={head} value={head}>
                {headLabel(head)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Koniec">
          <select value={edge.end_head} disabled={readOnly} onChange={(event) => set({ end_head: event.target.value as (typeof ARCHITECT_ARROW_HEADS)[number] })}>
            {ARCHITECT_ARROW_HEADS.map((head) => (
              <option key={head} value={head}>
                {headLabel(head)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className={styles.row}>
        <Field label="Bok wyjścia">
          <select value={edge.from_side} disabled={readOnly} onChange={(event) => set({ from_side: event.target.value as (typeof ARCHITECT_SIDES)[number] })}>
            {ARCHITECT_SIDES.map((side) => (
              <option key={side} value={side}>
                {sideLabel(side)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Bok wejścia">
          <select value={edge.to_side} disabled={readOnly} onChange={(event) => set({ to_side: event.target.value as (typeof ARCHITECT_SIDES)[number] })}>
            {ARCHITECT_SIDES.map((side) => (
              <option key={side} value={side}>
                {sideLabel(side)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={edge.dashed} disabled={readOnly} onChange={(event) => set({ dashed: event.target.checked })} />
        Linia przerywana
      </label>
      <Field label={`Pozycja etykiety (${Math.round(edge.label_t * 100)}%)`}>
        <input type="range" min={0} max={1} step={0.05} value={edge.label_t} disabled={readOnly} onChange={(event) => set({ label_t: Number(event.target.value) })} />
      </Field>

      <details className={styles.group} open>
        <summary>Komunikacja</summary>
        {EDGE_FIELD_SET.map((field) => (
          <FieldDefInput
            key={field.key}
            field={field}
            value={edge.props[field.key]}
            disabled={readOnly}
            onChange={(value) => setProps(field.key, value)}
          />
        ))}
      </details>
    </div>
  );
}

// --- puste zaznaczenie -------------------------------------------------------------------------

function EmptyProperties({ data }: { data: ArchitectDiagramData }) {
  return (
    <div className={styles.section}>
      <h3 className={styles.title}>Diagram</h3>
      <p className={styles.hint}>
        Zaznacz element lub połączenie, żeby zobaczyć jego właściwości.
      </p>
      <p className={styles.hint}>
        Elementów: {data.nodes.length} · Połączeń: {data.edges.length} · Warstw: {data.layers.length}
      </p>
      <p className={styles.hint}>
        Spacja + przeciągnięcie przesuwa widok, kółko myszy przytrzymuje zoom, dwuklik
        na elemencie edytuje tekst, a przeciągnięcie z biblioteki (lewy panel)
        kładzie nowy element w miejscu upuszczenia.
      </p>
    </div>
  );
}

// --- pola ---------------------------------------------------------------------------------

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      {children}
      {hint && <span className={styles.fieldHint}>{hint}</span>}
    </label>
  );
}

function FieldDefInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: FieldDef;
  value: string | number | boolean | undefined;
  disabled: boolean;
  onChange: (value: string | number | boolean) => void;
}) {
  if (field.type === 'textarea') {
    return (
      <Field label={field.label} hint={field.hint}>
        <textarea
          rows={2}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    );
  }
  if (field.type === 'select') {
    return (
      <Field label={field.label} hint={field.hint}>
        <select value={typeof value === 'string' ? value : ''} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          <option value="">—</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  if (field.type === 'number') {
    return (
      <Field label={field.label} hint={field.hint}>
        <input
          type="number"
          value={typeof value === 'number' ? value : ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
        />
      </Field>
    );
  }
  if (field.type === 'checkbox') {
    return (
      <label className={styles.check}>
        <input type="checkbox" checked={value === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
        {field.label}
      </label>
    );
  }
  return (
    <Field label={field.label} hint={field.hint}>
      <input
        value={typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

function styleLabel(style: string): string {
  return (
    {
      orthogonal: 'Ortogonalna (90°)',
      straight: 'Prosta',
      curve: 'Łagodna (Bezier)',
      polyline: 'Łamana (punkty)',
    } as Record<string, string>
  )[style] ?? style;
}

function headLabel(head: string): string {
  return (
    {
      none: 'Brak',
      arrow: 'Strzałka',
      open: 'Strzałka otwarta',
      triangle: 'Trójkąt',
      diamond: 'Romb',
      circle: 'Koło',
      inheritance: 'Dziedziczenie (UML)',
    } as Record<string, string>
  )[head] ?? head;
}

function sideLabel(side: string): string {
  return (
    {
      auto: 'Automatyczny',
      n: 'Góra',
      n1: 'Góra — 1/4 od lewej',
      n3: 'Góra — 3/4 od lewej',
      s: 'Dół',
      s1: 'Dół — 1/4 od lewej',
      s3: 'Dół — 3/4 od lewej',
      e: 'Prawo',
      e1: 'Prawo — 1/4 od góry',
      e3: 'Prawo — 3/4 od góry',
      w: 'Lewo',
      w1: 'Lewo — 1/4 od góry',
      w3: 'Lewo — 3/4 od góry',
      nw: 'Róg lewy górny',
      ne: 'Róg prawy górny',
      se: 'Róg prawy dolny',
      sw: 'Róg lewy dolny',
    } as Record<string, string>
  )[side] ?? side;
}

