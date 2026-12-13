import { useState } from 'react';
import type { ArchitectBaseShape, ArchitectCustomShape } from '../../api/types';
import { ARCHITECT_BASE_SHAPES } from '@note/shared/manifest';
import { useArchitect } from './architectStore';
import styles from './Dialogs.module.css';

const BASE_LABELS: Record<string, string> = {
  rect: 'Prostokąt',
  roundrect: 'Zaokrąglony',
  ellipse: 'Elipsa',
  diamond: 'Romb',
  hexagon: 'Sześciokąt',
  trapez: 'Trapez',
  container: 'Kontener',
  note: 'Notatka',
  label: 'Etykieta',
  text: 'Tekst',
  image: 'Obraz',
  cylinder: 'Walec (baza)',
  cloud: 'Chmura',
  actor: 'Aktor',
  package: 'Pakiet (UML)',
  component: 'Komponent (UML)',
  line: 'Linia',
};

/**
 * Dialog własnego elementu biblioteki: nazwa, kategoria, podstawa, kolory,
 * ikona i rozmiar. Zapis leci do backendu (`architect_shapes`) i projekt
 * współdzieli go z ludźmi, któremu projekt udostępniono.
 */
export function CustomShapeDialog({ onClose }: { onClose: () => void }) {
  const shapes = useArchitect((state) => state.shapes);
  const saveShapes = useArchitect((state) => state.saveShapes);
  const projectId = useArchitect((state) => state.projectId);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Moje elementy');
  const [base, setBase] = useState<ArchitectBaseShape>('roundrect');
  const [fill, setFill] = useState('#dcebff');
  const [stroke, setStroke] = useState('#2f6fed');
  const [icon, setIcon] = useState('');
  const [width, setWidth] = useState(140);
  const [height, setHeight] = useState(70);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!projectId) return;
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('Element musi mieć nazwę.');
      return;
    }
    const id = `custom_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}_${Date.now().toString(36)}`;
    const shape: ArchitectCustomShape = {
      id,
      name: trimmed,
      category: category.trim() || 'Moje elementy',
      base,
      fill,
      stroke,
      icon: icon.trim().slice(0, 8),
      w: width,
      h: height,
    };
    try {
      await saveShapes([...shapes.filter((item) => item.id !== id), shape]);
      onClose();
    } catch {
      setError('Nie udało się zapisać elementu.');
    }
  };

  return (
    <div className={styles.backdrop} data-testid="custom-shape-dialog">
      <div className={styles.dialog} role="dialog" aria-label="Nowy element biblioteki">
        <h2>Nowy element</h2>
        <label>
          Nazwa
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoFocus />
        </label>
        <label>
          Kategoria
          <input value={category} onChange={(event) => setCategory(event.target.value)} maxLength={64} />
        </label>
        <label>
          Kształt
          <select value={base} onChange={(event) => setBase(event.target.value as ArchitectBaseShape)}>
            {(ARCHITECT_BASE_SHAPES as string[]).map((shape) => (
              <option key={shape} value={shape}>
                {BASE_LABELS[shape] ?? shape}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.row}>
          <label>
            Wypełnienie
            <input type="color" value={fill} onChange={(event) => setFill(event.target.value)} />
          </label>
          <label>
            Obramowanie
            <input type="color" value={stroke} onChange={(event) => setStroke(event.target.value)} />
          </label>
          <label>
            Ikona
            <input value={icon} onChange={(event) => setIcon(event.target.value)} maxLength={8} placeholder="np. 🖥" />
          </label>
        </div>
        <div className={styles.row}>
          <label>
            Szerokość
            <input type="number" min={24} max={2000} value={width} onChange={(event) => setWidth(Number(event.target.value))} />
          </label>
          <label>
            Wysokość
            <input type="number" min={24} max={2000} value={height} onChange={(event) => setHeight(Number(event.target.value))} />
          </label>
        </div>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" onClick={onClose}>
            Anuluj
          </button>
          <button type="button" className={styles.primary} onClick={() => void submit()}>
            Dodaj do biblioteki
          </button>
        </div>
      </div>
    </div>
  );
}