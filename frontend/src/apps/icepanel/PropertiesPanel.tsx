import { ICEPANEL_DIRECTIONS, ICEPANEL_INTERACTIONS, ICEPANEL_RELATION_TYPES } from '@note/shared/manifest';
import { useIcePanel } from './icepanelStore';
import { canHaveChildren, childrenOf, KIND_LABELS, RELATION_TYPE_LABELS } from './model';
import type { IcePanelElement, IcePanelRelation } from '../../api/types';
import styles from './PropertiesPanel.module.css';

/**
 * Properties Inspector: właściwości ZAZNACZONEGO elementu albo relacji.
 * Panel jest zależny od typu obiektu — element pokazuje pola C4 (nazwa, typ,
 * technologia, odpowiedzialność, protokół, środowisko, właściciel, własne
 * pola), relacja pokazuje typ, tryb wymiany i kierunek. Zmiana elementu leci
 * do MODELU, więc jest widoczna w każdym widoku; „ukryj/przypnij" działa na
 * odwrócenie i dotyczy tylko aktualnego widoku.
 */

const INTERACTION_LABELS: Record<string, string> = {
  sync: 'synchronicznie',
  async: 'asynchronicznie',
  none: 'bez wymiany (zależność)',
};

export function PropertiesPanel({ readOnly }: { readOnly: boolean }) {
  const model = useIcePanel((state) => state.model);
  const view = useIcePanel((state) => state.view);
  const viewData = useIcePanel((state) => state.viewData);
  const selection = useIcePanel((state) => state.selection);
  const relationSelection = useIcePanel((state) => state.relationSelection);

  if (!model || !view || !viewData) return null;

  if (relationSelection !== null) {
    const relation = model.relations.find((item) => item.id === relationSelection);
    if (!relation) return null;
    return (
      <aside className={styles.panel} data-testid="properties-panel">
        <RelationEditor relation={relation} readOnly={readOnly} />
      </aside>
    );
  }

  if (selection.length === 1) {
    const element = model.elements.find((item) => item.id === selection[0]);
    if (!element) return null;
    return (
      <aside className={styles.panel} data-testid="properties-panel">
        <ElementEditor element={element} viewData={viewData} readOnly={readOnly} />
      </aside>
    );
  }

  if (selection.length > 1) {
    return (
      <aside className={styles.panel} data-testid="properties-panel">
        <h2 className={styles.title}>Zaznaczone elementy</h2>
        <p className={styles.hint}>Zaznaczonych: {selection.length}</p>
        <ul className={styles.multiList}>
          {selection.map((id) => {
            const element = model.elements.find((item) => item.id === id);
            return <li key={id}>{element?.name || id}</li>;
          })}
        </ul>
        {!readOnly && (
          <button
            type="button"
            className={styles.danger}
            onClick={() => useIcePanel.getState().removeElements(selection)}
          >
            Usuń zaznaczone ({selection.length})
          </button>
        )}
      </aside>
    );
  }

  return (
    <aside className={styles.panel} data-testid="properties-panel">
      <h2 className={styles.title}>Właściwości</h2>
      <p className={styles.hint}>
        Zaznacz element na płótnie albo w eksploratorze, żeby zobaczyć jego właściwości. Dwuklik zagłębia się w
        architekturę elementu.
      </p>
      <dl className={styles.summary}>
        <dt>Elementów w modelu</dt>
        <dd>{model.elements.length}</dd>
        <dt>Relacji</dt>
        <dd>{model.relations.length}</dd>
        <dt>Aktualny widok</dt>
        <dd>{view.name}</dd>
      </dl>
    </aside>
  );
}

