/**
 * Model C4 bez DOM-u i Reacta: hierarchia poziomów, kaskadowe usuwanie,
 * relacje, nawigacja między poziomami, walidacja i wyszukiwarka.
 */
import { describe, expect, it } from 'vitest';
import {
  addElement,
  addRelation,
  ancestorsOf,
  breadcrumbPath,
  canBeChildOf,
  canHaveChildren,
  childrenOf,
  communicationPath,
  dependentsOf,
  dependenciesOf,
  drillTarget,
  elementById,
  emptyModel,
  normalizeModel,
  orphansOf,
  patchElement,
  patchRelation,
  removeElement,
  removeRelation,
  searchModel,
  structuralModelIssues,
  tierOf,
  upTarget,
  validateModel,
} from './model';
import type { IcePanelElement, IcePanelModel } from '../../api/types';

const el = (id: string, kind: IcePanelElement['kind'], extra: Partial<IcePanelElement> = {}): IcePanelElement => ({
  id,
  kind,
  name: id,
  description: '',
  technology: '',
  responsibility: '',
  protocol: '',
  environment: '',
  owner: '',
  parent_id: null,
  props: {},
  custom_fields: [],
  ...extra,
});

/** Model testowy: system → kontener → komponent → klasa → metoda. */
function ladder(): IcePanelModel {
  return {
    format: 1,
    elements: [
      el('sys', 'software_system', { description: 'opis' }),
      el('con', 'container', { parent_id: 'sys', description: 'opis' }),
      el('com', 'component', { parent_id: 'con' }),
      el('cls', 'class', { parent_id: 'com' }),
      el('met', 'method', { parent_id: 'cls' }),
      el('per', 'person'),
    ],
    relations: [],
  };
}

describe('model — hierarchia C4', () => {
  it('poziomy typów: aktor 0, system 1, kontener 2, komponent 3, kod 4', () => {
    const model = ladder();
    expect(tierOf(elementById(model, 'per')!)).toBe(0);
    expect(tierOf(elementById(model, 'sys')!)).toBe(1);
    expect(tierOf(elementById(model, 'con')!)).toBe(2);
    expect(tierOf(elementById(model, 'com')!)).toBe(3);
    expect(tierOf(elementById(model, 'cls')!)).toBe(4);
  });

  it('dziecko musi być o poziom niżej; typy grupujące tolerują ten sam poziom', () => {
    const model = ladder();
    const sys = elementById(model, 'sys')!;
    const con = elementById(model, 'con')!;
    const com = elementById(model, 'com')!;

    expect(canBeChildOf(model, con, sys)).toBe(true);
    expect(canBeChildOf(model, com, con)).toBe(true);
    // Komponent nie może wpaść bezpośrednio do systemu (z pominięciem C2).
    expect(canBeChildOf(model, com, sys)).toBe(false);
    // Pakiet (kod) mieści klasy tego samego poziomu.
    const pkg = el('pkg', 'package', { parent_id: 'sys' });
    const withPkg = { ...model, elements: [...model.elements, pkg] };
    expect(canBeChildOf(withPkg, el('kls', 'class'), pkg)).toBe(true);
    // Ale nie system.
    expect(canBeChildOf(withPkg, sys, pkg)).toBe(false);
  });

  it('pętle w hierarchii są odrzucane', () => {
    const model = ladder();
    // Próba wstawienia systemu do jego własnego potomka.
    const sys = elementById(model, 'sys')!;
    expect(canBeChildOf(model, sys, elementById(model, 'met')!)).toBe(false);
  });

  it('addElement pilnuje rodzica i zwraca błąd zamiast rzucać', () => {
    const model = ladder();
    const bad = addElement(model, { kind: 'component', name: 'X', parentId: 'sys' });
    expect(bad.error).toBeTruthy();

    const good = addElement(model, { kind: 'container', name: 'Cache', parentId: 'sys' });
    expect(good.error).toBeNull();
    expect(good.model.elements).toHaveLength(model.elements.length + 1);
    expect(good.element.parent_id).toBe('sys');
  });

  it('patchElement zmienia rodzica tylko przez walidację', () => {
    const model = ladder();
    const moved = patchElement(model, 'con', { parent_id: 'per' });
    expect(moved.error).toBeTruthy();

    const ok = patchElement(model, 'con', { parent_id: 'sys' });
    expect(ok.error).toBeNull();
  });

  it('usunięcie elementu zabiera jego architekturę podrzędną i relacje', () => {
    let model = ladder();
    model = addRelation(model, { from: 'per', to: 'sys' }).model;
    model = addRelation(model, { from: 'sys', to: 'con' }).model;
    model = addRelation(model, { from: 'con', to: 'com' }).model;

    const next = removeElement(model, 'sys');
    expect(next.elements.map((e) => e.id)).toEqual(['per']);
    expect(next.relations).toHaveLength(0);
  });

  it('childrenOf i ancestorsOf chodzą po drzewie', () => {
    const model = ladder();
    expect(childrenOf(model, 'sys').map((e) => e.id)).toEqual(['con']);
    expect(ancestorsOf(model, 'met').map((e) => e.id)).toEqual(['cls', 'com', 'con', 'sys']);
  });

  it('canHaveChildren: systemy/kontenery/komponenty tak, ludzie nie', () => {
    const model = ladder();
    expect(canHaveChildren(elementById(model, 'sys')!)).toBe(true);
    expect(canHaveChildren(elementById(model, 'con')!)).toBe(true);
    expect(canHaveChildren(elementById(model, 'com')!)).toBe(true);
    expect(canHaveChildren(elementById(model, 'per')!)).toBe(false);
  });
});

