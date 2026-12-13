/**
 * Store okna Architekta: co zostaje człowiekowi, co serwerowi, a co konfliktowi.
 * API jest makiem — testujemy to, co dzieje się w oknie, nie to, co robi baza.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { architectApi } from './architectApi';
import { resetArchitect, useArchitect } from './architectStore';
import { emptyDiagram } from './model';
import { readStoredTheme, THEME_KEY } from './theme';
import type {
  ArchitectDiagram,
  ArchitectDiagramDetail,
  ArchitectMember,
  ArchitectProject,
  ArchitectProjectDoc,
} from '../../api/types';

vi.mock('./architectApi', () => ({
  architectApi: {
    projects: vi.fn(),
    createProject: vi.fn(),
    project: vi.fn(),
    patchProject: vi.fn(),
    removeProject: vi.fn(),
    duplicateProject: vi.fn(),
    setFavorite: vi.fn(),
    shareable: vi.fn(),
    setMember: vi.fn(),
    diagrams: vi.fn(),
    createDiagram: vi.fn(),
    diagram: vi.fn(),
    patchDiagram: vi.fn(),
    removeDiagram: vi.fn(),
    saveDiagram: vi.fn(),
    revisions: vi.fn(),
    restoreRevision: vi.fn(),
    changes: vi.fn(),
    presence: vi.fn(),
    shapes: vi.fn(),
    putShapes: vi.fn(),
  },
}));

const api = vi.mocked(architectApi);

const project = (overrides: Partial<ArchitectProject> = {}): ArchitectProject => ({
  id: 1,
  name: 'Projekt',
  description: '',
  role: 'owner',
  favorite: false,
  archived: false,
  member_count: 1,
  member_names: [],
  diagram_count: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  ...overrides,
});

const diagramMeta = (overrides: Partial<ArchitectDiagram> = {}): ArchitectDiagram => ({
  id: 10,
  project_id: 1,
  name: 'Diagram 1',
  description: '',
  rev: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  updated_by_name: 'ala',
  ...overrides,
});

const doc = (overrides: Partial<ArchitectProjectDoc> = {}): ArchitectProjectDoc => ({
  project: project(),
  diagrams: [diagramMeta()],
  members: [],
  shapes: [],
  watermark: 0,
  ...overrides,
});

const detail = (overrides: Partial<ArchitectDiagramDetail> = {}): ArchitectDiagramDetail => ({
  diagram: diagramMeta(),
  data: emptyDiagram(),
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers();
  resetArchitect();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('store — projekty', () => {
  it('init wczytuje listę projektów', async () => {
    api.projects.mockResolvedValue({ items: [project()] });
    await useArchitect.getState().init();
    expect(useArchitect.getState().projects).toHaveLength(1);
    expect(useArchitect.getState().status).toBe('ready');
  });

  it('błąd init zostawia komunikat, nie pusty ekran bez odpowiedzi', async () => {
    api.projects.mockRejectedValue(new Error('sieć padła'));
    await useArchitect.getState().init();
    expect(useArchitect.getState().status).toBe('error');
    expect(useArchitect.getState().error).toBe('sieć padła');
  });

  it('otwarcie projektu zabiera go od razu w pierwszy diagram', async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);
    const state = useArchitect.getState();
    expect(state.projectId).toBe(1);
    expect(state.diagramId).toBe(10);
    expect(state.data).not.toBeNull();
    expect(state.saveState).toBe('saved');
  });

  it('nowy projekt z szablonem zapisuje szablon jako treść pierwszego diagramu', async () => {
    const templateData = emptyDiagram();
    api.createProject.mockResolvedValue(doc());
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    api.saveDiagram.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });

    await useArchitect.getState().createProject('Mój', 'Opis', 'three-tier');

    // Szablon „three-tier" istnieje — saveDiagram musi dostać jego węzły.
    expect(api.saveDiagram).toHaveBeenCalledTimes(1);
    const saved = api.saveDiagram.mock.calls[0][2];
    expect(saved.nodes.length).toBeGreaterThan(2);
    void templateData;
  });

  it('duplikowanie otwiera kopię', async () => {
    const copy = doc({ project: project({ id: 2, name: 'Kopia' }) });
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    api.duplicateProject.mockResolvedValue(copy);
    api.projects.mockResolvedValue({ items: [] });

    await useArchitect.getState().duplicateProject(1);
    expect(useArchitect.getState().projectId).toBe(2);
  });

  it('ulubione zmienia się w miejscu, na liście i w otwartym projekcie', async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);
    useArchitect.setState({ projects: [project()] });

    api.setFavorite.mockResolvedValue(project({ favorite: true }));
    await useArchitect.getState().toggleFavorite(1);

    expect(useArchitect.getState().projects[0].favorite).toBe(true);
    expect(useArchitect.getState().project?.favorite).toBe(true);
  });
});

describe('store — diagram i zapis', () => {
  beforeEach(async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);
  });

  it('zmiana znakuje diagram jako niezapisany i autozapisuje się po debounce', async () => {
    const data = useArchitect.getState().data!;
    useArchitect.getState().commit({ ...data, nodes: [] });
    expect(useArchitect.getState().saveState).toBe('dirty');

    api.saveDiagram.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });
    await vi.advanceTimersByTimeAsync(1000);

    expect(api.saveDiagram).toHaveBeenCalledTimes(1);
    expect(useArchitect.getState().saveState).toBe('saved');
    expect(useArchitect.getState().baseRev).toBe(2);
  });

  it('undo i redo poruszają danymi i historią', () => {
    const data = useArchitect.getState().data!;
    const first = { ...data, nodes: [] };
    const second = { ...first, layers: [...first.layers, { id: 'l2', name: 'Sieć', visible: true, locked: false }] };

    useArchitect.getState().commit(first);
    useArchitect.getState().commit(second);
    expect(useArchitect.getState().canUndo).toBe(true);

    useArchitect.getState().undo();
    expect(useArchitect.getState().data).toEqual(first);
    expect(useArchitect.getState().canRedo).toBe(true);

    useArchitect.getState().redo();
    expect(useArchitect.getState().data).toEqual(second);
    expect(useArchitect.getState().canUndo).toBe(true);
  });

  it('konflikt wersji zatrzymuje zapis i czeka na decyzję człowieka', async () => {
    api.saveDiagram.mockRejectedValue(new ApiError(409, 'conflict', 'wersja się zmieniła'));
    await useArchitect.getState().saveNow();
    expect(useArchitect.getState().saveState).toBe('conflict');
    expect(useArchitect.getState().conflict).toBe(true);

    // „Wczytaj ich wersję": dane z serwera zastępują lokalne, konflikt gaśnie.
    api.diagram.mockResolvedValue(detail({ diagram: diagramMeta({ rev: 5 }) }));
    await useArchitect.getState().resolveConflict('theirs');
    expect(useArchitect.getState().baseRev).toBe(5);
    expect(useArchitect.getState().conflict).toBe(false);
  });

  it('nadpisanie w konflikcie zapisuje na najnowszej wersji serwera', async () => {
    api.saveDiagram.mockRejectedValueOnce(new ApiError(409, 'conflict', 'konflikt'));
    useArchitect.getState().commit({ ...useArchitect.getState().data! });
    await vi.advanceTimersByTimeAsync(1000);
    expect(useArchitect.getState().saveState).toBe('conflict');

    api.diagram.mockResolvedValue(detail({ diagram: diagramMeta({ rev: 7 }) }));
    api.saveDiagram.mockResolvedValue({ rev: 8, updated_at: '2026-01-05T12:00:00.000Z' });
    await useArchitect.getState().resolveConflict('overwrite');

    expect(api.saveDiagram).toHaveBeenLastCalledWith(1, 10, expect.anything(), 7);
    expect(useArchitect.getState().baseRev).toBe(8);
    expect(useArchitect.getState().conflict).toBe(false);
  });

  it('błąd zapisu zostawia komunikat i stan error', async () => {
    api.saveDiagram.mockRejectedValue(new ApiError(500, 'internal', 'serwer marudzi'));
    await useArchitect.getState().saveNow();
    expect(useArchitect.getState().saveState).toBe('error');
    expect(useArchitect.getState().saveError).toContain('serwer marudzi');
  });
});

describe('store — synchronizacja', () => {
  beforeEach(async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);
  });

  it('świeży diagram z logu nakłada się na czyściutki okno', async () => {
    const remoteData = emptyDiagram();
    api.changes.mockResolvedValue({
      events: [
        {
          seq: 1,
          kind: 'diagram',
          diagram_id: 10,
          diagram: diagramMeta({ rev: 2 }),
          data: remoteData,
          project: null,
          member: null,
          actor_name: 'ola',
          created_at: '2026-01-05T11:00:00.000Z',
        },
      ],
      watermark: 1,
      reset: false,
      project: project(),
      presence: [],
    });

    await useArchitect.getState().poll();
    const state = useArchitect.getState();
    expect(state.data).toBe(remoteData);
    expect(state.baseRev).toBe(2);
    expect(state.watermark).toBe(1);
  });

  it('echo własnego autozapisu nie odznacza edytowanego elementu', async () => {
    const { addNode } = await import('./model');
    const result = addNode(
      useArchitect.getState().data!,
      { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' },
      0,
      0,
    );
    useArchitect.getState().commit(result.data);
    useArchitect.getState().setSelection([result.node.id]);

    api.saveDiagram.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });
    await useArchitect.getState().saveNow();
    expect(useArchitect.getState().saveState).toBe('saved');

    // Serwer loguje każdy zapis — także ten nasz — a polling oddaje go jak
    // zmianę cudzą. Okno ma już tę wersję, więc nic nie wymienia i nie kasuje
    // zaznaczenia: człowiek nadal edytuje ten sam element.
    api.changes.mockResolvedValue({
      events: [
        {
          seq: 1,
          kind: 'diagram',
          diagram_id: 10,
          diagram: diagramMeta({ rev: 2 }),
          data: emptyDiagram(),
          project: null,
          member: null,
          actor_name: 'ala',
          created_at: '2026-01-05T11:00:00.000Z',
        },
      ],
      watermark: 1,
      reset: false,
      project: project(),
      presence: [],
    });
    await useArchitect.getState().poll();

    const state = useArchitect.getState();
    expect(state.selection).toEqual([result.node.id]);
    expect(state.remoteWhileDirty).toBe(false);
    expect(state.data!.nodes).toHaveLength(1);
  });

  it('zastąpienie danych trzyma zaznaczenie żywych elementów, wyrzuca niebyłe', async () => {
    const { addNode } = await import('./model');
    const first = addNode(useArchitect.getState().data!, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 0, 0);
    const second = addNode(first.data, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 200, 0);
    useArchitect.getState().commit(second.data);
    useArchitect.getState().setSelection([first.node.id, second.node.id]);

    // Cudza wersja usunęła drugi węzeł — jego zaznaczenie wypada, pierwszy zostaje.
    useArchitect.getState().replaceData({ ...second.data, nodes: [first.node] });
    expect(useArchitect.getState().selection).toEqual([first.node.id]);
  });

  it('cudza zmiana przy własnych zmianach tylko podnosi alarm', async () => {
    const data = useArchitect.getState().data!;
    useArchitect.getState().commit({ ...data, format: 1 });
    expect(useArchitect.getState().saveState).toBe('dirty');

    api.changes.mockResolvedValue({
      events: [
        {
          seq: 1,
          kind: 'diagram',
          diagram_id: 10,
          diagram: diagramMeta({ rev: 2 }),
          data: emptyDiagram(),
          project: null,
          member: null,
          actor_name: 'ola',
          created_at: '2026-01-05T11:00:00.000Z',
        },
      ],
      watermark: 1,
      reset: false,
      project: project(),
      presence: [],
    });

    await useArchitect.getState().poll();
    expect(useArchitect.getState().remoteWhileDirty).toBe(true);
    // Dane lokalne zostają nienaruszone — człowiek decyduje przy zapisie.
    expect(useArchitect.getState().data!.format).toBe(1);
  });

  it('reset logu oznacza drugie otwarcie projektu', async () => {
    api.changes.mockResolvedValue({
      events: [],
      watermark: 0,
      reset: true,
      project: project({ name: 'Zmieniona nazwa' }),
      presence: [],
    });
    api.project.mockResolvedValue(doc({ project: project({ name: 'Zmieniona nazwa' }) }));

    await useArchitect.getState().poll();
    expect(api.project).toHaveBeenCalled();
    expect(useArchitect.getState().project?.name).toBe('Zmieniona nazwa');
  });

  it('obecność z logu trafia do store', async () => {
    api.changes.mockResolvedValue({
      events: [],
      watermark: 0,
      reset: false,
      project: project(),
      presence: [
        { user_id: 2, username: 'ola', diagram_id: 10, x: 10, y: 20, updated_at: '2026-01-05T11:00:00.000Z' },
      ],
    });
    await useArchitect.getState().poll();
    expect(useArchitect.getState().presence).toHaveLength(1);
  });
});

describe('store — udostępnianie i wersje', () => {
  it('zaproszenie i odwołanie dostępu aktualizują listę ludzi', async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);

    const member: ArchitectMember = { user_id: 2, username: 'ola', permission: 'edit' };
    api.setMember.mockResolvedValue({ project: project({ member_count: 2, member_names: ['ola'] }), members: [member] });
    await useArchitect.getState().invite(2, 'edit');
    expect(useArchitect.getState().members).toEqual([member]);

    api.setMember.mockResolvedValue({ project: project(), members: [] });
    await useArchitect.getState().revoke(2);
    expect(useArchitect.getState().members).toEqual([]);
  });

  it('przywrócenie wersji podmienia dane i zamyka okno', async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    await useArchitect.getState().openProject(1);

    api.restoreRevision.mockResolvedValue({ rev: 4, updated_at: '2026-01-05T12:00:00.000Z' });
    api.revisions.mockResolvedValue({ items: [] });
    useArchitect.setState({ revisionsOpen: true });
    const oldData = useArchitect.getState().data!;
    const restored = emptyDiagram();
    api.diagram.mockResolvedValue(detail({ data: restored }));

    await useArchitect.getState().restoreRevision(3);
    expect(api.restoreRevision).toHaveBeenCalledWith(1, 10, 3);
    expect(useArchitect.getState().data).toBe(restored);
    expect(useArchitect.getState().data).not.toBe(oldData);
    expect(useArchitect.getState().revisionsOpen).toBe(false);
    void oldData;
  });
});
describe('motyw (preferencja localStorage)', () => {
  afterEach(() => {
    localStorage.removeItem(THEME_KEY);
    useArchitect.getState().setTheme('dark');
  });

  it('readStoredTheme przyjmuje znane wartości, śmieci i brak klucza kierują na ciemny', () => {
    localStorage.setItem(THEME_KEY, 'sepia');
    expect(readStoredTheme()).toBe('sepia');
    localStorage.setItem(THEME_KEY, 'light'); // stara wartość wciąż ważna
    expect(readStoredTheme()).toBe('light');
    localStorage.setItem(THEME_KEY, 'fioletowy');
    expect(readStoredTheme()).toBe('dark');
    localStorage.removeItem(THEME_KEY);
    expect(readStoredTheme()).toBe('dark');
  });

  it('setTheme zapisuje motyw w stanie i w localStorage', () => {
    useArchitect.getState().setTheme('blueprint');
    expect(useArchitect.getState().theme).toBe('blueprint');
    expect(localStorage.getItem(THEME_KEY)).toBe('blueprint');
  });
});
