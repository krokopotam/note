import { create } from 'zustand';
import {
  ARCHITECT_DESCRIPTION_MAX,
  ARCHITECT_NAME_MAX,
  ARCHITECT_POLL_MS,
  ARCHITECT_PRESENCE_PING_MS,
  ARCHITECT_PUSH_DEBOUNCE_MS,
} from '@note/shared/manifest';
import { ApiError } from '../../api/client';
import { architectApi } from './architectApi';
import { clipboardReset } from './clipboard';
import { History } from './history';
import { clone, normalizeData } from './model';
import { templateById } from './templates';
import type {
  ArchitectCustomShape,
  ArchitectDiagram,
  ArchitectDiagramData,
  ArchitectMember,
  ArchitectPresence,
  ArchitectProject,
} from '../../api/types';

/**
 * Okno Architekta: lista projektów, otwarty projekt, otwarty diagram, historia
 * i to, co czeka na wysłanie.
 *
 * Trzy rzeczy warte nazwania, bo z nich wynika cała reszta:
 *
 * **Store nie trzyma zegarów.** Komponent decyduje, kiedy pytać o zmiany
 * (`poll`) i kiedy wysłać puls obecności — zamknięcie okna zatrzymuje ruch
 * bez wiedzy store'u. Jedyny timer na zewnątrz to debounce zapisu: klawisz
 * nie może kosztować żądania.
 *
 * **`data` to kopia robocza.** Zmiany lecą przez `commit` (historia + status
 * + autosave), a cudza zmiana z logu nakłada się na nią tylko, kiedy lokalnie
 * nie ma nic niewysłanego — inaczej poll ukradłby człowiekowi niedokończoną
 * pracę. Konflikt (ktoś zapisał na tej samej wersji) jest jawnym stanem
 * `conflict`, a nie cichym nadpisaniem.
 *
 * **Szkic w localStorage to sieć bezpieczeństwa, nie magazyn.** Projekty żyją
 * na serwerze; szkic chroni tylko przed awarią karty między dwoma zapisami i
 * przywraca się po potwierdzeniu człowieka.
 */

export type Tool = 'select' | 'pan' | 'connect';
export type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

const DRAFT_KEY = (projectId: number, diagramId: number) => `note-architect-draft:${projectId}:${diagramId}`;
const THEME_KEY = 'note-architect-theme';

function readTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Szkic to przywilej, nie obowiązek: brak localStorage (tryb prywatny, testy) nie może wywrócić zapisu. */
function removeDraft(projectId: number, diagramId: number): void {
  try {
    localStorage.removeItem(DRAFT_KEY(projectId, diagramId));
  } catch {
    // nic — szkic i tak zniknie przy najbliższym zapisie
  }
}

interface DraftState {
  savedAt: string;
  data: ArchitectDiagramData;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let draftTimer: ReturnType<typeof setTimeout> | null = null;
let lastPresence = 0;

const history = new History<ArchitectDiagramData>(80);

interface ArchitectStore {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;

  projects: ArchitectProject[];
  listLoaded: boolean;
  query: string;
  sort: string;
  filter: string;

  projectId: number | null;
  project: ArchitectProject | null;
  diagrams: ArchitectDiagram[];
  members: ArchitectMember[];
  shapes: ArchitectCustomShape[];
  people: Array<{ id: number; username: string }>;
  watermark: number;

  diagramId: number | null;
  diagram: ArchitectDiagram | null;
  data: ArchitectDiagramData | null;
  baseRev: number;
  saveState: SaveState;
  saveError: string | null;
  /** Ktoś zapisał na tej samej wersji — okno proponuje wybór człowiekowi. */
  conflict: boolean;
  /** Cudza zmiana dotarła, gdy okno miało zmiany niewysłane. */
  remoteWhileDirty: boolean;
  draft: DraftState | null;

  selection: string[];
  edgeSelection: string[];
  tool: Tool;
  viewport: { x: number; y: number; zoom: number };
  canUndo: boolean;
  canRedo: boolean;

