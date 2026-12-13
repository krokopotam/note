import { useState } from 'react';
import { addLayer, deleteLayer, moveLayer, patchLayer, patchNodes } from './model';
import { useArchitect } from './architectStore';
import styles from './LayersPanel.module.css';

/**
 * Panel warstw: nazwa, widoczność, blokada, kolejność i przenoszenie
 * zaznaczenia między warstwami. Warstwy są listą — kolejność to pozycja,
 * więc „w górę/w dół" to jedna zamiana miejsc.
 */
export function LayersPanel({ readOnly }: { readOnly: boolean }) {
  const data = useArchitect((state) => state.data);
  const selection = useArchitect((state) => state.selection);
  const commit = useArchitect((state) => state.commit);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!data) return null;

  const move = (id: string, direction: -1 | 1) => commit(moveLayer(data, id, direction));

  const toggleVisible = (id: string) => {
    const layer = data.layers.find((item) => item.id === id);
    if (layer) commit(patchLayer(data, id, { visible: !layer.visible }));
  };

  const toggleLocked = (id: string) => {
    const layer = data.layers.find((item) => item.id === id);
    if (layer) commit(patchLayer(data, id, { locked: !layer.locked }));
  };

  return (
    <div className={styles.panel} data-testid="layers-panel">
      <div className={styles.head}>
        <span>Warstwy</span>
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              const result = addLayer(data, `Warstwa ${data.layers.length + 1}`);
              commit(result.data);
            }}
            title="Dodaj warstwę"
          >
            +
          </button>
        )}
      </div>
      <ul className={styles.list}>
        {[...data.layers].reverse().map((layer, reverseIndex) => {
          const index = data.layers.length - 1 - reverseIndex;
          const count = data.nodes.filter((node) => node.layer_id === layer.id).length;
          return (
            <li key={layer.id} className={styles.row}>
              <button
                type="button"
                className={styles.eye}
                onClick={() => toggleVisible(layer.id)}
                title={layer.visible ? 'Ukryj warstwę' : 'Pokaż warstwę'}
              >
                {layer.visible ? '👁' : '—'}
              </button>
              <button type="button" className={styles.lock} onClick={() => toggleLocked(layer.id)} title={layer.locked ? 'Odblokuj' : 'Zablokuj'}>
                {layer.locked ? '🔒' : '🔓'}
              </button>
              {renaming === layer.id ? (
                <input
                  className={styles.rename}
                  autoFocus
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  onBlur={() => {
                    if (draftName.trim()) commit(patchLayer(data, layer.id, { name: draftName.trim().slice(0, 120) }));
                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                    if (event.key === 'Escape') setRenaming(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className={styles.name}
                  onDoubleClick={() => {
                    if (readOnly) return;
                    setRenaming(layer.id);
                    setDraftName(layer.name);
                  }}
                  title="Podwójny klik zmienia nazwę"
                >
                  {layer.name} <span className={styles.count}>({count})</span>
                </button>
              )}
              {!readOnly && (
                <span className={styles.controls}>
                  <button type="button" onClick={() => move(layer.id, 1)} title="W górę" disabled={index === data.layers.length - 1}>
                    ↑
                  </button>
                  <button type="button" onClick={() => move(layer.id, -1)} title="W dół" disabled={index === 0}>
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (selection.length > 0) commit(patchNodes(data, selection, { layer_id: layer.id }));
                    }}
                    title="Przenieś zaznaczenie do tej warstwy"
                  >
                    ⤶
                  </button>
                  {layer.id !== 'default' && data.layers.length > 1 && (
                    <button type="button" onClick={() => commit(deleteLayer(data, layer.id))} title="Usuń warstwę (elementy wracają do domyślnej)">
                      ×
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}