describe('model — relacje', () => {
  it('dodaje relacje tylko między istniejącymi elementami', () => {
    const model = ladder();
    const bad = addRelation(model, { from: 'per', to: 'duch' });
    expect(bad.error).toBeTruthy();

    const good = addRelation(model, { from: 'per', to: 'sys', type: 'uses', interaction: 'sync' });
    expect(good.error).toBeNull();
    expect(good.model.relations[0]).toMatchObject({ from: 'per', to: 'sys', type: 'uses' });
  });

  it('patch i remove działają na id', () => {
    let model = addRelation(ladder(), { from: 'per', to: 'sys' }).model;
    model = patchRelation(model, model.relations[0].id, { label: 'HTTP', interaction: 'async' });
    expect(model.relations[0]).toMatchObject({ label: 'HTTP', interaction: 'async' });
    model = removeRelation(model, model.relations[0].id);
    expect(model.relations).toHaveLength(0);
  });

  it('wiele relacji między tymi samymi elementami (różne kanały)', () => {
    let model = ladder();
    model = addRelation(model, { from: 'sys', to: 'con', type: 'uses', label: 'REST' }).model;
    model = addRelation(model, { from: 'sys', to: 'con', type: 'publishes', interaction: 'async', label: 'events' }).model;
    expect(model.relations).toHaveLength(2);
  });
});

describe('model — nawigacja C4', () => {
  const view = (focus: string | null, level: string) => ({ focus_id: focus, level });

  it('drillTarget: z krajobrazu w system → C1 tego systemu', () => {
    const model = ladder();
    expect(drillTarget(model, view(null, 'landscape'), 'sys')).toEqual({ focusId: 'sys', level: 'c1' });
  });

  it('drillTarget: w fokus widoku → jeden poziom niżej', () => {
    const model = ladder();
    expect(drillTarget(model, view('sys', 'c1'), 'sys')).toEqual({ focusId: 'sys', level: 'c2' });
    expect(drillTarget(model, view('con', 'c2'), 'con')).toEqual({ focusId: 'con', level: 'c3' });
    expect(drillTarget(model, view('com', 'c3'), 'com')).toEqual({ focusId: 'com', level: 'c4' });
  });

  it('drillTarget: w element zewnętrzny → jego własny poziom', () => {
    const model = ladder();
    expect(drillTarget(model, view('sys', 'c2'), 'per')).toBeNull(); // człowiek się nie zagłębia
    const con2 = el('con2', 'container', { parent_id: 'sys' });
    const withTwo = { ...model, elements: [...model.elements, con2] };
    expect(drillTarget(withTwo, view('sys', 'c2'), 'con2')).toEqual({ focusId: 'con2', level: 'c3' });
  });

  it('upTarget: powrót do widoku rodzica albo do krajobrazu', () => {
    const model = ladder();
    expect(upTarget(model, view('com', 'c3'))).toEqual({ focusId: 'con', level: 'c3' });
    expect(upTarget(model, view('con', 'c2'))).toEqual({ focusId: 'sys', level: 'c2' });
    expect(upTarget(model, view('sys', 'c1'))).toEqual({ focusId: null, level: 'landscape' });
    expect(upTarget(model, view(null, 'landscape'))).toBeNull();
  });

  it('upTarget: z C2 korzenia systemu wraca do jego kontekstu (C1), nie od razu do krajobrazu', () => {
    const model = ladder();
    expect(upTarget(model, view('sys', 'c2'))).toEqual({ focusId: 'sys', level: 'c1' });
  });

  it('breadcrumbPath: od korzenia do fokusu', () => {
    const model = ladder();
    expect(breadcrumbPath(model, 'met').map((e) => e.id)).toEqual(['sys', 'con', 'com', 'cls', 'met']);
    expect(breadcrumbPath(model, null)).toEqual([]);
  });
});