  presence: ArchitectPresence[];
  /** Kursor w układzie diagramu — puls jedzie z nim, ale tylko przy ruchu. */
  cursor: { x: number; y: number } | null;
  /** Rozmiar płótna w px — biblioteka kładzie nowe elementy na jego środku. */
  canvasSize: { width: number; height: number };
  setCanvasSize: (size: { width: number; height: number }) => void;
  /** Motyw płótna (dark/light) — preferencja jednej osoby, żyje w localStorage. */
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  /** Licznik próśb o dopasowanie widoku — Canvas nasłuchuje i centruje zawartość. */
  fitViewToken: number;
  requestFitView: () => void;

  shareOpen: boolean;
  revisionsOpen: boolean;
  exportOpen: boolean;
  settingsOpen: boolean;
  newProjectOpen: boolean;
  revisions: Array<{ id: number; rev: number; size: number; saved_by_name: string | null; created_at: string }>;

  init: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  setQuery: (query: string) => void;
  setSort: (sort: string) => void;
  setFilter: (filter: string) => void;

  openProject: (id: number) => Promise<void>;
  closeProject: () => void;
  createProject: (name: string, description: string, templateId?: string) => Promise<void>;
  removeProject: (id: number) => Promise<void>;
  duplicateProject: (id: number) => Promise<void>;
  toggleFavorite: (id: number) => Promise<void>;
  patchProject: (patch: { name?: string; description?: string; archived?: boolean }) => Promise<void>;

  openDiagram: (id: number) => Promise<void>;
  createDiagram: (name: string, description: string, templateId?: string) => Promise<void>;
  renameDiagram: (id: number, name: string) => Promise<void>;
  removeDiagram: (id: number) => Promise<void>;

  commit: (next: ArchitectDiagramData, options?: { history?: boolean }) => void;
  replaceData: (next: ArchitectDiagramData) => void;
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
  resolveConflict: (choice: 'overwrite' | 'theirs') => Promise<void>;
  poll: () => Promise<void>;
  pingPresence: () => Promise<void>;
  setCursor: (cursor: { x: number; y: number } | null) => void;

  setSelection: (ids: string[]) => void;
  toggleSelected: (id: string) => void;
  clearSelection: () => void;
  setEdgeSelection: (ids: string[]) => void;
  setTool: (tool: Tool) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;

  openShare: () => Promise<void>;
  closeShare: () => void;
  invite: (userId: number, permission: 'read' | 'edit') => Promise<void>;
  revoke: (userId: number) => Promise<void>;

  openRevisions: () => Promise<void>;
  closeRevisions: () => void;
  restoreRevision: (revisionId: number) => Promise<void>;

  setExportOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setNewProjectOpen: (open: boolean) => void;

