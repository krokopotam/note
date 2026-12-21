/**
 * Widok = funkcja modelu: te same reguły, które decydują, co człowiek widzi
 * na diagramu — dzieci fokusu, sąsiedzi zewnętrzni, przypięcia, ukrycia.
 */
import { describe, expect, it } from 'vitest';
import { autoLayout, boundaryBounds, contentBounds, deriveView, nodeSize } from './derive';
import type { IcePanelElement, IcePanelModel, IcePanelViewData } from '../../api/types';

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

const rel = (from: string, to: string, extra: Partial<import('../../api/types').IcePanelRelation> = {}) => ({
  id: `${from}->${to}`,
  from,
  to,
  type: 'uses' as const,
  label: '',
  description: '',
  technology: '',
  protocol: '',
  interaction: 'sync' as const,
  direction: 'unidirectional' as const,
  dashed: false,
  props: {},
  custom_fields: [],
  ...extra,
});

const viewData = (extra: Partial<IcePanelViewData> = {}): IcePanelViewData => ({
  format: 1,
  focus_id: null,
  level: 'c1',
  pinned: [],
  hidden: [],
  layout: {},
  view: { grid: true, snap: true, grid_size: 20 },
  ...extra,
});

/** Pełny model testowy: system, ludzie, zewnętrzny system, kontenery, komponenty. */
function fixture(): IcePanelModel {
  return {
    format: 1,
    elements: [
      el('sys', 'software_system', { description: 'opis' }),
      el('per', 'person'),
      el('ext', 'external_system'),
      el('web', 'container', { parent_id: 'sys' }),
      el('api', 'container', { parent_id: 'sys' }),
      el('other_con', 'container', { parent_id: 'other_sys' }),
      el('other_sys', 'software_system', { description: 'opis' }),
      el('ctrl', 'component', { parent_id: 'api' }),
      el('repo', 'component', { parent_id: 'api' }),
    ],
    relations: [
      rel('per', 'sys'),
      rel('sys', 'ext'),
      rel('web', 'api'),
      rel('api', 'other_con'),
      rel('ctrl', 'repo'),
    ],
  };
}

const ids = (model: IcePanelModel, focus: string | null, level: string, extra: Partial<IcePanelViewData> = {}) =>
  deriveView(model, { focus_id: focus, level }, viewData(extra)).nodes.map((node) => node.element.id).sort();

describe('derive — krajobraz', () => {
  it('bez fokusu pokazuje systemy i ludzi najwyższego poziomu', () => {
    const model = fixture();
    const shown = ids(model, null, 'landscape');
    expect(shown).toEqual(['ext', 'other_sys', 'per', 'sys']);
  });
});

describe('derive — poziomy C4', () => {
  it('C1 fokusu: system + sąsiedzi poziomu ≤ 1, bez kontenerów', () => {
    const shown = ids(fixture(), 'sys', 'c1');
    expect(shown).toEqual(['ext', 'per', 'sys']);
  });

  it('C2 fokusu: kontenery systemu + sąsiedzi zewnętrzni (poziom ≤ 1)', () => {
    const shown = ids(fixture(), 'sys', 'c2');
    // other_con jest komponentem... nie, kontenerem CUDÉGO systemu — nie wchodzi (cap=1).
    expect(shown).toEqual(['api', 'ext', 'per', 'sys', 'web']);
  });

  it('C3 fokusu: komponenty kontenera + bezpośredni sąsiedzi (cap=2)', () => {
    const shown = ids(fixture(), 'api', 'c3');
    // ctrl, repo to dzieci fokusu; web woła api, a api woła other_con —
    // oba są bezpośrednimi sąsiadami. per/ext/sys nie mają relacji do
    // fokusu ani jego dzieci, więc C3 nie brodzi w cudzym kontekście.
    expect(shown).toEqual(['api', 'ctrl', 'other_con', 'repo', 'web']);
  });

  it('C4 fokusu: kod komponentu + kontener, który go zawiera (cap=3)', () => {
    const model: IcePanelModel = {
      format: 1,
      elements: [
        el('sys', 'software_system', { description: 'x' }),
        el('con', 'container', { parent_id: 'sys' }),
        el('cmp', 'component', { parent_id: 'con' }),
        el('cls', 'class', { parent_id: 'cmp' }),
        el('met', 'method', { parent_id: 'cls' }),
      ],
      relations: [rel('cmp', 'cls'), rel('con', 'cmp')],
    };
    // cls to dziecko fokusu; con jest bezpośrednio powiązany z fokusem.
    // met (wnuk) i sys (drugi rząd sąsiedztwa) zostają poza C4.
    const shown = ids(model, 'cmp', 'c4');
    expect(shown).toEqual(['cls', 'cmp', 'con']);
  });

  it('widok z zagubionym fokusem raportuje focusMissing zamiast się wywracać', () => {
    const derived = deriveView(fixture(), { focus_id: 'duch', level: 'c2' }, viewData());
    expect(derived.focusMissing).toBe(true);
    expect(derived.nodes).toHaveLength(0);
  });
});