function ElementEditor({
  element,
  viewData,
  readOnly,
}: {
  element: IcePanelElement;
  viewData: NonNullable<ReturnType<typeof useIcePanel.getState>['viewData']>;
  readOnly: boolean;
}) {
  const model = useIcePanel((state) => state.model)!;
  const patch = (changes: Partial<IcePanelElement>) => useIcePanel.getState().patchElementInModel(element.id, changes);

  // Rodzice dopuszczalni hierarchicznie (C4 pilnuje poziomów).
  const parentOptions = model.elements.filter(
    (candidate) =>
      candidate.id !== element.id &&
      canHaveChildren(candidate) &&
      (element.parent_id === null || candidate.id !== element.parent_id) &&
      validParent(model, element, candidate),
  );

  const hidden = (viewData.hidden ?? []).includes(element.id);
  const pinned = (viewData.pinned ?? []).includes(element.id);
  const children = childrenOf(model, element.id);

  return (
    <>
      <h2 className={styles.title}>{KIND_LABELS[element.kind] ?? element.kind}</h2>

      <label className={styles.field}>
        <span>Nazwa</span>
        <input value={element.name} disabled={readOnly} onChange={(event) => patch({ name: event.target.value })} />
      </label>

      <label className={styles.field}>
        <span>Typ</span>
        <select value={element.kind} disabled={readOnly} onChange={(event) => patch({ kind: event.target.value as IcePanelElement['kind'] })}>
          {Object.entries(KIND_LABELS).map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.field}>
        <span>Rodzic (hierarchia C4)</span>
        <select
          value={element.parent_id ?? ''}
          disabled={readOnly}
          onChange={(event) => patch({ parent_id: event.target.value === '' ? null : event.target.value })}
        >
          <option value="">— brak (poziom najwyższy) —</option>
          {parentOptions.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name || candidate.id}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.field}>
        <span>Opis</span>
        <textarea rows={3} value={element.description} disabled={readOnly} onChange={(event) => patch({ description: event.target.value })} />
      </label>

      <label className={styles.field}>
        <span>Technologia</span>
        <input value={element.technology} disabled={readOnly} onChange={(event) => patch({ technology: event.target.value })} />
      </label>

      <label className={styles.field}>
        <span>Odpowiedzialność</span>
        <textarea rows={2} value={element.responsibility} disabled={readOnly} onChange={(event) => patch({ responsibility: event.target.value })} />
      </label>

      <div className={styles.row2}>
        <label className={styles.field}>
          <span>Protokół</span>
          <input value={element.protocol} disabled={readOnly} onChange={(event) => patch({ protocol: event.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Środowisko</span>
          <input value={element.environment} disabled={readOnly} onChange={(event) => patch({ environment: event.target.value })} />
        </label>
      </div>

      <label className={styles.field}>
        <span>Właściciel</span>
        <input value={element.owner} disabled={readOnly} onChange={(event) => patch({ owner: event.target.value })} />
      </label>

      <CustomFields element={element} readOnly={readOnly} />

      <div className={styles.actions}>
        {canHaveChildren(element) && !readOnly && (
          <button type="button" onClick={() => void useIcePanel.getState().drillInto(element.id)}>
            Zagłęb się ({children.length === 0 ? 'utwórz widok' : `widok C${tierNumber(element.kind)}`})
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            onClick={() =>
              useIcePanel.getState().commitView({
                ...viewData,
                hidden: hidden ? (viewData.hidden ?? []).filter((id) => id !== element.id) : [...(viewData.hidden ?? []), element.id],
              })
            }
          >
            {hidden ? 'Pokaż w tym widoku' : 'Ukryj w tym widoku'}
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            onClick={() =>
              useIcePanel.getState().commitView({
                ...viewData,
                pinned: pinned ? (viewData.pinned ?? []).filter((id) => id !== element.id) : [...(viewData.pinned ?? []), element.id],
              })
            }
          >
            {pinned ? 'Odepnij od widoku' : 'Przypnij do widoku'}
          </button>
        )}
        {!readOnly && (
          <button type="button" className={styles.danger} onClick={() => useIcePanel.getState().removeElements([element.id])}>
            Usuń element
          </button>
        )}
      </div>
    </>
  );
}

function RelationEditor({ relation, readOnly }: { relation: IcePanelRelation; readOnly: boolean }) {
  const model = useIcePanel((state) => state.model)!;
  const patch = (changes: Partial<IcePanelRelation>) => useIcePanel.getState().patchRelationInModel(relation.id, changes);
  const from = model.elements.find((element) => element.id === relation.from);
  const to = model.elements.find((element) => element.id === relation.to);

  return (
    <>
      <h2 className={styles.title}>Relacja</h2>

      <p className={styles.hint}>
        {from?.name || relation.from} → {to?.name || relation.to}
      </p>

      <label className={styles.field}>
        <span>Typ relacji</span>
        <select value={relation.type} disabled={readOnly} onChange={(event) => patch({ type: event.target.value as IcePanelRelation['type'] })}>
          {ICEPANEL_RELATION_TYPES.map((type) => (
            <option key={type} value={type}>
              {RELATION_TYPE_LABELS[type] ?? type}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.field}>
        <span>Etykieta</span>
        <input value={relation.label} disabled={readOnly} onChange={(event) => patch({ label: event.target.value })} placeholder="np. REST / JSON" />
      </label>

      <div className={styles.row2}>
        <label className={styles.field}>
          <span>Tryb wymiany</span>
          <select value={relation.interaction} disabled={readOnly} onChange={(event) => patch({ interaction: event.target.value as IcePanelRelation['interaction'] })}>
            {ICEPANEL_INTERACTIONS.map((interaction) => (
              <option key={interaction} value={interaction}>
                {INTERACTION_LABELS[interaction] ?? interaction}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Kierunek</span>
          <select value={relation.direction} disabled={readOnly} onChange={(event) => patch({ direction: event.target.value as IcePanelRelation['direction'] })}>
            {ICEPANEL_DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>
                {direction === 'unidirectional' ? 'jednokierunkowa' : 'dwukierunkowa'}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.row2}>
        <label className={styles.field}>
          <span>Technologia</span>
          <input value={relation.technology} disabled={readOnly} onChange={(event) => patch({ technology: event.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Protokół</span>
          <input value={relation.protocol} disabled={readOnly} onChange={(event) => patch({ protocol: event.target.value })} />
        </label>
      </div>

      <label className={styles.field}>
        <span>Opis</span>
        <textarea rows={3} value={relation.description} disabled={readOnly} onChange={(event) => patch({ description: event.target.value })} />
      </label>

      {!readOnly && (
        <button
          type="button"
          onClick={() =>
            patch({
              from: relation.to,
              to: relation.from,
            })
          }
        >
          Odwróć kierunek
        </button>
      )}

      {!readOnly && (
        <button type="button" className={styles.danger} onClick={() => useIcePanel.getState().removeRelationFromModel(relation.id)}>
          Usuń relację
        </button>
      )}
    </>
  );
}

function CustomFields({ element, readOnly }: { element: IcePanelElement; readOnly: boolean }) {
  const fields = element.custom_fields ?? [];
  const patchFields = (next: IcePanelElement['custom_fields']) =>
    useIcePanel.getState().patchElementInModel(element.id, { custom_fields: next });

  return (
    <div className={styles.customFields}>
      <span className={styles.sectionLabel}>Własne pola</span>
      {fields.map((field, index) => (
        <div key={`${field.key}-${index}`} className={styles.customRow}>
          <input
            value={field.key}
            disabled={readOnly}
            placeholder="klucz"
            aria-label="Klucz właściwości"
            onChange={(event) => {
              const next = [...fields];
              next[index] = { ...field, key: event.target.value };
              patchFields(next);
            }}
          />
          <input
            value={field.value}
            disabled={readOnly}
            placeholder="wartość"
            aria-label="Wartość właściwości"
            onChange={(event) => {
              const next = [...fields];
              next[index] = { ...field, value: event.target.value };
              patchFields(next);
            }}
          />
          {!readOnly && (
            <button type="button" title="Usuń pole" onClick={() => patchFields(fields.filter((_, i) => i !== index))}>
              ×
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <button type="button" onClick={() => patchFields([...fields, { key: '', label: '', value: '' }])}>
          + Dodaj pole
        </button>
      )}
    </div>
  );
}

// --- pomocnicze --------------------------------------------------------------------------------

function validParent(model: NonNullable<ReturnType<typeof useIcePanel.getState>['model']>, _element: IcePanelElement, candidate: IcePanelElement): boolean {
  // Rodzic musi sam móc zawierać architekturę i nie może być potomkiem
  // ustawianego elementu (łapię pętle w hierarchii).
  return canHaveChildren(candidate) && !wouldLoop(model, _element.id, candidate.id);
}

function wouldLoop(model: NonNullable<ReturnType<typeof useIcePanel.getState>['model']>, elementId: string, candidateId: string): boolean {
  let cursor = model.elements.find((element) => element.id === candidateId);
  const seen = new Set<string>([elementId]);
  while (cursor?.parent_id) {
    if (seen.has(cursor.parent_id)) return true;
    seen.add(cursor.parent_id);
    cursor = model.elements.find((element) => element.id === cursor?.parent_id);
  }
  return false;
}

function tierNumber(kind: string): number {
  const tiers: Record<string, number> = {
    software_system: 1,
    external_system: 1,
    container: 2,
    container_instance: 2,
    deployment_node: 2,
    component: 3,
    external_component: 3,
    interface: 3,
  };
  return tiers[kind] ?? 4;
}
