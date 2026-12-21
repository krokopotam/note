/**
 * Store okna IcePanel: co zostaje człowiekowi, co serwerowi, a co konfliktowi.
 * API jest makiem — testujemy to, co dzieje się w oknie, nie to, co robi baza.
 * Szczególnie dokładnie: synchronizacja nazw między widokami (jeden model)
 * i nawigacja find-or-create widoku.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { icepanelApi } from './icepanelApi';
import { resetIcePanel, useIcePanel } from './icepanelStore';
import { emptyModel } from './model';
import type {
  IcePanelElement,
  IcePanelModel,
  IcePanelProject,
  IcePanelProjectDoc,
  IcePanelView,
  IcePanelViewDetail,
} from '../../api/types';

vi.mock('./icepanelApi', () => ({
  icepanelApi: {
    projects: vi.fn(),
    createProject: vi.fn(),
    project: vi.fn(),
    patchProject: vi.fn(),
    removeProject: vi.fn(),
    duplicateProject: vi.fn(),
    setFavorite: vi.fn(),
    shareable: vi.fn(),
    setMember: vi.fn(),
    saveModel: vi.fn(),
    modelRevisions: vi.fn(),
    restoreModelRevision: vi.fn(),
    views: vi.fn(),
    createView: vi.fn(),
    view: vi.fn(),
    patchView: vi.fn(),
    removeView: vi.fn(),
    saveView: vi.fn(),
    viewRevisions: vi.fn(),
    restoreViewRevision: vi.fn(),
    changes: vi.fn(),
  },
}));

const api = vi.mocked(icepanelApi);

const project = (overrides: Partial<IcePanelProject> = {}): IcePanelProject => ({
  id: 1,
  name: 'Projekt',
  description: '',
  role: 'owner',
  favorite: false,
  archived: false,
  member_count: 1,
  member_names: [],
  view_count: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

const viewMeta = (overrides: Partial<IcePanelView> = {}): IcePanelView => ({
  id: 10,
  project_id: 1,
  name: 'Widok 1',
  description: '',
  focus_id: null,
  level: 'c1',
  rev: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  updated_by_name: 'ala',
  ...overrides,
});

const viewData = (overrides: Partial<IcePanelViewDetail['data']> = {}) => ({
  format: 1 as const,
  focus_id: null,
  level: 'c1' as const,
  pinned: [],
  hidden: [],
  layout: {},
  view: { grid: true, snap: true, grid_size: 20 },
  ...overrides,
});

const doc = (overrides: Partial<IcePanelProjectDoc> = {}): IcePanelProjectDoc => ({
  project: project(),
  views: [viewMeta()],
  members: [],
  model: { data: emptyModel(), rev: 1 },
  watermark: 0,
  ...overrides,
});

const detail = (overrides: Partial<IcePanelViewDetail> = {}): IcePanelViewDetail => ({
  view: viewMeta(),
  data: viewData(),
  ...overrides,
});

const element = (id: string, extra: Partial<IcePanelElement> = {}): IcePanelElement => ({
  id,
  kind: 'software_system',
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

const modelWith = (elements: IcePanelElement[]): IcePanelModel => ({
  format: 1,
  elements,
  relations: [],
});

beforeEach(() => {
  vi.useFakeTimers();
  resetIcePanel();
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('store — projekty', () => {
  it('init wczytuje listę projektów', async () => {
    api.projects.mockResolvedValue({ items: [project()] });
    await useIcePanel.getState().init();
    expect(useIcePanel.getState().projects).toHaveLength(1);
    expect(useIcePanel.getState().status).toBe('ready');
  });

  it('otwarcie projektu wnosi model i ostatni widok', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    const state = useIcePanel.getState();
    expect(state.projectId).toBe(1);
    expect(state.model).toEqual(emptyModel());
    expect(state.modelRev).toBe(1);
    expect(state.viewId).toBe(10);
    expect(state.viewSaveState).toBe('saved');
  });

  it('pamięta ostatni widok projektu między sesjami', async () => {
    api.project.mockResolvedValue(
      doc({ views: [viewMeta({ id: 10 }), viewMeta({ id: 11, name: 'Drugi' })] }),
    );
    api.view.mockImplementation(async (_p, id) => detail({ view: viewMeta({ id, name: id === 11 ? 'Drugi' : 'Widok 1' }) }));

    await useIcePanel.getState().openProject(1);
    expect(localStorage.getItem('note-icepanel-last:1')).toBe('10');

    // Człowiek przechodzi na drugi widok — to ma zostać zapamiętane.
    await useIcePanel.getState().openView(11);
    expect(localStorage.getItem('note-icepanel-last:1')).toBe('11');

    // Nowa „sesja": ten sam projekt, otwiera się ostatni widok = 11.
    resetIcePanel();
    api.view.mockImplementation(async (_p, id) => detail({ view: viewMeta({ id, name: id === 11 ? 'Drugi' : 'Widok 1' }) }));
    await useIcePanel.getState().openProject(1);
    expect(api.view).toHaveBeenLastCalledWith(1, 11);
    expect(useIcePanel.getState().viewId).toBe(11);
  });
});

describe('store — model i historia', () => {
  it('commit modelu oznacza go jako brudny i debounced zapisuje', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    api.saveModel.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });
    await useIcePanel.getState().openProject(1);

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Sklep' });
    expect(useIcePanel.getState().modelSaveState).toBe('dirty');
    expect(useIcePanel.getState().model?.elements).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(api.saveModel).toHaveBeenCalledTimes(1);
    expect(useIcePanel.getState().modelSaveState).toBe('saved');
    expect(useIcePanel.getState().modelRev).toBe(2);
  });

  it('undo i redo cofają i przywracają zmiany modelu', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'A' });
    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'B' });
    expect(useIcePanel.getState().model?.elements).toHaveLength(2);
    expect(useIcePanel.getState().canUndo).toBe(true);

    useIcePanel.getState().undo();
    expect(useIcePanel.getState().model?.elements).toHaveLength(1);
    useIcePanel.getState().undo();
    expect(useIcePanel.getState().model?.elements).toHaveLength(0);
    expect(useIcePanel.getState().canRedo).toBe(true);

    useIcePanel.getState().redo();
    expect(useIcePanel.getState().model?.elements).toHaveLength(1);
  });

  it('konflikt zapisu modelu to jawny stan, nie ciche nadpisanie', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    api.saveModel.mockRejectedValue(new ApiError(409, 'conflict', 'ktoś zdążył'));
    await useIcePanel.getState().openProject(1);

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Sklep' });
    await vi.advanceTimersByTimeAsync(1000);

    expect(useIcePanel.getState().modelSaveState).toBe('conflict');
    expect(useIcePanel.getState().modelConflict).toBe(true);
  });

  it('błąd zapisu modelu zostaje w komunikacie', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    api.saveModel.mockRejectedValue(new Error('sieć padła'));
    await useIcePanel.getState().openProject(1);

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Sklep' });
    await vi.advanceTimersByTimeAsync(1000);

    expect(useIcePanel.getState().modelSaveState).toBe('error');
    expect(useIcePanel.getState().modelSaveError).toBe('sieć padła');
  });
});

describe('store — nawigacja C4 (find-or-create widoku)', () => {
  const openWith = async (model: IcePanelModel) => {
    api.project.mockResolvedValue(doc({ model: { data: model, rev: 1 } }));
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
  };

  it('zagłębianie w system otwiera istniejący widok C2 zamiast tworzyć nowy', async () => {
    const model = modelWith([element('sys')]);
    await openWith(model);
    api.view.mockImplementation(async (_p, id) =>
      detail({ view: viewMeta({ id, focus_id: id === 11 ? 'sys' : null, level: id === 11 ? 'c2' : 'c1' }) }),
    );
    // Lista widoków projektu z otwarcia + istniejący widok C2 fokusu sys.
    useIcePanel.setState({ views: [viewMeta(), viewMeta({ id: 11, focus_id: 'sys', level: 'c2' })] });

    await useIcePanel.getState().drillInto('sys');
    expect(api.createView).not.toHaveBeenCalled();
    expect(useIcePanel.getState().viewId).toBe(11);
  });

  it('zagłębianie w element bez widoku tworzy go z fokusem i poziomem', async () => {
    const model = modelWith([element('sys'), element('con', { kind: 'container', parent_id: 'sys' })]);
    await openWith(model);
    api.createView.mockResolvedValue(
      detail({ view: viewMeta({ id: 12, name: 'con — Komponenty (C3)', focus_id: 'con', level: 'c3' }) }),
    );
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 12, focus_id: 'con', level: 'c3' }) }));

    await useIcePanel.getState().drillInto('con');
    expect(api.createView).toHaveBeenCalledWith(1, {
      name: 'con — Komponenty (C3)',
      focus_id: 'con',
      level: 'c3',
    }, true);
    expect(useIcePanel.getState().viewId).toBe(12);
  });

  it('powrót o poziom prowadzi do widoku rodzica fokusu', async () => {
    const model = modelWith([element('sys'), element('con', { kind: 'container', parent_id: 'sys' })]);
    await openWith(model);
    useIcePanel.setState({ view: viewMeta({ id: 12, focus_id: 'con', level: 'c3' }) });
    api.createView.mockResolvedValue(detail({ view: viewMeta({ id: 13, focus_id: 'sys', level: 'c2' }) }));
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 13, focus_id: 'sys', level: 'c2' }) }));

    await useIcePanel.getState().goUp();
    expect(api.createView).toHaveBeenCalledWith(1, { name: 'sys — Kontenery (C2)', focus_id: 'sys', level: 'c2' }, true);
    expect(api.view).toHaveBeenLastCalledWith(1, 13);
  });

  it('powrót z C2 korzenia systemu prowadzi do jego kontekstu (C1)', async () => {
    const model = modelWith([element('sys')]);
    await openWith(model);
    useIcePanel.setState({ view: viewMeta({ id: 12, focus_id: 'sys', level: 'c2' }) });
    api.createView.mockResolvedValue(detail({ view: viewMeta({ id: 13, focus_id: 'sys', level: 'c1' }) }));
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 13, focus_id: 'sys', level: 'c1' }) }));

    await useIcePanel.getState().goUp();
    expect(api.createView).toHaveBeenCalledWith(1, { name: 'sys — Kontekst (C1)', focus_id: 'sys', level: 'c1' }, true);
  });

  it('goBack wraca po stosie i nie zalega nim po powrocie', async () => {
    await openWith(modelWith([element('sys')]));
    api.view.mockResolvedValue(detail());

    // Po otwarciu projektu jesteśmy w widoku 10, stos jest pusty.
    expect(useIcePanel.getState().viewId).toBe(10);
    expect(useIcePanel.getState().navStack).toEqual([]);

    await useIcePanel.getState().openView(11);
    expect(useIcePanel.getState().navStack).toEqual([10]);

    await useIcePanel.getState().goBack();
    expect(useIcePanel.getState().viewId).toBe(10);
    expect(useIcePanel.getState().navStack).toEqual([]);
  });

  it('okruszek korzenia otwiera jego kontekst (C1)', async () => {
    const model = modelWith([element('sys'), element('con', { kind: 'container', parent_id: 'sys' })]);
    await openWith(model);
    api.createView.mockResolvedValue(
      detail({ view: viewMeta({ id: 14, focus_id: 'sys', level: 'c1' }) }),
    );
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 14, focus_id: 'sys', level: 'c1' }) }));

    await useIcePanel.getState().openBreadcrumb('sys');
    expect(api.createView).toHaveBeenCalledWith(1, {
      name: 'sys — Kontekst (C1)',
      focus_id: 'sys',
      level: 'c1',
    }, true);
  });

  it('okruszek kontenera rodzi widok jego wnętrza (C3)', async () => {
    const model = modelWith([element('sys'), element('con', { kind: 'container', parent_id: 'sys' })]);
    await openWith(model);
    api.createView.mockResolvedValue(
      detail({ view: viewMeta({ id: 15, focus_id: 'con', level: 'c3' }) }),
    );
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 15, focus_id: 'con', level: 'c3' }) }));

    await useIcePanel.getState().openBreadcrumb('con');
    expect(api.createView).toHaveBeenCalledWith(1, {
      name: 'con — Komponenty (C3)',
      focus_id: 'con',
      level: 'c3',
    }, true);
  });
});

describe('store — synchronizacja', () => {
  it('cudza zmiana modelu nakłada się na czystą kopię roboczą', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);

    const remote = modelWith([element('sys', { name: 'Cudzy sklep' })]);
    api.changes.mockResolvedValue({
      events: [{ seq: 5, kind: 'model', view_id: null, model: remote, model_rev: 4, view: null, data: null, project: null, member: null, actor_name: 'ola', created_at: '2026-01-05T12:00:00.000Z' }],
      watermark: 5,
      reset: false,
      project: project(),
    });

    await useIcePanel.getState().poll();
    expect(useIcePanel.getState().model?.elements[0].name).toBe('Cudzy sklep');
    expect(useIcePanel.getState().modelRev).toBe(4);
    expect(useIcePanel.getState().watermark).toBe(5);
  });

  it('cudzej zmiany modelu nie nakładamy na brudną kopię roboczą', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Moja praca' });
    expect(useIcePanel.getState().modelSaveState).toBe('dirty');

    api.changes.mockResolvedValue({
      events: [{ seq: 5, kind: 'model', view_id: null, model: modelWith([element('sys', { name: 'Cudzy' })]), model_rev: 4, view: null, data: null, project: null, member: null, actor_name: 'ola', created_at: 'x' }],
      watermark: 5,
      reset: false,
      project: project(),
    });
    await useIcePanel.getState().poll();

    expect(useIcePanel.getState().model?.elements[0].name).toBe('Moja praca');
    expect(useIcePanel.getState().modelSaveState).toBe('conflict');
    expect(useIcePanel.getState().watermark).toBe(0);
  });

  it('keeps the cursor for an event during save and retries it afterwards', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    const remote = modelWith([element('sys', { name: 'Cudzy' })]);
    api.changes.mockResolvedValue({
      events: [{ seq: 5, kind: 'model', view_id: null, model: remote, model_rev: 4, view: null, data: null, project: null, member: null, actor_name: 'ola', created_at: 'x' }],
      watermark: 5,
      reset: false,
      project: project(),
    });
    useIcePanel.setState({ modelSaveState: 'saving' });

    await useIcePanel.getState().poll();
    expect(useIcePanel.getState().watermark).toBe(0);

    useIcePanel.setState({ model: remote, modelRev: 4, modelSaveState: 'saved' });
    await useIcePanel.getState().poll();
    expect(useIcePanel.getState().watermark).toBe(5);
  });

  it('reset logu przeładowuje projekt od nowa',  async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);

    api.changes.mockResolvedValue({ events: [], watermark: 9, reset: true, project: project({ name: 'Zmieniona nazwa' }) });
    await useIcePanel.getState().poll();
    expect(useIcePanel.getState().project?.name).toBe('Zmieniona nazwa');
  });

  it('błąd pollingu nie wywala okna', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    api.changes.mockRejectedValue(new Error('500'));
    await expect(useIcePanel.getState().poll()).resolves.toBeUndefined();
  });
});

describe('store — udostępnianie i wersje', () => {
  it('openShare wczytuje konta do zaproszenia', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    api.shareable.mockResolvedValue({ items: [{ id: 2, username: 'ola' }] });

    await useIcePanel.getState().openShare();
    expect(useIcePanel.getState().people).toEqual([{ id: 2, username: 'ola' }]);
    expect(useIcePanel.getState().shareOpen).toBe(true);
  });

  it('historia wersji modelu i przywrócenie', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    api.modelRevisions.mockResolvedValue({
      items: [{ id: 3, rev: 1, size: 120, saved_by_name: 'ala', created_at: 'x' }],
    });
    api.restoreModelRevision.mockResolvedValue({ rev: 3, updated_at: 'y' });
    api.project.mockResolvedValue(
      doc({ model: { data: modelWith([element('sys', { name: 'Przywrócony' })]), rev: 3 } }),
    );

    await useIcePanel.getState().openRevisions('model');
    expect(useIcePanel.getState().revisions).toHaveLength(1);

    await useIcePanel.getState().restoreRevision(3);
    expect(useIcePanel.getState().model?.elements[0].name).toBe('Przywrócony');
    expect(useIcePanel.getState().revisionsOpen).toBe(false);
    expect(api.restoreModelRevision).toHaveBeenCalledWith(1, 3, 1);
  });
});

describe('store — review regressions', () => {
  it('fetches a large model when the change event has no inline data', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    const remote = modelWith([element('sys', { name: 'Duży model' })]);
    api.changes.mockResolvedValue({
      events: [{ seq: 5, kind: 'model', view_id: null, model: null, model_rev: 4, view: null, data: null, project: null, member: null, actor_name: 'ola', created_at: 'x' }],
      watermark: 5,
      reset: false,
      project: project(),
    });
    api.project.mockResolvedValue(doc({ model: { data: remote, rev: 4 }, watermark: 5 }));

    await useIcePanel.getState().poll();

    expect(useIcePanel.getState().model?.elements[0].name).toBe('Duży model');
    expect(useIcePanel.getState().modelRev).toBe(4);
    expect(api.project).toHaveBeenLastCalledWith(1);
  });

  it('keeps every view update from a single changes batch', async () => {
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    api.changes.mockResolvedValue({
      events: [
        { seq: 5, kind: 'view', view_id: 10, model: null, model_rev: null, view: viewMeta({ id: 10, name: 'Pierwszy', rev: 2 }), data: viewData(), project: null, member: null, actor_name: 'ola', created_at: 'x' },
        { seq: 6, kind: 'view', view_id: 11, model: null, model_rev: null, view: viewMeta({ id: 11, name: 'Drugi', rev: 2 }), data: viewData(), project: null, member: null, actor_name: 'ola', created_at: 'x' },
      ],
      watermark: 6,
      reset: false,
      project: project(),
    });

    await useIcePanel.getState().poll();

    expect(useIcePanel.getState().views.map((view) => view.name)).toEqual(
      expect.arrayContaining(['Pierwszy', 'Drugi']),
    );
  });

  it('ignores a save response after discarding the previously open project', async () => {
    let resolveFirst!: (value: { rev: number; updated_at: string }) => void;
    api.saveModel.mockReturnValue(new Promise((resolve) => {
      resolveFirst = resolve;
    }));
    api.project.mockImplementation(async (id) =>
      id === 1
        ? doc()
        : doc({
            project: project({ id: 2 }),
            views: [viewMeta({ id: 20, project_id: 2 })],
            model: { data: modelWith([element('b')]), rev: 7 },
          }),
    );
    api.view.mockImplementation(async (projectId, id) =>
      detail({ view: viewMeta({ id, project_id: projectId }), data: viewData() }),
    );
    await useIcePanel.getState().openProject(1);

    const saving = useIcePanel.getState().saveModelNow();
    await useIcePanel.getState().closeProject({ discard: true });
    await useIcePanel.getState().openProject(2);
    resolveFirst({ rev: 99, updated_at: '2026-01-05T12:00:00.000Z' });
    await saving;

    const state = useIcePanel.getState();
    expect(state.projectId).toBe(2);
    expect(state.project?.id).toBe(2);
    expect(state.modelRev).toBe(7);
    expect(state.modelSaveState).toBe('saved');
  });

  it('queues newer edits with the refreshed revision after an in-flight save', async () => {
    let resolveFirst!: (value: { rev: number; updated_at: string }) => void;
    api.saveModel
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ rev: 3, updated_at: '2026-01-05T12:01:00.000Z' });
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);

    const saving = useIcePanel.getState().saveModelNow();
    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Nowsza edycja' });
    resolveFirst({ rev: 2, updated_at: '2026-01-05T12:00:00.000Z' });
    await saving;
    await vi.advanceTimersByTimeAsync(0);

    expect(api.saveModel).toHaveBeenCalledTimes(2);
    expect(api.saveModel.mock.calls[1][2]).toBe(2);
    expect(useIcePanel.getState().modelRev).toBe(3);
    expect(useIcePanel.getState().modelSaveState).toBe('saved');
    expect(useIcePanel.getState().model?.elements[0].name).toBe('Nowsza edycja');
  });

  it('flushes the current view before opening another view', async () => {
    let resolveSave!: (value: { rev: number; updated_at: string }) => void;
    api.saveView.mockReturnValue(new Promise((resolve) => {
      resolveSave = resolve;
    }));
    api.project.mockResolvedValue(doc());
    api.view.mockImplementation(async (projectId, id) =>
      detail({ view: viewMeta({ id, project_id: projectId }), data: viewData() }),
    );
    await useIcePanel.getState().openProject(1);
    useIcePanel.getState().commitView({ ...viewData(), layout: { a: { x: 10, y: 20 } } });

    const opening = useIcePanel.getState().openView(11);
    resolveSave({ rev: 2, updated_at: '2026-01-05T12:00:00.000Z' });
    await opening;

    expect(api.saveView).toHaveBeenCalledTimes(1);
    expect(api.saveView.mock.calls[0][3]).toBe(1);
    expect(useIcePanel.getState().viewId).toBe(11);
  });

  it('lets read-only users open existing views and explains missing ones', async () => {
    api.project.mockResolvedValue(
      doc({
        project: project({ role: 'read' }),
        views: [viewMeta({ id: 10, focus_id: 'sys', level: 'c2' })],
      }),
    );
    api.view.mockImplementation(async (projectId, id) =>
      detail({
        view: viewMeta({ id, project_id: projectId, focus_id: 'sys', level: 'c2' }),
        data: viewData({ focus_id: 'sys', level: 'c2' }),
      }),
    );
    await useIcePanel.getState().openProject(1);

    await useIcePanel.getState().openViewFor('sys', 'c3', 'Brak widoku');
    expect(useIcePanel.getState().navigationError).toContain('nie istnieje');
    expect(api.createView).not.toHaveBeenCalled();

    await useIcePanel.getState().openViewFor('sys', 'c2', 'Istniejący widok');
    expect(useIcePanel.getState().viewId).toBe(10);
    expect(useIcePanel.getState().navigationError).toBeNull();
  });

  it('does not mutate or save a read-only project from store actions', async () => {
    api.project.mockResolvedValue(doc({ project: project({ role: 'read' }) }));
    api.view.mockResolvedValue(detail());
    await useIcePanel.getState().openProject(1);
    const before = useIcePanel.getState().model;

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Niedozwolone' });
    await useIcePanel.getState().saveModelNow();
    useIcePanel.getState().undo();

    expect(useIcePanel.getState().model).toBe(before);
    expect(api.saveModel).not.toHaveBeenCalled();
  });
});
