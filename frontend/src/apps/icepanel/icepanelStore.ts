import { create } from 'zustand';
import {
  ICEPANEL_DEFAULT_VIEW_NAME,
  ICEPANEL_NAME_MAX,
  ICEPANEL_POLL_MS,
  ICEPANEL_PUSH_DEBOUNCE_MS,
} from '@note/shared/manifest';
import { ApiError } from '../../api/client';
import { icepanelApi } from './icepanelApi';
import { History } from './history';
import {
  addElement,
  addRelation,
  childLevelForTier,
  clone,
  drillTarget,
  elementById,
  LEVEL_LABELS,
  normalizeModel,
  patchElement,
  patchRelation,
  removeElement,
  removeRelation,
  tierOf,
  upTarget,
  type AddElementInput,
  type AddRelationInput,
} from './model';
import { templateById } from './templates';
import type {
  IcePanelElement,
  IcePanelLevel,
  IcePanelMember,
  IcePanelModel,
  IcePanelProject,
  IcePanelRelation,
  IcePanelRevision,
  IcePanelView,
  IcePanelViewData,
} from '../../api/types';

/**
 * Okno IcePanel: lista projektów, otwarty projekt, model architektury,
 * aktualny widok i historia.
 *
 * Trzy rzeczy warte nazwania, bo z nich wynika cała reszta:
 *
 * **Dwa dokumenty, jedna historia.** Model (elementy + relacje) i układ
 * widoku (pozycje, przypięcia) zapisują się osobno, ale stos Undo/Redo jest
 * wspólny — każdy wpis pamięta, którego dokumentu dotyczy. Cofanie działa
 * więc jak u użytkownika: „co zrobiłem ostatnio", niezależnie od tego, czy
 * przeciągałem kontener, czy zmieniałem mu nazwę.
 *
 * **Model jest globalny, widoki lokalne.** Zmiana elementu leci do modelu i
 * jest widoczna w KAŻDYM widoku; pozycja elementu żyje w układzie jednego
 * widoku. Dlatego poll modelu nakłada się na kopię roboczą tylko, gdy lokalnie
 * nie ma niewysłanych zmian — poll nie może ukradnąć niedokończonej pracy.
 *
 * **Nawigacja to find-or-create widoku.** Zagłębienie się w element, powrót
 * o poziom i okruszkiSearching widoku sprowadzają się do jednej operacji:
 * „otwórz (albo utwórz) widok o danym fokussie i poziomie".
 */

export type Tool = 'select' | 'pan' | 'connect';
export type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

const LAST_VIEW_KEY = (projectId: number) => `note-icepanel-last:${projectId}`;

function rememberLastView(projectId: number, viewId: number): void {
  try {
    localStorage.setItem(LAST_VIEW_KEY(projectId), String(viewId));
  } catch {
    // Preferencja to przywilej, nie obowiązek.
  }
}