describe('model — walidacja i wyszukiwanie', () => {
  it('wykrywa sieroty, dubelki id i relacje w próżnię', () => {
    const model: IcePanelModel = {
      format: 1,
      elements: [el('sys', 'software_system', { description: 'x' }), el('osierociony', 'container')],
      relations: [
        {
          id: 'r1',
          from: 'sys',
          to: 'duch',
          type: 'uses',
          label: '',
          description: '',
          technology: '',
          protocol: '',
          interaction: 'sync',
          direction: 'unidirectional',
          dashed: false,
          props: {},
          custom_fields: [],
        },
      ],
    };
    const issues = validateModel(model);
    expect(issues.some((issue) => issue.kind === 'orphan')).toBe(true);
    expect(issues.some((issue) => issue.kind === 'missing_target')).toBe(true);
  });

  it('czysty model nie daje uwag', () => {
    const model = ladder();
    model.elements = model.elements.map((element) =>
      element.kind === 'software_system' || element.kind === 'container'
        ? { ...element, description: 'jest' }
        : element,
    );
    expect(validateModel(model)).toEqual([]);
  });

  it('searchModel szuka po nazwie, technologii i właścicielu', () => {
    const model: IcePanelModel = {
      format: 1,
      elements: [
        el('a', 'container', { name: 'Order Service', technology: 'Node.js', owner: 'zespoł-core' }),
        el('b', 'container', { name: 'PostgreSQL' }),
      ],
      relations: [],
    };
    expect(searchModel(model, 'order')).toHaveLength(1);
    expect(searchModel(model, 'node')).toHaveLength(1);
    expect(searchModel(model, 'core')).toHaveLength(1);
    expect(searchModel(model, '')).toHaveLength(0);
  });

  it('dependencje: wchodzące, wychodzące, osierocone i ścieżka BFS', () => {
    let model = ladder();
    model = addRelation(model, { from: 'per', to: 'sys' }).model;
    model = addRelation(model, { from: 'sys', to: 'con' }).model;
    model = addRelation(model, { from: 'con', to: 'com' }).model;

    expect(dependenciesOf(model, 'sys').map((r) => r.to)).toEqual(['con']);
    expect(dependentsOf(model, 'sys').map((r) => r.from)).toEqual(['per']);
    expect(orphansOf(model).map((e) => e.id).sort()).toEqual(['cls', 'met']);
    expect(communicationPath(model, 'per', 'com')).toEqual(['per', 'sys', 'con', 'com']);
    expect(communicationPath(model, 'com', 'per')).toBeNull();
  });
});

describe('model — normalizacja', () => {
  it('podnosi surowy dokument do formatu 1 i odrzuca śmieci', () => {
    const normalized = normalizeModel({
      format: 1,
      elements: [{ id: 'x', kind: 'container', name: 'X' }],
      relations: [{ id: 'r', from: 'x', to: 'x' }],
    });
    expect(normalized?.elements[0]).toMatchObject({ id: 'x', kind: 'container', parent_id: null });
    expect(normalized?.relations[0]).toMatchObject({ id: 'r', type: 'uses', interaction: 'sync' });

    expect(normalizeModel(null)).toBeNull();
    expect(normalizeModel({ format: 99 })).toBeNull();
    expect(emptyModel()).toEqual({ format: 1, elements: [], relations: [] });
  });
});

describe('model — review regressions', () => {
  it('rejects a kind change that breaks the hierarchy instead of saving it locally', () => {
    const before = ladder();
    const result = patchElement(before, 'sys', { kind: 'component' });

    expect(result.error).toBeTruthy();
    expect(result.model).toBe(before);
  });

  it('does not allow a system to become a child of a person', () => {
    const before = ladder();
    const person = elementById(before, 'per')!;
    const system = elementById(before, 'sys')!;

    expect(canHaveChildren(person)).toBe(false);
    expect(canBeChildOf(before, system, person)).toBe(false);
    expect(addElement(before, { kind: 'software_system', name: 'Niedozwolone', parentId: 'per' }).error).toBeTruthy();
  });

  it('accepts a valid hierarchy regardless of element order in the array', () => {
    const reversed = ladder();
    reversed.elements.reverse();

    expect(structuralModelIssues(reversed)).toEqual([]);
  });
});
