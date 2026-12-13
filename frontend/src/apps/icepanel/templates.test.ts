/**
 * Szablony C4 tworzą PRAWDZIWE obiekty modelu: każdy buduje dokument, który
 * przechodzi walidację hierarchii, a plany widoków odwołują się do istniejących id.
 */
import { describe, expect, it } from 'vitest';
import { ICEPANEL_TEMPLATES, templateById } from './templates';
import { validateModel } from './model';

describe('szablony C4', () => {
  it('jest ich dziesięć, zgodnie ze specyfikacją', () => {
    expect(ICEPANEL_TEMPLATES).toHaveLength(10);
    const ids = ICEPANEL_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(10);
  });

  it.each(ICEPANEL_TEMPLATES.map((template) => [template.id, template] as const))(
    '%s: model bez błędów hierarchii i widoki z istniejącymi fokusami',
    (_id, template) => {
      const { model, views } = template.build();

      // Walidacja łapie sieroty, dubelki id i łamanie poziomów — szablon
      // musi być architektonicznie poprawny od pierwszego zapisu.
      const blocking = validateModel(model).filter(
        (issue) => issue.kind !== 'missing_description',
      );
      expect(blocking, JSON.stringify(blocking)).toEqual([]);

      // Każdy plan widoku ma fokus, który istnieje w modelu (albo krajobraz).
      const elementIds = new Set(model.elements.map((element) => element.id));
      for (const view of views) {
        if (view.focus !== null) expect(elementIds.has(view.focus), view.name).toBe(true);
      }
      expect(views.length).toBeGreaterThanOrEqual(2);
    },
  );

  it('templateById znajduje po id i nie znajduje po śmieci', () => {
    expect(templateById('ecommerce')?.name).toBe('E-commerce');
    expect(templateById('nie-blad')).toBeUndefined();
  });

  it('szablon e-commerce ma prawdziwą hierarchię C1→C2→C3', () => {
    const { model, views } = templateById('ecommerce')!.build();
    const system = model.elements.find((element) => element.id === 'ecommerce_system');
    expect(system?.kind).toBe('software_system');

    const containers = model.elements.filter((element) => element.parent_id === 'ecommerce_system');
    expect(containers.length).toBeGreaterThanOrEqual(5);

    const orderComponents = model.elements.filter((element) => element.parent_id === 'ecommerce_orders');
    expect(orderComponents.length).toBeGreaterThanOrEqual(4);

    // Krajobraz + kontekst + kontenery + komponenty — pełna ścieżka nawigacji.
    const levels = views.map((view) => view.level);
    expect(levels).toContain('c1');
    expect(levels).toContain('c2');
    expect(levels).toContain('c3');
  });
});