describe('derive — zagnieżdżone typy grupujące (kafka/dd/węzeł z produkcji)', () => {
  function nested(): IcePanelModel {
    return {
      format: 1,
      elements: [
        el('sys', 'software_system'),
        el('kafka', 'container', { parent_id: 'sys' }),
        el('dd', 'container', { parent_id: 'kafka' }),
        el('wez', 'deployment_node', { parent_id: 'dd' }),
        el('cmp', 'component', { parent_id: 'dd' }),
        el('node_sys', 'deployment_node', { parent_id: 'sys' }),
      ],
      relations: [rel('dd', 'kafka'), rel('wez', 'dd')],
    };
  }

  it('kontener w kontenerze widać u rodzica na C3 (dd w widoku Kafka)', () => {
    expect(ids(nested(), 'kafka', 'c3')).toContain('dd');
  });

  it('węzeł w kontenerze widać u rodzica na C3 (Węzeł w widoku dd)', () => {
    const shown = ids(nested(), 'dd', 'c3');
    expect(shown).toContain('wez');
    expect(shown).toContain('cmp');
  });

  it('relacja dd→Kafka widać w widoku Kafka — oba końce w widoku', () => {
    const edges = deriveView(nested(), { focus_id: 'kafka', level: 'c3' }, viewData()).edges.map((e) => e.relation.id);
    expect(edges).toContain('dd->kafka');
  });

  it('wnuki fokusa (wez w widoku Kafka) nie wchodzą — strzeże ich przodek fokusu', () => {
    expect(ids(nested(), 'kafka', 'c3')).not.toContain('wez');
  });

  it('węzeł wprost na systemie zostaje poza C2 — należy do widoku wdrożenia', () => {
    expect(ids(nested(), 'sys', 'c2')).not.toContain('node_sys');
  });
});

describe('derive — relacje i przypięcia', () => {
  it('relacja widoczna tylko, gdy oba końce są w widoku', () => {
    const model = fixture();
    // C1 fokusu sys: per→sys i sys→ext widoczne; web→api nie (kontenery ukryte).
    const edges = deriveView(model, { focus_id: 'sys', level: 'c1' }, viewData()).edges.map((e) => e.relation.id);
    expect(edges).toEqual(['per->sys', 'sys->ext']);
  });

  it('przypięty element dołącza się do widoku obok reguł', () => {
    const model = fixture();
    const shown = ids(model, 'sys', 'c1', { pinned: ['ctrl'] });
    expect(shown).toContain('ctrl');
  });

  it('ukryty element wypada z widoku nawet jako dziecko fokusu', () => {
    const model = fixture();
    const shown = ids(model, 'sys', 'c2', { hidden: ['web'] });
    expect(shown).not.toContain('web');
    expect(shown).toContain('api');
  });

  it('ukrycie obu końców relacji chowa ją', () => {
    const model = fixture();
    const derived = deriveView(model, { focus_id: 'sys', level: 'c2' }, viewData({ hidden: ['per'] }));
    expect(derived.edges.map((e) => e.relation.id)).not.toContain('per->sys');
  });
});

describe('derive — deployment scope', () => {
  it('does not leak deployment nodes or containers from another focus', () => {
    const model: IcePanelModel = {
      format: 1,
      elements: [
        el('sys-a', 'software_system'),
        el('node-a', 'deployment_node', { parent_id: 'sys-a' }),
        el('con-a', 'container', { parent_id: 'sys-a' }),
        el('sys-b', 'software_system'),
        el('node-b', 'deployment_node', { parent_id: 'sys-b' }),
        el('con-b', 'container', { parent_id: 'sys-b' }),
      ],
      relations: [],
    };

    expect(ids(model, 'sys-a', 'deployment')).toEqual(['con-a', 'node-a', 'sys-a']);
  });
});

describe('derive — układ', () => {
  it('pozycje z layoutu widoku wygrywają nad automatycznym rozmieszczeniem', () => {
    const model = fixture();
    const derived = deriveView(
      model,
      { focus_id: 'sys', level: 'c2' },
      viewData({ layout: { web: { x: 111, y: 222 } } }),
    );
    const web = derived.nodes.find((node) => node.element.id === 'web');
    expect(web).toMatchObject({ x: 111, y: 222 });
  });

  it('autoLayout rozkłada fokus, dzieci i sąsiadów deterministycznie', () => {
    const model = fixture();
    const derived = deriveView(model, { focus_id: 'sys', level: 'c2' }, viewData());
    const first = autoLayout(derived.nodes);
    const second = autoLayout(derived.nodes);
    expect([...first.entries()]).toEqual([...second.entries()]);
    const focus = derived.nodes.find((node) => node.isFocus);
    expect(focus).toBeTruthy();
    expect(first.get('sys')).toEqual({ x: 520, y: 60 });
  });

  it('boundaryBounds obejmuje dzieci z zapasem, pusty fokus ma rozmiar domyślny', () => {
    const model = fixture();
    const derived = deriveView(model, { focus_id: 'sys', level: 'c2' }, viewData());
    const bounds = boundaryBounds(derived.nodes);
    expect(bounds).toBeTruthy();
    const kids = derived.nodes.filter((node) => node.element.parent_id === 'sys');
    for (const kid of kids) {
      const size = nodeSize(kid.element);
      expect(bounds!.x).toBeLessThanOrEqual(kid.x);
      expect(bounds!.x + bounds!.w).toBeGreaterThanOrEqual(kid.x + size.w);
    }

    const empty = deriveView(fixture(), { focus_id: 'ext', level: 'c2' }, viewData());
    const emptyBounds = boundaryBounds(empty.nodes);
    expect(emptyBounds).toMatchObject({ w: 460, h: 300 });
  });

  it('contentBounds zwraca null dla pustego widoku', () => {
    expect(contentBounds([])).toBeNull();
  });
});