  saveShapes: (shapes: ArchitectCustomShape[]) => Promise<void>;
  discardDraft: () => void;
  recoverDraft: () => void;
}

export const useArchitect = create<ArchitectStore>((set, get) => ({
  status: 'idle',
  error: null,

  projects: [],
  listLoaded: false,
  query: '',
  sort: 'updated_desc',
  filter: 'active',

  projectId: null,
  project: null,
  diagrams: [],
  members: [],
  shapes: [],
  people: [],
  watermark: 0,

  diagramId: null,
  diagram: null,
  data: null,
  baseRev: 0,
  saveState: 'saved',
  saveError: null,
  conflict: false,
  remoteWhileDirty: false,
  draft: null,

  selection: [],
  edgeSelection: [],
  tool: 'select',
  viewport: { x: 0, y: 0, zoom: 1 },
  canUndo: false,
  canRedo: false,

  presence: [],
  cursor: null,
  canvasSize: { width: 800, height: 600 },
  setCanvasSize(canvasSize) {
    set({ canvasSize });
  },
  theme: readTheme(),
  fitViewToken: 0,
  requestFitView() {
    set({ fitViewToken: get().fitViewToken + 1 });
  },
  setTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Motyw to przywilej, nie transakcja.
    }
    set({ theme });
  },

  shareOpen: false,
  revisionsOpen: false,
  exportOpen: false,
  settingsOpen: false,
  newProjectOpen: false,
  revisions: [],

  async init() {
    if (get().status === 'loading') return;
    set({ status: 'loading', error: null });
    try {
      await get().refreshProjects();
      set({ status: 'ready' });
    } catch (error) {
      set({ status: 'error', error: messageOf(error) });
    }
  },

  async refreshProjects() {
    const { query, sort, filter } = get();
    const page = await architectApi.projects({ q: query, sort, filter });
    set({ projects: page.items, listLoaded: true });
  },

  setQuery(query) {
    set({ query });
    void get().refreshProjects().catch(() => {});
  },
  setSort(sort) {
    set({ sort });
    void get().refreshProjects().catch(() => {});
  },
  setFilter(filter) {
    set({ filter });
    void get().refreshProjects().catch(() => {});
  },

  async openProject(id) {
    const doc = await architectApi.project(id);
    history.clear();
    set({
      projectId: id,
      project: doc.project,
      diagrams: doc.diagrams,
      members: doc.members,
      shapes: doc.shapes,
      watermark: doc.watermark,
      diagramId: null,
      diagram: null,
      data: null,
      selection: [],
      edgeSelection: [],
      saveState: 'saved',
      conflict: false,
      remoteWhileDirty: false,
      draft: null,
      canUndo: false,
      canRedo: false,
    });
    if (doc.diagrams.length > 0) await get().openDiagram(doc.diagrams[0].id);
  },

  closeProject() {
    flushSaveTimer();
    set({
      projectId: null,
      project: null,
      diagrams: [],
      members: [],
      shapes: [],
      people: [],
      diagramId: null,
      diagram: null,
      data: null,
      selection: [],
      edgeSelection: [],
      presence: [],
      shareOpen: false,
      revisionsOpen: false,
      exportOpen: false,
      settingsOpen: false,
      saveState: 'saved',
    });
    void get().refreshProjects().catch(() => {});
  },

  async createProject(name, description, templateId) {
    const doc = await architectApi.createProject({
      name: name.slice(0, ARCHITECT_NAME_MAX),
      description: description.slice(0, ARCHITECT_DESCRIPTION_MAX),
    });
    let data: ArchitectDiagramData | null = null;
    if (templateId) {
      const template = templateById(templateId);
      if (template) data = template.build();
    }
    await get().openProject(doc.project.id);
    if (data) {
      // Szablon kładzie się na pierwszy diagram jako jego treść — jednym zapisem.
      const first = get().diagrams[0];
      if (first) {
        const result = await architectApi.saveDiagram(doc.project.id, first.id, data, 1);
        set({ baseRev: result.rev, diagrams: get().diagrams.map((d) => (d.id === first.id ? { ...d, rev: result.rev } : d)) });
        await get().openDiagram(first.id);
      }
    }
    set({ newProjectOpen: false });
  },

  async removeProject(id) {
    await architectApi.removeProject(id);
    if (get().projectId === id) get().closeProject();
    else await get().refreshProjects();
  },

  async duplicateProject(id) {
    const doc = await architectApi.duplicateProject(id);
    await get().refreshProjects();
    await get().openProject(doc.project.id);
  },

  async toggleFavorite(id) {
    const project = get().projects.find((item) => item.id === id);
    if (!project) return;
    const updated = await architectApi.setFavorite(id, !project.favorite);
    set({ projects: get().projects.map((item) => (item.id === id ? updated : item)) });
    if (get().project?.id === id) set({ project: { ...get().project!, favorite: updated.favorite } });
  },

  async patchProject(patch) {
    const { projectId } = get();
    if (!projectId) return;
    const updated = await architectApi.patchProject(projectId, patch);
    set({ project: updated, projects: get().projects.map((item) => (item.id === updated.id ? updated : item)) });
  },

  async openDiagram(id) {
    const { projectId } = get();
    if (!projectId) return;
    const detail = await architectApi.diagram(projectId, id);
    history.clear();
    set({
      diagramId: id,
      diagram: detail.diagram,
      data: detail.data,
      baseRev: detail.diagram.rev,
      saveState: 'saved',
      saveError: null,
      conflict: false,
      remoteWhileDirty: false,
      selection: [],
      edgeSelection: [],
      canUndo: false,
      canRedo: false,
      draft: readDraft(projectId, id, detail.diagram.updated_at),
    });
  },

  async createDiagram(name, description, templateId) {
    const { projectId } = get();
    if (!projectId) return;
    const detail = await architectApi.createDiagram(projectId, {
      name: name.slice(0, ARCHITECT_NAME_MAX),
      description: description.slice(0, ARCHITECT_DESCRIPTION_MAX),
    });
    let data: ArchitectDiagramData | null = null;
    if (templateId) {
      const template = templateById(templateId);
      if (template) data = template.build();
    }
    if (data) {
      const result = await architectApi.saveDiagram(projectId, detail.diagram.id, data, 1);
      await get().openDiagram(detail.diagram.id);
      set({ baseRev: result.rev });
    } else {
      await get().openDiagram(detail.diagram.id);
    }
    set({ diagrams: await architectApi.diagrams(projectId).then((page) => page.items) });
  },

  async renameDiagram(id, name) {
    const { projectId } = get();
    if (!projectId) return;
    const detail = await architectApi.patchDiagram(projectId, id, { name: name.slice(0, ARCHITECT_NAME_MAX) });
    set({
      diagrams: get().diagrams.map((item) => (item.id === id ? detail.diagram : item)),
      diagram: get().diagramId === id ? detail.diagram : get().diagram,
    });
  },

  async removeDiagram(id) {
    const { projectId } = get();
    if (!projectId) return;
    await architectApi.removeDiagram(projectId, id);
    removeDraft(projectId, id);
    const page = await architectApi.diagrams(projectId);
    set({ diagrams: page.items });
    if (get().diagramId === id) {
      if (page.items.length > 0) await get().openDiagram(page.items[0].id);
      else set({ diagramId: null, diagram: null, data: null, saveState: 'saved' });
    }
  },

  /**
   * Jedna droga dla każdej zmiany na diagramie: historia, status, autosave i
   * szkic. `history: false` dla ruchów myszy, które nie powinny zalegać
   * stosu cofania co piksel (store sam decyduje dla dragu).
   */
  commit(next, options = {}) {
    const current = get().data;
    if (!current) return;
    if (options.history !== false) {
      history.record(clone(current));
      set({ canUndo: history.canUndo, canRedo: history.canRedo });
    }
    set({ data: next, saveState: 'dirty', saveError: null, conflict: false });
    scheduleSave();
    scheduleDraft();
  },

  replaceData(next) {
    history.clear();
    // Echo własnego zapisu wraca z logu jak każda cudza zmiana — nie może
    // odzierać człowieka z edytowanego właśnie elementu. Zaznaczenie zostaje;
    // wypadają z niego tylko elementy, których w nowych danych już nie ma.
    const liveNodes = new Set(next.nodes.map((node) => node.id));
    const liveEdges = new Set(next.edges.map((edge) => edge.id));
    set({
      data: next,
      saveState: 'saved',
      selection: get().selection.filter((id) => liveNodes.has(id)),
      edgeSelection: get().edgeSelection.filter((id) => liveEdges.has(id)),
      canUndo: false,
      canRedo: false,
      conflict: false,
      remoteWhileDirty: false,
    });
  },

  undo() {
    const current = get().data;
    if (!current) return;
    const previous = history.undo(current);
    if (previous === null) return;
    set({ data: previous, saveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
    scheduleSave();
    scheduleDraft();
  },

  redo() {
    const current = get().data;
    if (!current) return;
    const next = history.redo(current);
    if (next === null) return;
    set({ data: next, saveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
    scheduleSave();
    scheduleDraft();
  },

  async saveNow() {
    flushSaveTimer();
    const { projectId, diagramId, data, baseRev } = get();
    if (!projectId || !diagramId || !data) return;
    if (get().saveState === 'saving') return;
    set({ saveState: 'saving', saveError: null });
    try {
      const result = await architectApi.saveDiagram(projectId, diagramId, data, baseRev);
      removeDraft(projectId, diagramId);
      set({
        baseRev: result.rev,
        saveState: 'saved',
        conflict: false,
        remoteWhileDirty: false,
        diagram: get().diagram ? { ...get().diagram!, rev: result.rev, updated_at: result.updated_at } : null,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
        set({ saveState: 'conflict', conflict: true });
      } else {
        set({ saveState: 'error', saveError: messageOf(error) });
      }
    }
  },

  /**
   * Rozwiązanie konfliktu: `overwrite` bierze najnowszą wersję serwera jako
   * bazę i kładzie na nią zmiany człowieka (jawnie, po jego decyzji),
   * `theirs` porzuca zmiany lokalne i wczyta cudzą pracę.
   */
  async resolveConflict(choice) {
    const { projectId, diagramId, data } = get();
    if (!projectId || !diagramId) return;
    const detail = await architectApi.diagram(projectId, diagramId);
    if (choice === 'theirs' || !data) {
      set({ baseRev: detail.diagram.rev });
      get().replaceData(detail.data);
      return;
    }
    // Nadpisanie: zapis na wersji serwera, treść nasza.
    try {
      const result = await architectApi.saveDiagram(projectId, diagramId, data, detail.diagram.rev);
      set({ baseRev: result.rev, saveState: 'saved', conflict: false, remoteWhileDirty: false });
    } catch (error) {
      set({ saveState: 'error', saveError: messageOf(error) });
    }
  },

  async poll() {
    const { projectId, watermark, saveState, diagramId } = get();
    if (!projectId || saveState === 'conflict') return;
    try {
      const changes = await architectApi.changes(projectId, watermark);
      const patch: Partial<ArchitectStore> = {
        watermark: changes.watermark,
        presence: changes.presence,
        project: changes.project,
      };

      if (changes.reset) {
        const doc = await architectApi.project(projectId);
        Object.assign(patch, {
          diagrams: doc.diagrams,
          members: doc.members,
          shapes: doc.shapes,
          watermark: doc.watermark,
        });
      }

      let remoteDirty = get().remoteWhileDirty;
      for (const event of changes.events) {
        if (event.kind === 'diagram' && event.diagram) {
          if (event.diagram_id === diagramId && get().data) {
            if (event.diagram.rev <= get().baseRev) {
              // Echo własnego zapisu wraca w logu jak każda zmiana — okno ma już
              // tę wersję. Żadnej wymiany danych, żadnego alarmu, żadnego
              // odznaczania; odświeżamy tylko metadane z paska.
              patch.diagram = event.diagram;
            } else if (get().saveState === 'dirty' || get().saveState === 'saving') {
              remoteDirty = true;
            } else if (event.data) {
              get().replaceData(event.data);
              patch.diagram = event.diagram;
              patch.baseRev = event.diagram.rev;
            } else {
              // Duży diagram bez danych w logu — dociągnij.
              const detail = await architectApi.diagram(projectId, event.diagram.id);
              patch.diagram = detail.diagram;
              patch.data = detail.data;
              patch.baseRev = detail.diagram.rev;
            }
          }
          set({
            diagrams: upsertDiagram(get().diagrams, event.diagram),
          });
        } else if (event.kind === 'diagram_removed' && event.diagram_id) {
          set({ diagrams: get().diagrams.filter((item) => item.id !== event.diagram_id) });
          if (event.diagram_id === diagramId) {
            const page = await architectApi.diagrams(projectId);
            patch.diagrams = page.items;
            if (page.items.length > 0) {
              setTimeout(() => void get().openDiagram(page.items[0].id), 0);
            } else {
              patch.diagramId = null;
              patch.diagram = null;
              patch.data = null;
            }
          }
        } else if (event.kind === 'project') {
          if (event.project) patch.project = event.project;
        } else if (event.kind === 'member' || event.kind === 'member_removed') {
          const doc = await architectApi.project(projectId);
          patch.members = doc.members;
          patch.project = doc.project;
        } else if (event.kind === 'shapes') {
          const page = await architectApi.shapes(projectId);
          patch.shapes = page.items;
        }
      }

      patch.remoteWhileDirty = remoteDirty;
      set(patch);
    } catch {
      // Błąd pollingu nie może wywalać okna: spróbujemy następnym razem.
    }
  },

  async pingPresence() {
    const { projectId, diagramId, cursor } = get();
    if (!projectId || !diagramId) return;
    const now = Date.now();
    if (now - lastPresence < ARCHITECT_PRESENCE_PING_MS && cursor === get().cursor) return;
    lastPresence = now;
    try {
      await architectApi.presence(projectId, diagramId, cursor?.x ?? null, cursor?.y ?? null);
    } catch {
      // Puls to informacja, nie transakcja — cisza jest odpowiedzią.
    }
  },

  setCursor(cursor) {
    set({ cursor });
  },

  setSelection(ids) {
    set({ selection: ids, edgeSelection: [] });
  },
  toggleSelected(id) {
    const selection = get().selection;
    set({
      selection: selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id],
      edgeSelection: [],
    });
  },
  clearSelection() {
    set({ selection: [], edgeSelection: [] });
  },
  setEdgeSelection(ids) {
    set({ edgeSelection: ids, selection: [] });
  },
  setTool(tool) {
    set({ tool });
  },
  setViewport(viewport) {
    set({ viewport });
  },

  async openShare() {
    const { projectId } = get();
    if (!projectId) return;
    set({ shareOpen: true });
    try {
      const page = await architectApi.shareable(projectId);
      set({ people: page.items });
    } catch {
      set({ people: [] });
    }
  },
  closeShare() {
    set({ shareOpen: false });
  },

  async invite(userId, permission) {
    const { projectId } = get();
    if (!projectId) return;
    const result = await architectApi.setMember(projectId, userId, permission);
    set({ members: result.members, project: result.project });
  },

  async revoke(userId) {
    const { projectId } = get();
    if (!projectId) return;
    const result = await architectApi.setMember(projectId, userId, null);
    set({ members: result.members, project: result.project });
  },

  async openRevisions() {
    const { projectId, diagramId } = get();
    if (!projectId || !diagramId) return;
    set({ revisionsOpen: true });
    try {
      const page = await architectApi.revisions(projectId, diagramId);
      set({ revisions: page.items });
    } catch {
      set({ revisions: [] });
    }
  },
  closeRevisions() {
    set({ revisionsOpen: false });
  },

  async restoreRevision(revisionId) {
    const { projectId, diagramId } = get();
    if (!projectId || !diagramId) return;
    const result = await architectApi.restoreRevision(projectId, diagramId, revisionId);
    const detail = await architectApi.diagram(projectId, diagramId);
    get().replaceData(detail.data);
    set({
      baseRev: result.rev,
      diagram: detail.diagram,
      revisionsOpen: false,
    });
  },

  setExportOpen(exportOpen) {
    set({ exportOpen });
  },
  setSettingsOpen(settingsOpen) {
    set({ settingsOpen });
  },
  setNewProjectOpen(newProjectOpen) {
    set({ newProjectOpen });
  },

  async saveShapes(shapes) {
    const { projectId } = get();
    if (!projectId) return;
    const result = await architectApi.putShapes(projectId, shapes);
    set({ shapes: result.items });
  },

  discardDraft() {
    const { projectId, diagramId } = get();
    if (projectId && diagramId) removeDraft(projectId, diagramId);
    set({ draft: null });
  },

  recoverDraft() {
    const draft = get().draft;
    if (!draft) return;
    const normalized = normalizeData(draft.data);
    if (normalized) get().commit(normalized);
    get().discardDraft();
  },
}));

// --- autosave i szkic -------------------------------------------------------------------

function scheduleSave() {
  flushSaveTimer();
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void useArchitect.getState().saveNow();
  }, ARCHITECT_PUSH_DEBOUNCE_MS);
}

function flushSaveTimer() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function scheduleDraft() {
  if (draftTimer !== null) return;
  draftTimer = setTimeout(() => {
    draftTimer = null;
    const { projectId, diagramId, data } = useArchitect.getState();
    if (!projectId || !diagramId || !data) return;
    try {
      const draft: DraftState = { savedAt: new Date().toISOString(), data };
      localStorage.setItem(DRAFT_KEY(projectId, diagramId), JSON.stringify(draft));
    } catch {
      // Pełny localStorage — szkic to przywilej, nie obowiązek.
    }
  }, 2000);
}

/** Szkic świeższy niż serwer = niezapisane zmiany po awarii karty. */
function readDraft(projectId: number, diagramId: number, serverUpdatedAt: string): DraftState | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY(projectId, diagramId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftState;
    if (!parsed?.savedAt || !parsed?.data) return null;
    return parsed.savedAt > serverUpdatedAt ? parsed : null;
  } catch {
    return null;
  }
}

