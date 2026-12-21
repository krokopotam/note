/**
 * Dokumentacja i polecenia: Markdown z modelu, HTML pod druk, eksport/import
 * JSON oraz ustrukturyzowane polecenia dla przyszłego LLM.
 */
import { describe, expect, it } from 'vitest';
import { buildHtml, buildMarkdown, parseProjectImport, projectExport } from './documentation';
import { applyCommand, modelToText } from './commands';
import { addElement, addRelation } from './model';
import type { IcePanelModel } from '../../api/types';

const model = (): IcePanelModel => {
  let m = { format: 1, elements: [], relations: [] } as IcePanelModel;
  m = addElement(m, { kind: 'software_system', name: 'Sklep', description: 'Sprzedaż online' }).model;
  m = addElement(m, { kind: 'person', name: 'Klient' }).model;
  m = addElement(m, { kind: 'container', name: 'API', parentId: m.elements[0].id, technology: 'Node.js' }).model;
  m = addRelation(m, { from: m.elements[1].id, to: m.elements[0].id, type: 'uses' }).model;
  return m;
};

describe('dokumentacja Markdown', () => {
  it('zamiera systemy, kontenery, relacje i technologie', () => {
    const md = buildMarkdown(model(), 'Sklep', 'Opis projektu');
    expect(md).toContain('# Sklep');
    expect(md).toContain('Opis projektu');
    expect(md).toContain('## Systemy (C1)');
    expect(md).toContain('Sklep');
    expect(md).toContain('## Kontenery (C2)');
    expect(md).toContain('API');
    expect(md).toContain('Node.js');
    expect(md).toContain('## Relacje');
    expect(md).toContain('używa');
    expect(md).toContain('## Technologie');
    expect(md).toContain('## Walidacja C4');
  });

  it('pusty model nadal produkuje dokument z nagłówkiem', () => {
    const md = buildMarkdown({ format: 1, elements: [], relations: [] }, 'Pusto');
    expect(md).toContain('# Pusto');
    expect(md).toContain('Brak uwag');
  });
});

describe('dokumentacja HTML (druk/PDF)', () => {
  it('ucina znaki specjalne i produkuje kompletny dokument', () => {
    const m = model();
    m.elements[0] = { ...m.elements[0], name: '<script>zła nazwa</script>' };
    const html = buildHtml(m, 'Sklep & other');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>zła');
    expect(html).toContain('Sklep &amp; other');
  });
});

describe('eksport i import JSON', () => {
  it('round-trip modelu przez plik eksportu', () => {
    const m = model();
    const raw = projectExport(m, 'Sklep');
    const parsed = parseProjectImport(raw);
    expect(parsed?.projectName).toBe('Sklep');
    expect(parsed?.model).toEqual(m);
  });

  it('śmieci i cudzy format dają null', () => {
    expect(parseProjectImport('nie JSON')).toBeNull();
    expect(parseProjectImport(JSON.stringify({ format: 1 }))).toBeNull();
    expect(parseProjectImport(JSON.stringify({ app: 'inna-apka', model: {} }))).toBeNull();
  });
});

describe('polecenia (przyszły LLM)', () => {
  it('applyCommand dodaje, aktualizuje i usuwa element', () => {
    let m = model();
    const added = applyCommand(m, {
      op: 'add_element',
      input: { kind: 'container', name: 'Kafka', parentId: m.elements[0].id },
    });
    expect(added.error).toBeNull();
    m = added.model;
    expect(m.elements).toHaveLength(4);

    const kafka = m.elements.find((element) => element.name === 'Kafka')!;
    const updated = applyCommand(m, { op: 'update_element', id: kafka.id, patch: { technology: 'Kafka 3' } });
    expect(updated.error).toBeNull();
    expect(updated.model.elements.find((element) => element.id === kafka.id)?.technology).toBe('Kafka 3');

    const removed = applyCommand(updated.model, { op: 'remove_element', id: kafka.id });
    expect(removed.error).toBeNull();
    expect(removed.model.elements).toHaveLength(3);
  });

  it('applyCommand odmawia polecenia łamiącego hierarchię — bez rzucania', () => {
    const m = model();
    const person = m.elements.find((element) => element.kind === 'person')!;
    const result = applyCommand(m, {
      op: 'add_element',
      input: { kind: 'component', name: 'X', parentId: person.id },
    });
    expect(result.error).toBeTruthy();
    expect(result.model).toBe(m);
  });

  it('applyCommand zarządza relacjami', () => {
    let m = model();
    const [system, client] = m.elements;
    const added = applyCommand(m, { op: 'add_relation', input: { from: client.id, to: system.id, type: 'calls' } });
    expect(added.error).toBeNull();
    m = added.model;
    const rel = m.relations.find((relation) => relation.type === 'calls')!;

    const updated = applyCommand(m, { op: 'update_relation', id: rel.id, patch: { label: 'RPC' } });
    expect(updated.model.relations.find((relation) => relation.id === rel.id)?.label).toBe('RPC');

    const removed = applyCommand(updated.model, { op: 'remove_relation', id: rel.id });
    expect(removed.model.relations).toHaveLength(m.relations.length - 1);
  });

  it('modelToText oddaje hierarchię i relacje zwięzłym tekstem', () => {
    const text = modelToText(model());
    expect(text).toContain('[System] Sklep');
    expect(text).toContain('[Kontener] API');
    expect(text).toContain('Relacje:');
    expect(text).toContain('używa');
  });
});

describe('import — review regressions', () => {
  it('rejects malformed and structurally invalid models', () => {
    const malformed = JSON.stringify({
      app: 'note-icepanel',
      model: { format: 1, elements: 'not-an-array', relations: [] },
    });
    expect(parseProjectImport(malformed)).toBeNull();
    expect(
      parseProjectImport(
        JSON.stringify({
          app: 'note-icepanel',
          model: { format: 1, elements: [{ id: 'x', kind: 'smok' }], relations: [] },
        }),
      ),
    ).toBeNull();

    expect(
      parseProjectImport(
        JSON.stringify({
          app: 'note-icepanel',
          model: {
            format: 1,
            elements: [{ id: 'x', kind: 'software_system' }],
            relations: [{ id: 'r', from: 'x', to: 'x', type: 'uses', interaction: 'bogus' }],
          },
        }),
      ),
    ).toBeNull();

    const invalid = model();
    invalid.elements.push({ ...invalid.elements[0] });
    expect(parseProjectImport(projectExport(invalid, 'Duplicate'))).toBeNull();
  });
});
