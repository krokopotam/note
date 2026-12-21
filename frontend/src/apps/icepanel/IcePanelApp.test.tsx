/**
 * Okno IcePanel sterowane jak przez człowieka: ekran projektów, otwarcie
 * projektu, pasek z okruszkami, eksplorator, inspektor. API jest makiem —
 * chodzi o to, co dzieje się na ekranie.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { icepanelApi } from './icepanelApi';
import { IcePanelApp } from './IcePanelApp';
import { resetIcePanel, useIcePanel } from './icepanelStore';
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

/** jsdom nie ma ResizeObserver; płótno potrzebuje go tylko przy rozmiarze. */
class ResizeObserverStub {
  observe(): void {}

  disconnect(): void {}
}

const api = vi.mocked(icepanelApi);

const project = (overrides: Partial<IcePanelProject> = {}): IcePanelProject => ({
  id: 1,
  name: 'Architektura sklepu',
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

const element = (id: string, kind: IcePanelElement['kind'], extra: Partial<IcePanelElement> = {}): IcePanelElement => ({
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

const model = (): IcePanelModel => ({
  format: 1,
  elements: [
    element('sys', 'software_system', { name: 'Sklep', description: 'Sprzedaż online' }),
    element('con', 'container', { name: 'API', parent_id: 'sys', technology: 'Node.js' }),
    element('per', 'person', { name: 'Klient' }),
  ],
  relations: [],
});

/** Domyślny widok testowy: kontekst (C1) systemu Sklep — z fokusem, żeby
 *  okruszki i badge poziomu miały co pokazywać. */
const viewMeta = (overrides: Partial<IcePanelView> = {}): IcePanelView => ({
  id: 10,
  project_id: 1,
  name: 'Widok 1',
  description: '',
  focus_id: 'sys',
  level: 'c1',
  rev: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-05T10:00:00.000Z',
  updated_by_name: 'ala',
  ...overrides,
});

const viewData = () => ({
  format: 1 as const,
  focus_id: 'sys',
  level: 'c1' as const,
  pinned: [],
  hidden: [],
  layout: {},
  view: { grid: true, snap: true, grid_size: 20 },
});

const doc = (overrides: Partial<IcePanelProjectDoc> = {}): IcePanelProjectDoc => ({
  project: project(),
  views: [viewMeta()],
  members: [],
  model: { data: model(), rev: 1 },
  watermark: 0,
  ...overrides,
});

const detail = (overrides: Partial<IcePanelViewDetail> = {}): IcePanelViewDetail => ({
  view: viewMeta(),
  data: viewData(),
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  resetIcePanel();
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Pełne wejście: aplikacja + otwarty projekt z modelem. */
async function openApp() {
  api.projects.mockResolvedValue({ items: [project()] });
  api.project.mockResolvedValue(doc());
  api.view.mockResolvedValue(detail());
  api.changes.mockResolvedValue({ events: [], watermark: 0, reset: false, project: project() });

  render(<IcePanelApp windowKey="k" appId="icepanel" payload={{}} />);
  await waitFor(() => expect(useIcePanel.getState().status).toBe('ready'));
  await useIcePanel.getState().openProject(1);
  await waitFor(() => expect(useIcePanel.getState().viewId).toBe(10));
}

describe('okno IcePanel', () => {
  it('pokazuje ekran projektów, a po otwarciu — edytor z paskiem i panelami', async () => {
    api.projects.mockResolvedValue({ items: [project()] });
    api.project.mockResolvedValue(doc());
    api.view.mockResolvedValue(detail());
    api.changes.mockResolvedValue({ events: [], watermark: 0, reset: false, project: project() });
    render(<IcePanelApp windowKey="k" appId="icepanel" payload={{}} />);

    expect(await screen.findByTestId('projects-home')).toBeInTheDocument();
    expect(screen.getByText('Architektura sklepu')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Architektura sklepu').closest('button') as HTMLElement);
    await waitFor(() => expect(useIcePanel.getState().projectId).toBe(1));

    expect(screen.getByTestId('icepanel-topbar')).toBeInTheDocument();
    expect(screen.getByTestId('explorer-panel')).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
    expect(screen.getByTestId('save-state')).toBeInTheDocument();
  });

  it('pasek pokazuje okruszki i poziom aktualnego widoku', async () => {
    await openApp();

    // Krajobraz + fokus (sys) jako okruszek, badge poziomu C1.
    const crumbs = screen.getByTestId('breadcrumbs');
    expect(within(crumbs).getByText('Krajobraz')).toBeInTheDocument();
    expect(within(crumbs).getByText('Sklep')).toBeInTheDocument();
    expect(screen.getByTestId('level-badge')).toHaveTextContent('Kontekst (C1)');
  });

  it('eksplorator pokazuje architekturę i zaznacza element po kliknięciu', async () => {
    await openApp();

    const row = screen.getByTestId('explorer-panel').querySelector('[data-element-row="sys"]');
    expect(row).toBeTruthy();
    fireEvent.click(row as HTMLElement);

    await waitFor(() => expect(useIcePanel.getState().selection).toEqual(['sys']));
    // Inspektor pokazuje właściwości zaznaczonego elementu (nazwa w polu).
    const panel = screen.getByTestId('properties-panel');
    expect(within(panel).getByDisplayValue('Sklep')).toBeInTheDocument();
  });

  it('dwuklik w eksploratorze zagłębia się w architekturę elementu', async () => {
    await openApp();
    // Widok C2 fokusu sys nie istnieje — ma powstać.
    api.createView.mockResolvedValue(detail({ view: viewMeta({ id: 11, focus_id: 'sys', level: 'c2' }) }));
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 11, focus_id: 'sys', level: 'c2' }) }));

    const row = screen.getByTestId('explorer-panel').querySelector('[data-element-row="sys"]');
    fireEvent.doubleClick(row as HTMLElement);

    await waitFor(() => expect(api.createView).toHaveBeenCalled());
    await waitFor(() => expect(useIcePanel.getState().viewId).toBe(11));
    expect(screen.getByTestId('level-badge')).toHaveTextContent('Kontenery (C2)');
  });

  it('okruszek „Krajobraz" otwiera widok krajobrazu', async () => {
    await openApp();
    api.createView.mockResolvedValue(detail({ view: viewMeta({ id: 12, level: 'landscape' }) }));
    api.view.mockResolvedValue(detail({ view: viewMeta({ id: 12, level: 'landscape' }) }));

    fireEvent.click(within(screen.getByTestId('breadcrumbs')).getByText('Krajobraz'));
    await waitFor(() => expect(useIcePanel.getState().viewId).toBe(12));
  });

  it('Ctrl+Z cofa zmianę modelu', async () => {
    await openApp();

    useIcePanel.getState().addElementToModel({ kind: 'software_system', name: 'Dodany' });
    expect(useIcePanel.getState().model?.elements).toHaveLength(4);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(useIcePanel.getState().model?.elements).toHaveLength(3));
  });

  it('Delete usuwa zaznaczony element', async () => {
    await openApp();
    useIcePanel.getState().setSelection(['per']);

    fireEvent.keyDown(window, { key: 'Delete' });
    await waitFor(() => expect(useIcePanel.getState().model?.elements).toHaveLength(2));
  });

  it('Viewer nie widzi eksploratora i nie edytuje', async () => {
    api.projects.mockResolvedValue({ items: [project({ role: 'read' })] });
    api.project.mockResolvedValue(
      doc({
        project: project({ role: 'read' }),
        members: [{ user_id: 2, username: 'ola', permission: 'read' }],
      }),
    );
    api.view.mockResolvedValue(detail());
    api.changes.mockResolvedValue({ events: [], watermark: 0, reset: false, project: project({ role: 'read' }) });

    render(<IcePanelApp windowKey="k" appId="icepanel" payload={{}} />);
    await waitFor(() => expect(useIcePanel.getState().status).toBe('ready'));
    await useIcePanel.getState().openProject(1);
    await waitFor(() => expect(useIcePanel.getState().viewId).toBe(10));

    expect(screen.queryByTestId('explorer-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();

    await useIcePanel.getState().openExport();
    expect(await screen.findByTestId('export-dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wczytaj model (JSON)…' })).not.toBeInTheDocument();

    await useIcePanel.getState().openShare();
    expect(await screen.findByTestId('share-dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'odwołaj' })).not.toBeInTheDocument();
    expect(api.shareable).not.toHaveBeenCalled();

    const canvasNode = document.querySelector('[data-node-id="sys"]');
    fireEvent.doubleClick(canvasNode as Element);
    expect(await screen.findByTestId('navigation-error')).toHaveTextContent('nie istnieje');
    expect(api.createView).not.toHaveBeenCalled();
  });

  it('allows adding an external system as a root element', async () => {
    await openApp();
    fireEvent.click(screen.getByTitle('Dodaj element główny'));
    const menu = await screen.findByTestId('explorer-add-menu');
    const external = within(menu).getByRole('menuitem', { name: 'System zewnętrzny' });
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Zewnętrzny system');

    fireEvent.click(external);

    await waitFor(() =>
      expect(
        useIcePanel.getState().model?.elements.some(
          (element) =>
            element.kind === 'external_system' &&
            element.parent_id === null &&
            element.name === 'Zewnętrzny system',
        ),
      ).toBe(true),
    );
    prompt.mockRestore();
  });

  it('renders the person name on the canvas', async () => {
    await openApp();
    act(() => {
      useIcePanel.setState({
        view: viewMeta({ focus_id: null, level: 'landscape' }),
        viewData: { ...viewData(), focus_id: null, level: 'landscape' },
      });
    });

    await waitFor(() => expect(document.querySelector('[data-node-id="per"]')).not.toBeNull());
    const node = document.querySelector('[data-node-id="per"]');
    expect(node).toHaveTextContent('Klient');
  });
});