function upsertDiagram(list: ArchitectDiagram[], diagram: ArchitectDiagram): ArchitectDiagram[] {
  const index = list.findIndex((item) => item.id === diagram.id);
  if (index === -1) return [...list, diagram];
  const next = [...list];
  next[index] = diagram;
  return next;
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.summary;
  return error instanceof Error ? error.message : 'nieznany błąd';
}

/** Zamykanie okna: niedokończony zapis jeszcze zdążyć. */
export function flushArchitectSave(): void {
  flushSaveTimer();
  const state = useArchitect.getState();
  if (state.saveState === 'dirty') void state.saveNow();
}

/** Stan początkowy store'a — testy wracają do niego przed każdym przypadkiem. */
const INITIAL_STATE: Partial<ArchitectStore> = {
  status: 'idle',
  error: null,
  projects: [],
  listLoaded: false,
  query: '',
  sort: 'updated_desc',
  filter: 'active',
  projectId: null,
  project: null,
  diagrams: [],
  members: [],
  shapes: [],
  people: [],
  watermark: 0,
  diagramId: null,
  diagram: null,
  data: null,
  baseRev: 0,
  saveState: 'saved',
  saveError: null,
  conflict: false,
  remoteWhileDirty: false,
  draft: null,
  selection: [],
  edgeSelection: [],
  tool: 'select',
  viewport: { x: 0, y: 0, zoom: 1 },
  canUndo: false,
  canRedo: false,
  presence: [],
  cursor: null,
  shareOpen: false,
  revisionsOpen: false,
  exportOpen: false,
  settingsOpen: false,
  newProjectOpen: false,
  revisions: [],
};

/** Reset do stanu początkowego: historia, timery i wszystko, co narastało. */
export function resetArchitect(): void {
  flushSaveTimer();
  if (draftTimer !== null) {
    clearTimeout(draftTimer);
    draftTimer = null;
  }
  history.clear();
  lastPresence = 0;
  clipboardReset();
  useArchitect.setState(INITIAL_STATE as ArchitectStore);
}

export const ARCHITECT_SYNC = { pollMs: ARCHITECT_POLL_MS, presenceMs: ARCHITECT_PRESENCE_PING_MS };