function readLastView(projectId: number): number | null {
  try {
    const raw = localStorage.getItem(LAST_VIEW_KEY(projectId));
    const id = raw === null ? null : Number(raw);
    return id !== null && Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

let modelSaveTimer: ReturnType<typeof setTimeout> | null = null;
let viewSaveTimer: ReturnType<typeof setTimeout> | null = null;

const history = new History<IcePanelModel, IcePanelViewData>(80);

// Saves are tracked per target. A navigation invalidates the old token and
// drops its queue entry, while an older request can still finish in the background.
let saveEpoch = 0;
const modelSaveTokens = new Map<number, number>();
const viewSaveTokens = new Map<string, number>();
const modelSaveInFlight = new Map<number, Promise<void>>();
const viewSaveInFlight = new Map<string, Promise<void>>();
const viewSaveKey = (projectId: number, viewId: number) => `${projectId}:${viewId}`;
const nextSaveToken = () => ++saveEpoch;
const modelToken = (projectId: number) => modelSaveTokens.get(projectId) ?? 0;
const viewToken = (projectId: number, viewId: number) => viewSaveTokens.get(viewSaveKey(projectId, viewId)) ?? 0;

function invalidateModelSave(projectId: number): void {
  modelSaveTokens.set(projectId, nextSaveToken());
  modelSaveInFlight.delete(projectId);
}

function invalidateViewSave(projectId: number, viewId: number): void {
  const key = viewSaveKey(projectId, viewId);
  viewSaveTokens.set(key, nextSaveToken());
  viewSaveInFlight.delete(key);
}

interface IcePanelStore {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  navigationError: string | null;

  projects: IcePanelProject[];
  listLoaded: boolean;
  query: string;
  sort: string;
  filter: string;

  projectId: number | null;
  project: IcePanelProject | null;
  views: IcePanelView[];
  members: IcePanelMember[];
  watermark: number;

  model: IcePanelModel | null;
  modelRev: number;
  modelSaveState: SaveState;
  modelSaveError: string | null;
  modelConflict: boolean;

  viewId: number | null;
  view: IcePanelView | null;
  viewData: IcePanelViewData | null;
  viewRev: number;
  viewSaveState: SaveState;
  viewSaveError: string | null;
  viewConflict: boolean;

  /** Stos otwartych widoków — przycisk „Wróć". */
  navStack: number[];

  selection: string[];
  relationSelection: string | null;
  tool: Tool;
  viewport: { x: number; y: number; zoom: number };
  canUndo: boolean;
  canRedo: boolean;
  /** Licznik próśb o dopasowanie widoku — Canvas nasłuchuje i centruje zawartość. */
  fitViewToken: number;
  requestFitView: () => void;
  /** Licznik próśb o automatyczne rozmieszczenie — Canvas liczy układ i go zapisuje. */
  autoArrangeToken: number;

  shareOpen: boolean;
  exportOpen: boolean;
  settingsOpen: boolean;
  newProjectOpen: boolean;
  dependenciesOpen: boolean;
  revisionsOpen: boolean;
  revisionsTarget: 'model' | 'view';
  revisions: IcePanelRevision[];
  people: Array<{ id: number; username: string }>;

  init: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  setQuery: (query: string) => void;
  setSort: (sort: string) => void;
  setFilter: (filter: string) => void;

  openProject: (id: number) => Promise<void>;
  closeProject: (options?: { discard?: boolean }) => Promise<void>;
  createProject: (name: string, description: string, templateId?: string) => Promise<void>;
  removeProject: (id: number) => Promise<void>;
  duplicateProject: (id: number) => Promise<void>;
  toggleFavorite: (id: number) => Promise<void>;
  patchProject: (patch: { name?: string; description?: string; archived?: boolean }) => Promise<void>;

  openView: (id: number, options?: { pushNav?: boolean }) => Promise<void>;
  /** Otwórz (albo utwórz) widok o danym fokussie i poziomie — jedna operacja dla całej nawigacji. */
  openViewFor: (focusId: string | null, level: IcePanelLevel, name: string) => Promise<void>;
  goBack: () => Promise<void>;
  createView: (name: string, options?: { focusId?: string | null; level?: IcePanelLevel }) => Promise<void>;
  patchViewMeta: (id: number, patch: { name?: string; description?: string }) => Promise<void>;
  removeView: (id: number) => Promise<void>;
  drillInto: (elementId: string) => Promise<void>;
  goUp: () => Promise<void>;
  openBreadcrumb: (elementId: string | null) => Promise<void>;

  commitModel: (next: IcePanelModel, options?: { history?: boolean }) => void;
  commitView: (next: IcePanelViewData, options?: { history?: boolean }) => void;
  undo: () => void;
  redo: () => void;
  saveModelNow: () => Promise<void>;
  saveViewNow: () => Promise<void>;
  resolveModelConflict: (choice: 'overwrite' | 'theirs') => Promise<void>;
  resolveViewConflict: (choice: 'overwrite' | 'theirs') => Promise<void>;
  poll: () => Promise<void>;

  addElementToModel: (input: AddElementInput) => string | null;
  patchElementInModel: (id: string, patch: Partial<Omit<IcePanelElement, 'id'>>) => void;
  removeElements: (ids: string[]) => void;
  addRelationToModel: (input: AddRelationInput) => string | null;
  patchRelationInModel: (id: string, patch: Partial<Omit<IcePanelRelation, 'id'>>) => void;
  removeRelationFromModel: (id: string) => void;
  autoArrange: () => void;

  setSelection: (ids: string[]) => void;
  toggleSelected: (id: string) => void;
  clearSelection: () => void;
  setRelationSelection: (id: string | null) => void;
  setTool: (tool: Tool) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;

  openShare: () => Promise<void>;
  closeShare: () => void;
  invite: (userId: number, permission: 'read' | 'edit') => Promise<void>;
  revoke: (userId: number) => Promise<void>;

  openExport: () => void;
  setExportOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setNewProjectOpen: (open: boolean) => void;
  setDependenciesOpen: (open: boolean) => void;

  openRevisions: (target: 'model' | 'view') => Promise<void>;
  closeRevisions: () => void;
  restoreRevision: (revisionId: number) => Promise<void>;
}

export const useIcePanel = create<IcePanelStore>((set, get) => ({
  status: 'idle',
  error: null,
  navigationError: null,

  projects: [],
  listLoaded: false,
  query: '',
  sort: 'updated_desc',
  filter: 'active',

  projectId: null,
  project: null,
  views: [],
  members: [],
  watermark: 0,

  model: null,
  modelRev: 0,
  modelSaveState: 'saved',
  modelSaveError: null,
  modelConflict: false,

  viewId: null,
  view: null,
  viewData: null,
  viewRev: 0,
  viewSaveState: 'saved',
  viewSaveError: null,
  viewConflict: false,

  navStack: [],

  selection: [],
  relationSelection: null,
  tool: 'select',
  viewport: { x: 0, y: 0, zoom: 1 },
  canUndo: false,
  canRedo: false,
  fitViewToken: 0,
  requestFitView() {
    set({ fitViewToken: get().fitViewToken + 1 });
  },
  autoArrangeToken: 0,

  shareOpen: false,
  exportOpen: false,
  settingsOpen: false,
  newProjectOpen: false,
  dependenciesOpen: false,
  revisionsOpen: false,
  revisionsTarget: 'model',
  revisions: [],
  people: [],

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
    const page = await icepanelApi.projects({ q: query, sort, filter });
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
    const previousProjectId = get().projectId;
    if (previousProjectId !== null) {
      flushModelTimer();
      flushViewTimer();
      const modelReady = await settleModelSave();
      const viewReady = await settleViewSave();
      if (!modelReady || !viewReady || get().projectId !== previousProjectId) return;
    }
    const doc = await icepanelApi.project(id);
    const currentProjectId = get().projectId;
    const previousViewId = get().viewId;
    if (currentProjectId !== null) invalidateModelSave(currentProjectId);
    invalidateModelSave(id);
    if (currentProjectId !== null && previousViewId !== null) {
      invalidateViewSave(currentProjectId, previousViewId);
    }
    history.clear();
    set({
      projectId: id,
      navigationError: null,
      project: doc.project,
      views: doc.views,
      members: doc.members,
      watermark: doc.watermark,
      model: doc.model.data,
      modelRev: doc.model.rev,
      modelSaveState: 'saved',
      modelSaveError: null,
      modelConflict: false,
      viewId: null,
      view: null,
      viewData: null,
      viewRev: 0,
      viewSaveState: 'saved',
      viewSaveError: null,
      viewConflict: false,
      navStack: [],
      selection: [],
      relationSelection: null,
      canUndo: false,
      canRedo: false,
    });
    // Ostatni widok projektu wspominamy między sesjami — człowiek wraca,
    // gdzie skończył, nie za każdym razem na listę.
    const last = readLastView(id);
    const remembered = last !== null ? doc.views.find((view) => view.id === last) : undefined;
    const target = remembered ?? doc.views[0] ?? null;
    if (target) await get().openView(target.id);
  },

  async closeProject(options = {}) {
    const { projectId, viewId } = get();
    if (projectId !== null && !options.discard) {
      flushModelTimer();
      flushViewTimer();
      const modelReady = await settleModelSave();
      const viewReady = await settleViewSave();
      if (!modelReady || !viewReady || get().projectId !== projectId) return;
    }
    flushModelTimer();
    flushViewTimer();
    if (projectId !== null) {
      invalidateModelSave(projectId);
      if (viewId !== null) invalidateViewSave(projectId, viewId);
    }
    set({
      projectId: null,
      navigationError: null,
      project: null,
      views: [],
      members: [],
      people: [],
      model: null,
      modelRev: 0,
      viewId: null,
      view: null,
      viewData: null,
      viewRev: 0,
      navStack: [],
      selection: [],
      relationSelection: null,
      shareOpen: false,
      exportOpen: false,
      settingsOpen: false,
      dependenciesOpen: false,
      revisionsOpen: false,
      modelSaveState: 'saved',
      viewSaveState: 'saved',
    });
    void get().refreshProjects().catch(() => {});
  },

  async createProject(name, description, templateId) {
    const doc = await icepanelApi.createProject({
      name: name.slice(0, ICEPANEL_NAME_MAX),
      description,
    });
    await get().openProject(doc.project.id);

    const template = templateId ? templateById(templateId) : undefined;
    if (template) {
      const built = template.build();
      get().commitModel(built.model);
      await get().saveModelNow();
      // Plan widoków: Krajobraz i kontekst są już w projekcie jako domyślny
      // widok — resztę tworzy API, fokusy wiążą się z id z szablonu.
      for (const plan of built.views) {
        await icepanelApi.createView(doc.project.id, {
          name: plan.name,
          focus_id: plan.focus,
          level: plan.level,
        });
      }
      const page = await icepanelApi.views(doc.project.id);
      set({ views: page.items });
      const first = page.items.find((view) => view.level === 'c1' && view.focus_id !== null) ?? page.items[0];
      if (first) await get().openView(first.id);
    }
    set({ newProjectOpen: false });
  },

  async removeProject(id) {
    await icepanelApi.removeProject(id);
    if (get().projectId === id) await get().closeProject({ discard: true });
    else await get().refreshProjects();
  },

  async duplicateProject(id) {
    const doc = await icepanelApi.duplicateProject(id);
    await get().refreshProjects();
    await get().openProject(doc.project.id);
  },

  async toggleFavorite(id) {
    const project = get().projects.find((item) => item.id === id);
    if (!project) return;
    const updated = await icepanelApi.setFavorite(id, !project.favorite);
    set({ projects: get().projects.map((item) => (item.id === id ? updated : item)) });
    if (get().project?.id === id) set({ project: { ...get().project!, favorite: updated.favorite } });
  },

  async patchProject(patch) {
    const { projectId } = get();
    if (!projectId) return;
    const updated = await icepanelApi.patchProject(projectId, patch);
    set({ project: updated, projects: get().projects.map((item) => (item.id === updated.id ? updated : item)) });
  },

  // --- widoki i nawigacja ---------------------------------------------------------

  async openView(id, options = {}) {
    const { projectId, viewId: previousViewId } = get();
    if (!projectId) return;
    if (previousViewId !== null) {
      flushViewTimer();
      const viewReady = await settleViewSave();
      if (!viewReady || get().viewId !== previousViewId) return;
    }
    const detail = await icepanelApi.view(projectId, id);
    if (previousViewId !== null) invalidateViewSave(projectId, previousViewId);
    invalidateViewSave(projectId, id);
    const current = get().viewId;
    const pushNav = options.pushNav !== false;
    set({
      navStack:
        pushNav && current !== null && current !== id
          ? [...get().navStack, current].slice(-30)
          : get().navStack,
      viewId: id,
      navigationError: null,
      view: detail.view,
      viewData: detail.data,
      viewRev: detail.view.rev,
      viewSaveState: 'saved',
      viewSaveError: null,
      viewConflict: false,
      selection: [],
      relationSelection: null,
    });
    rememberLastView(projectId, id);
  },

  async goBack() {
    const stack = [...get().navStack];
    const previous = stack.pop();
    set({ navStack: stack });
    // Powrót nie dokłada nic do stosu — inaczej „Wróć" co dwa kliknięcia
    // wracało tam, z którego dopiero co wyszliśmy.
    if (previous !== undefined) await get().openView(previous, { pushNav: false });
  },

  /**
   * Otwórz (albo utwórz) widok o danym fokussie i poziomie — jedna operacja
   * dla zagłębiania, powrotu, okruszków i „nowego widoku".
   */
  async openViewFor(focusId: string | null, level: IcePanelLevel, name: string): Promise<void> {
    const { projectId, views, project } = get();
    if (!projectId) return;
    const existing = views.find(
      (view) => (view.focus_id ?? null) === focusId && view.level === level,
    );
    if (existing) {
      set({ navigationError: null });
      await get().openView(existing.id);
      return;
    }
    if (project?.role === 'read') {
      set({ navigationError: `Widok „${name}” nie istnieje. Wybierz istniejący widok z listy.` });
      return;
    }
    try {
      const detail = await icepanelApi.createView(
        projectId,
        {
          name: name.slice(0, ICEPANEL_NAME_MAX),
          focus_id: focusId,
          level,
        },
        true,
      );
      set({ views: upsertView(get().views, detail.view), navigationError: null });
      await get().openView(detail.view.id);
    } catch (error) {
      set({ navigationError: messageOf(error) });
    }
  },

  async createView(name, options = {}) {
    const { projectId, project } = get();
    if (!projectId) return;
    if (project?.role === 'read') {
      set({ navigationError: 'Tryb tylko do odczytu nie pozwala tworzyć widoków.' });
      return;
    }
    const detail = await icepanelApi.createView(projectId, {
      name: name.slice(0, ICEPANEL_NAME_MAX) || ICEPANEL_DEFAULT_VIEW_NAME,
      focus_id: options.focusId ?? null,
      level: options.level ?? 'c1',
    });
    set({ views: [...get().views, detail.view] });
    await get().openView(detail.view.id);
  },

  async patchViewMeta(id, patch) {
    const { projectId } = get();
    if (!projectId) return;
    const detail = await icepanelApi.patchView(projectId, id, patch);
    set({
      views: get().views.map((item) => (item.id === id ? detail.view : item)),
      view: get().viewId === id ? detail.view : get().view,
    });
  },

  async removeView(id) {
    const { projectId } = get();
    if (!projectId) return;
    if (get().viewId === id) invalidateViewSave(projectId, id);
    await icepanelApi.removeView(projectId, id);
    const views = get().views.filter((item) => item.id !== id);
    set({ views });
    if (get().viewId === id) {
      if (views.length > 0) await get().openView(views[0].id);
      else set({ viewId: null, view: null, viewData: null, viewSaveState: 'saved' });
    }
  },

  /** Zagłębienie się w element: find-or-create widoku wyznaczonego przez `drillTarget`. */
  async drillInto(elementId) {
    const { model, view } = get();
    if (!model || !view) return;
    const target = drillTarget(model, view, elementId);
    if (!target) return;
    const element = elementById(model, elementId);
    await get().openViewFor(
      target.focusId,
      target.level,
      element ? `${element.name || element.id} — ${LEVEL_LABELS[target.level]}` : ICEPANEL_DEFAULT_VIEW_NAME,
    );
  },

  /** Powrót o jeden poziom: widok rodzica fokusu albo krajobraz. */
  async goUp() {
    const { model, view } = get();
    if (!model || !view) return;
    const target = upTarget(model, view);
    if (!target) return;
    if (target.focusId === null) {
      await get().openViewFor(null, 'landscape', 'Krajobraz');
      return;
    }
    const parent = elementById(model, target.focusId);
    await get().openViewFor(
      target.focusId,
      target.level,
      parent ? `${parent.name || parent.id} — ${LEVEL_LABELS[target.level]}` : ICEPANEL_DEFAULT_VIEW_NAME,
    );
  },

  /**
   * Okruszek: element → jego „domowy" widok, czyli diagram jego wnętrza
   * (system→kontenery, kontener→komponenty, komponent→kod). Korzeń bez
   * rodzica otwiera swój kontekst (C1); null → krajobraz wielu systemów.
   */
  async openBreadcrumb(elementId) {
    const { model } = get();
    if (!model) return;
    if (elementId === null) {
      await get().openViewFor(null, 'landscape', 'Krajobraz');
      return;
    }
    const element = elementById(model, elementId);
    if (!element) return;
    if (element.parent_id === null && tierOf(element) === 1) {
      await get().openViewFor(element.id, 'c1', `${element.name || element.id} — ${LEVEL_LABELS.c1}`);
      return;
    }
    const level = childLevelForTier(tierOf(element)) ?? 'c4';
    await get().openViewFor(element.id, level, `${element.name || element.id} — ${LEVEL_LABELS[level]}`);
  },

  // --- commits i historia -------------------------------------------------------------

  commitModel(next, options = {}) {
    const current = get().model;
    if (!current || get().project?.role === 'read') return;
    if (options.history !== false) {
      const viewSnapshot = get().viewData;
      history.record('model', clone(current), viewSnapshot ? clone(viewSnapshot) : ({} as IcePanelViewData));
      set({ canUndo: history.canUndo, canRedo: history.canRedo });
    }
    set({ model: next, modelSaveState: 'dirty', modelSaveError: null, modelConflict: false });
    scheduleModelSave();
  },

  commitView(next, options = {}) {
    const current = get().viewData;
    if (!current || get().project?.role === 'read') return;
    if (options.history !== false) {
      const modelSnapshot = get().model;
      history.record('view', modelSnapshot ? clone(modelSnapshot) : ({} as IcePanelModel), clone(current));
      set({ canUndo: history.canUndo, canRedo: history.canRedo });
    }
    set({ viewData: next, viewSaveState: 'dirty', viewSaveError: null, viewConflict: false });
    scheduleViewSave();
  },

  undo() {
    const { model, viewData } = get();
    if (!model || !viewData || get().project?.role === 'read') return;
    const entry = history.undo(model, viewData);
    if (entry === null) return;
    if (entry.doc === 'model') {
      set({ model: entry.model, modelSaveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
      scheduleModelSave();
    } else {
      set({ viewData: entry.view, viewSaveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
      scheduleViewSave();
    }
  },

  redo() {
    const { model, viewData } = get();
    if (!model || !viewData || get().project?.role === 'read') return;
    const entry = history.redo(model, viewData);
    if (entry === null) return;
    if (entry.doc === 'model') {
      set({ model: entry.model, modelSaveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
      scheduleModelSave();
    } else {
      set({ viewData: entry.view, viewSaveState: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo });
      scheduleViewSave();
    }
  },

  async saveModelNow() {
    flushModelTimer();
    const { projectId, model, modelRev } = get();
    if (!projectId || !model || get().project?.role === 'read') return;
    const inFlight = modelSaveInFlight.get(projectId);
    if (inFlight) return inFlight;

    const token = nextSaveToken();
    modelSaveTokens.set(projectId, token);
    set({ modelSaveState: 'saving', modelSaveError: null });
    let succeeded = false;
    const request = (async () => {
      try {
        const result = await icepanelApi.saveModel(projectId, model, modelRev);
        succeeded = true;
        if (
          get().projectId === projectId &&
          modelToken(projectId) === token &&
          (get().modelSaveState === 'saving' || get().modelSaveState === 'dirty')
        ) {
          const hasNewerEdits = get().model !== model;
          set({
            modelRev: result.rev,
            modelSaveState: hasNewerEdits ? 'dirty' : 'saved',
            modelConflict: false,
            project: get().project ? { ...get().project!, updated_at: result.updated_at } : null,
          });
        }
      } catch (error) {
        if (get().projectId === projectId && modelToken(projectId) === token) {
          if (error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
            set({ modelSaveState: 'conflict', modelConflict: true });
          } else {
            set({ modelSaveState: 'error', modelSaveError: messageOf(error) });
          }
        }
      }
    })();
    modelSaveInFlight.set(projectId, request);
    try {
      await request;
    } finally {
      if (modelSaveInFlight.get(projectId) === request) modelSaveInFlight.delete(projectId);
      if (
        succeeded &&
        get().projectId === projectId &&
        modelToken(projectId) === token &&
        get().modelSaveState === 'dirty'
      ) {
        void get().saveModelNow();
      }
    }
  },

  async saveViewNow() {
    flushViewTimer();
    const { projectId, viewId, viewData, viewRev } = get();
    if (!projectId || !viewId || !viewData || get().project?.role === 'read') return;
    const key = viewSaveKey(projectId, viewId);
    const inFlight = viewSaveInFlight.get(key);
    if (inFlight) return inFlight;

    const token = nextSaveToken();
    viewSaveTokens.set(key, token);
    set({ viewSaveState: 'saving', viewSaveError: null });
    let succeeded = false;
    const request = (async () => {
      try {
        const result = await icepanelApi.saveView(projectId, viewId, viewData, viewRev);
        succeeded = true;
        if (
          get().projectId === projectId &&
          get().viewId === viewId &&
          viewToken(projectId, viewId) === token &&
          (get().viewSaveState === 'saving' || get().viewSaveState === 'dirty')
        ) {
          const hasNewerEdits = get().viewData !== viewData;
          set({
            viewRev: result.rev,
            viewSaveState: hasNewerEdits ? 'dirty' : 'saved',
            viewConflict: false,
            view: get().view ? { ...get().view!, rev: result.rev, updated_at: result.updated_at } : null,
          });
        }
      } catch (error) {
        if (
          get().projectId === projectId &&
          get().viewId === viewId &&
          viewToken(projectId, viewId) === token
        ) {
          if (error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
            set({ viewSaveState: 'conflict', viewConflict: true });
          } else {
            set({ viewSaveState: 'error', viewSaveError: messageOf(error) });
          }
        }
      }
    })();
    viewSaveInFlight.set(key, request);
    try {
      await request;
    } finally {
      if (viewSaveInFlight.get(key) === request) viewSaveInFlight.delete(key);
      if (
        succeeded &&
        get().projectId === projectId &&
        get().viewId === viewId &&
        viewToken(projectId, viewId) === token &&
        get().viewSaveState === 'dirty'
      ) {
        void get().saveViewNow();
      }
    }
  },

  async resolveModelConflict(choice) {
    const { projectId, model } = get();
    if (!projectId || !model || (get().project?.role === 'read' && choice === 'overwrite')) return;
    flushModelTimer();
    invalidateModelSave(projectId);
    const token = modelToken(projectId);
    const doc = await icepanelApi.project(projectId);
    if (get().projectId !== projectId || modelToken(projectId) !== token) return;
    if (choice === 'theirs') {
      set({ model: doc.model.data, modelRev: doc.model.rev, modelSaveState: 'saved', modelConflict: false });
      return;
    }
    set({ modelRev: doc.model.rev, modelSaveState: 'dirty', modelConflict: false });
    await get().saveModelNow();
  },

  async resolveViewConflict(choice) {
    const { projectId, viewId, viewData } = get();
    if (!projectId || !viewId || !viewData || (get().project?.role === 'read' && choice === 'overwrite')) return;
    flushViewTimer();
    invalidateViewSave(projectId, viewId);
    const token = viewToken(projectId, viewId);
    const detail = await icepanelApi.view(projectId, viewId);
    if (get().projectId !== projectId || get().viewId !== viewId || viewToken(projectId, viewId) !== token) return;
    if (choice === 'theirs') {
      set({
        view: detail.view,
        viewData: detail.data,
        viewRev: detail.view.rev,
        viewSaveState: 'saved',
        viewConflict: false,
      });
      return;
    }
    set({ viewRev: detail.view.rev, viewSaveState: 'dirty', viewConflict: false });
    await get().saveViewNow();
  },

  async poll() {
    const { projectId, watermark, modelSaveState, viewSaveState, viewId } = get();
    if (!projectId) return;
    if (modelSaveState === 'conflict' || viewSaveState === 'conflict') return;
    try {
      const changes = await icepanelApi.changes(projectId, watermark);
      if (get().projectId !== projectId) return;
      const patch: Partial<IcePanelStore> = { watermark: changes.watermark, project: changes.project };
      const previousWatermark = watermark;
      let keepWatermark = false;
      let viewsAccumulator = get().views;
      let modelRevAccumulator = get().modelRev;
      let reloadModel = false;
      const modelClean = modelSaveState !== 'dirty' && modelSaveState !== 'saving';
      const viewClean = viewSaveState !== 'dirty' && viewSaveState !== 'saving';
      const keepViewEvent = () => {
        keepWatermark = true;
        if (get().viewSaveState === 'dirty') {
          patch.viewSaveState = 'conflict';
          patch.viewConflict = true;
        }
      };

      if (changes.reset) {
        const doc = await icepanelApi.project(projectId);
        viewsAccumulator = doc.views;
        Object.assign(patch, {
          views: doc.views,
          members: doc.members,
          watermark: doc.watermark,
        });
        if (modelClean && doc.model.data) {
          patch.model = doc.model.data;
          patch.modelRev = doc.model.rev;
          modelRevAccumulator = doc.model.rev;
        } else if (!modelClean && doc.model.rev > get().modelRev) {
          keepWatermark = true;
          if (modelSaveState === 'dirty') {
            patch.modelSaveState = 'conflict';
            patch.modelConflict = true;
          }
        }
        if (viewId !== null && viewClean) {
          const detail = await icepanelApi.view(projectId, viewId);
          if (
            get().viewId === viewId &&
            get().viewSaveState !== 'dirty' &&
            get().viewSaveState !== 'saving'
          ) {
            patch.view = detail.view;
            patch.viewData = detail.data;
            patch.viewRev = detail.view.rev;
          } else if (get().viewId === viewId) {
            keepViewEvent();
          }
        } else if (viewId !== null && get().viewId === viewId) {
          keepViewEvent();
        }
      }

      for (const event of changes.events) {
        if (event.kind === 'model') {
          // Cudzy model nakłada się tylko na czystą kopię roboczą. Duży model
          // jest pobierany po pętli, żeby nie nadpisać nowszej wersji z eventu.
          if (!modelClean) {
            const newerRemote = event.model_rev === null || event.model_rev > get().modelRev;
            if (newerRemote) {
              keepWatermark = true;
              if (modelSaveState === 'dirty') {
                patch.modelSaveState = 'conflict';
                patch.modelConflict = true;
              }
            }
            continue;
          }
          if (event.model) {
            const normalized = normalizeModel(event.model);
            const eventRev = event.model_rev ?? modelRevAccumulator + 1;
            if (normalized && eventRev >= modelRevAccumulator) {
              patch.model = normalized;
              patch.modelRev = eventRev;
              modelRevAccumulator = eventRev;
            }
          } else {
            reloadModel = true;
          }
        } else if (event.kind === 'view' && event.view) {
          viewsAccumulator = upsertView(viewsAccumulator, event.view);
          patch.views = viewsAccumulator;
          const changedId = event.view_id;
          if (changedId !== null && changedId === viewId) {
            const canApply =
              get().viewId === changedId &&
              get().viewSaveState !== 'dirty' &&
              get().viewSaveState !== 'saving';
            if (!canApply) {
              keepViewEvent();
            } else if (event.data) {
              patch.view = event.view;
              patch.viewData = event.data;
              patch.viewRev = event.view.rev;
            } else {
              const detail = await icepanelApi.view(projectId, changedId);
              if (
                get().viewId === changedId &&
                get().viewSaveState !== 'dirty' &&
                get().viewSaveState !== 'saving'
              ) {
                patch.view = detail.view;
                patch.viewData = detail.data;
                patch.viewRev = detail.view.rev;
              } else if (get().viewId === changedId) {
                keepViewEvent();
              }
            }
          }
        } else if (event.kind === 'view_removed' && event.view_id) {
          viewsAccumulator = viewsAccumulator.filter((item) => item.id !== event.view_id);
          patch.views = viewsAccumulator;
          if (event.view_id === viewId) {
            const page = await icepanelApi.views(projectId);
            viewsAccumulator = page.items;
            patch.views = page.items;
            if (page.items.length > 0) {
              setTimeout(() => void get().openView(page.items[0].id), 0);
            } else {
              patch.viewId = null;
              patch.view = null;
              patch.viewData = null;
            }
          }
        } else if (event.kind === 'project') {
          if (event.project) patch.project = event.project;
        } else if (event.kind === 'member' || event.kind === 'member_removed') {
          const doc = await icepanelApi.project(projectId);
          patch.members = doc.members;
          patch.project = doc.project;
        }
      }

      if (
        reloadModel &&
        modelClean &&
        get().projectId === projectId &&
        get().modelSaveState !== 'dirty' &&
        get().modelSaveState !== 'saving'
      ) {
        const doc = await icepanelApi.project(projectId);
        const currentRev = patch.modelRev ?? get().modelRev;
        if (
          get().projectId === projectId &&
          get().modelSaveState !== 'dirty' &&
          get().modelSaveState !== 'saving' &&
          doc.model.rev >= currentRev
        ) {
          patch.model = doc.model.data;
          patch.modelRev = doc.model.rev;
        }
      }

      if (keepWatermark) patch.watermark = previousWatermark;
      if (get().projectId === projectId) set(patch);
    } catch {
      // Błąd pollingu nie może wywalać okna: spróbujemy następnym razem.
    }
  },

  // --- operacje na modelu (wołane z UI) -------------------------------------------------

  addElementToModel(input) {
    const { model } = get();
    if (!model) return 'brak modelu';
    const result = addElement(model, input);
    if (result.error) return result.error;
    get().commitModel(result.model);
    return null;
  },

  patchElementInModel(id, patch) {
    const { model } = get();
    if (!model) return;
    const result = patchElement(model, id, patch);
    if (result.error) return;
    get().commitModel(result.model);
  },

  removeElements(ids) {
    const { model } = get();
    if (!model) return;
    let next = model;
    for (const id of ids) next = removeElement(next, id);
    get().commitModel(next);
    set({ selection: [], relationSelection: null });
  },

  addRelationToModel(input) {
    const { model } = get();
    if (!model) return 'brak modelu';
    const result = addRelation(model, input);
    if (result.error) return result.error;
    get().commitModel(result.model);
    return null;
  },

  patchRelationInModel(id, patch) {
    const { model } = get();
    if (!model) return;
    get().commitModel(patchRelation(model, id, patch));
  },

  removeRelationFromModel(id) {
    const { model } = get();
    if (!model) return;
    get().commitModel(removeRelation(model, id));
    set({ relationSelection: null });
  },

  /**
   * „Rozmieść automatycznie": liczy układ Canvas (zna rozmiary i granicę)
   * i zapisuje go jako pełny layout widoku — tu jest tylko licznik próśb.
   */
  autoArrange() {
    set({ autoArrangeToken: get().autoArrangeToken + 1 });
  },

  // --- zaznaczanie i narzędzia --------------------------------------------------------------

  setSelection(ids) {
    set({ selection: ids, relationSelection: null });
  },
  toggleSelected(id) {
    const selection = get().selection;
    set({
      selection: selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id],
      relationSelection: null,
    });
  },
  clearSelection() {
    set({ selection: [], relationSelection: null });
  },
  setRelationSelection(relationSelection) {
    set({ relationSelection, selection: [] });
  },
  setTool(tool) {
    set({ tool });
  },
  setViewport(viewport) {
    set({ viewport });
  },

  // --- udostępnianie ---------------------------------------------------------------------------

  async openShare() {
    const { projectId, project } = get();
    if (!projectId || !project) return;
    set({ shareOpen: true });
    if (project.role !== 'owner') {
      set({ people: [] });
      return;
    }
    try {
      const page = await icepanelApi.shareable(projectId);
      set({ people: page.items });
    } catch {
      set({ people: [] });
    }
  },
  closeShare() {
    set({ shareOpen: false });
  },

  async invite(userId, permission) {
    const { projectId, project } = get();
    if (!projectId || project?.role !== 'owner') return;
    const result = await icepanelApi.setMember(projectId, userId, permission);
    set({ members: result.members, project: result.project });
  },

  async revoke(userId) {
    const { projectId, project } = get();
    if (!projectId || project?.role !== 'owner') return;
    const result = await icepanelApi.setMember(projectId, userId, null);
    set({ members: result.members, project: result.project });
  },

  setExportOpen(exportOpen) {
    set({ exportOpen });
  },
  openExport() {
    set({ exportOpen: true });
  },
  setSettingsOpen(settingsOpen) {
    set({ settingsOpen });
  },
  setNewProjectOpen(newProjectOpen) {
    set({ newProjectOpen: newProjectOpen });
  },
  setDependenciesOpen(dependenciesOpen) {
    set({ dependenciesOpen });
  },

  // --- wersje ------------------------------------------------------------------------------------

  async openRevisions(target) {
    const { projectId } = get();
    if (!projectId) return;
    set({ revisionsOpen: true, revisionsTarget: target });
    try {
      const page =
        target === 'model'
          ? await icepanelApi.modelRevisions(projectId)
          : get().viewId !== null
            ? await icepanelApi.viewRevisions(projectId, get().viewId!)
            : { items: [] };
      set({ revisions: page.items });
    } catch {
      set({ revisions: [] });
    }
  },
  closeRevisions() {
    set({ revisionsOpen: false });
  },

  async restoreRevision(revisionId) {
    const { projectId, revisionsTarget, viewId } = get();
    if (!projectId || get().project?.role === 'read') return;
    try {
      if (revisionsTarget === 'model') {
        flushModelTimer();
        invalidateModelSave(projectId);
        const token = modelToken(projectId);
        await icepanelApi.restoreModelRevision(projectId, revisionId, get().modelRev);
        const doc = await icepanelApi.project(projectId);
        if (get().projectId !== projectId || modelToken(projectId) !== token) return;
        set({
          model: doc.model.data,
          modelRev: doc.model.rev,
          modelSaveState: 'saved',
          revisionsOpen: false,
        });
      } else if (viewId !== null) {
        flushViewTimer();
        invalidateViewSave(projectId, viewId);
        const token = viewToken(projectId, viewId);
        await icepanelApi.restoreViewRevision(projectId, viewId, revisionId, get().viewRev);
        const detail = await icepanelApi.view(projectId, viewId);
        if (get().projectId !== projectId || get().viewId !== viewId || viewToken(projectId, viewId) !== token) return;
        set({
          view: detail.view,
          viewData: detail.data,
          viewRev: detail.view.rev,
          viewSaveState: 'saved',
          revisionsOpen: false,
        });
      }
    } catch (error) {
      if (revisionsTarget === 'model' && get().projectId === projectId) {
        if (error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
          set({ modelSaveState: 'conflict', modelConflict: true });
        } else {
          set({ modelSaveState: 'error', modelSaveError: messageOf(error) });
        }
      } else if (revisionsTarget === 'view' && get().projectId === projectId && get().viewId === viewId) {
        if (error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
          set({ viewSaveState: 'conflict', viewConflict: true });
        } else {
          set({ viewSaveState: 'error', viewSaveError: messageOf(error) });
        }
      }
    }
  },
}));

/** Wait until the current document has no pending write, or report that the user must resolve it. */
async function settleModelSave(): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const state = useIcePanel.getState();
    if (state.modelSaveState === 'error' || state.modelSaveState === 'conflict') return false;
    if (state.modelSaveState !== 'dirty' && state.modelSaveState !== 'saving') return true;
    await state.saveModelNow();
  }
  return false;
}

async function settleViewSave(): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const state = useIcePanel.getState();
    if (state.viewSaveState === 'error' || state.viewSaveState === 'conflict') return false;
    if (state.viewSaveState !== 'dirty' && state.viewSaveState !== 'saving') return true;
    await state.saveViewNow();
  }
  return false;
}

// --- autosave ------------------------------------------------------------------------------------

function scheduleModelSave() {
  flushModelTimer();
  modelSaveTimer = setTimeout(() => {
    modelSaveTimer = null;
    void useIcePanel.getState().saveModelNow();
  }, ICEPANEL_PUSH_DEBOUNCE_MS);
}

function flushModelTimer() {
  if (modelSaveTimer !== null) {
    clearTimeout(modelSaveTimer);
    modelSaveTimer = null;
  }
}

function scheduleViewSave() {
  flushViewTimer();
  viewSaveTimer = setTimeout(() => {
    viewSaveTimer = null;
    void useIcePanel.getState().saveViewNow();
  }, ICEPANEL_PUSH_DEBOUNCE_MS);
}

function flushViewTimer() {
  if (viewSaveTimer !== null) {
    clearTimeout(viewSaveTimer);
    viewSaveTimer = null;
  }
}

function upsertView(list: IcePanelView[], view: IcePanelView): IcePanelView[] {
  const index = list.findIndex((item) => item.id === view.id);
  if (index === -1) return [...list, view];
  const next = [...list];
  next[index] = view;
  return next;
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.summary;
  return error instanceof Error ? error.message : 'nieznany błąd';
}

/** Zamykanie okna: niedokończone zapisy jeszcze zdążą. */
export function flushIcePanelSave(): void {
  flushModelTimer();
  flushViewTimer();
  const state = useIcePanel.getState();
  if (state.modelSaveState === 'dirty') void state.saveModelNow();
  if (state.viewSaveState === 'dirty') void state.saveViewNow();
}

/** Stan początkowy store'a — testy wracają do niego przed każdym przypadkiem. */
const INITIAL_STATE: Partial<IcePanelStore> = {
  status: 'idle',
  error: null,
  navigationError: null,
  projects: [],
  listLoaded: false,
  query: '',
  sort: 'updated_desc',
  filter: 'active',
  projectId: null,
  project: null,
  views: [],
  members: [],
  watermark: 0,
  model: null,
  modelRev: 0,
  modelSaveState: 'saved',
  modelSaveError: null,
  modelConflict: false,
  viewId: null,
  view: null,
  viewData: null,
  viewRev: 0,
  viewSaveState: 'saved',
  viewSaveError: null,
  viewConflict: false,
  navStack: [],
  selection: [],
  relationSelection: null,
  tool: 'select',
  viewport: { x: 0, y: 0, zoom: 1 },
  canUndo: false,
  canRedo: false,
  fitViewToken: 0,
  autoArrangeToken: 0,
  shareOpen: false,
  exportOpen: false,
  settingsOpen: false,
  newProjectOpen: false,
  dependenciesOpen: false,
  revisionsOpen: false,
  revisions: [],
  people: [],
};

/** Reset do stanu początkowego: historia i timery, co narastało. */
export function resetIcePanel(): void {
  flushModelTimer();
  flushViewTimer();
  modelSaveTokens.clear();
  viewSaveTokens.clear();
  modelSaveInFlight.clear();
  viewSaveInFlight.clear();
  history.clear();
  useIcePanel.setState(INITIAL_STATE as IcePanelStore);
}

export const ICEPANEL_SYNC = { pollMs: ICEPANEL_POLL_MS };
