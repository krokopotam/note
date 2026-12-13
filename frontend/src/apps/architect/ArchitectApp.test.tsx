/**
 * Okno Architekta sterowane jak przez człowieka: lista projektów, założenie
 * nowego, pasek górny, status zapisu i cofanie. API jest makiem — chodzi o to,
 * co dzieje się na ekranie.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { architectApi } from './architectApi';
import { ArchitectApp } from './ArchitectApp';
import { resetArchitect, useArchitect } from './architectStore';
import { emptyDiagram } from './model';
import type {
  ArchitectDiagramDetail,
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
  name: 'Architektura sklepu',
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

const doc = (overrides: Partial<ArchitectProjectDoc> = {}): ArchitectProjectDoc => ({
  project: project(),
  diagrams: [
    {
      id: 10,
      project_id: 1,
      name: 'Diagram 1',
      description: '',
      rev: 1,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-05T10:00:00.000Z',
      updated_by_name: 'ala',
    },
  ],
  members: [],
  shapes: [],
  watermark: 0,
  ...overrides,
});

const detail = (overrides: Partial<ArchitectDiagramDetail> = {}): ArchitectDiagramDetail => ({
  diagram: doc().diagrams[0],
  data: emptyDiagram(),
  ...overrides,
});

beforeEach(() => {
  resetArchitect();
  vi.clearAllMocks();
  api.changes.mockResolvedValue({ events: [], watermark: 0, reset: false, project: project(), presence: [] });
});

describe('ArchitectApp — lista projektów', () => {
  it('wita listą projektów i wyszukiwarką', async () => {
    api.projects.mockResolvedValue({ items: [project(), project({ id: 2, name: 'Drugi' })] });
    render(<ArchitectApp windowKey="w" appId="architect" payload={{}} />);

    expect(await screen.findByText('NOTE Architect')).toBeTruthy();
    expect(await screen.findByText('Architektura sklepu')).toBeTruthy();
    expect(screen.getByText('Drugi')).toBeTruthy();
    expect(screen.getByPlaceholderText('Szukaj projektów…')).toBeTruthy();
  });

  it('pusty stan proponuje pierwszy projekt', async () => {
    api.projects.mockResolvedValue({ items: [] });
    render(<ArchitectApp windowKey="w" appId="architect" payload={{}} />);

    expect(await screen.findByText('Nie masz jeszcze żadnego projektu.')).toBeTruthy();
  });

  it('otwarcie projektu wchodzi do edytora z paskiem i diagramiem', async () => {
    api.projects.mockResolvedValue({ items: [project()] });
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
    render(<ArchitectApp windowKey="w" appId="architect" payload={{}} />);

    fireEvent.click(await screen.findByText('Architektura sklepu'));

    expect(await screen.findByTestId('architect-topbar')).toBeTruthy();
    expect(await screen.findByTestId('library-panel')).toBeTruthy();
    expect(await screen.findByTestId('properties-panel')).toBeTruthy();
    const save = await screen.findByTestId('save-state');
    expect(save.textContent).toContain('Zapisano');
  });
});

describe('ArchitectApp — edycja', () => {
  beforeEach(async () => {
    api.project.mockResolvedValue(doc());
    api.diagram.mockResolvedValue(detail());
  });

  const openEditor = async () => {
    api.projects.mockResolvedValue({ items: [project()] });
    render(<ArchitectApp windowKey="w" appId="architect" payload={{}} />);
    fireEvent.click(await screen.findByText('Architektura sklepu'));
    await screen.findByTestId('architect-topbar');
  };

  it('zmiana w modelu zmienia status zapisu, a zapis gasi status', async () => {
    await openEditor();

    const { addNode } = await import('./model');
    useArchitect.getState().commit(
      addNode(useArchitect.getState().data!, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 0, 0).data,
    );
    expect((await screen.findByTestId('save-state')).textContent).toContain('niezapisane zmiany');

    api.saveDiagram.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });
    fireEvent.click(screen.getByTitle('Zapisz (Ctrl+S)'));

    await waitFor(() => {
      expect(screen.getByTestId('save-state').textContent).toContain('Zapisano');
    });
  });

  it('cofnij i ponów są nieaktywne na czysto i budzą się po zmianie', async () => {
    await openEditor();

    const undo = screen.getByTitle('Cofnij (Ctrl+Z)');
    expect((undo as HTMLButtonElement).disabled).toBe(true);

    const { addNode } = await import('./model');
    useArchitect.getState().commit(
      addNode(useArchitect.getState().data!, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 0, 0).data,
    );

    await waitFor(() => {
      expect((screen.getByTitle('Cofnij (Ctrl+Z)') as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTitle('Cofnij (Ctrl+Z)'));
    await waitFor(() => {
      expect((screen.getByTitle('Ponów (Ctrl+Y)') as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it('Viewer nie widzi biblioteki ani przycisków zapisu', async () => {
    const readOnlyProject = project({ role: 'read' });
    api.project.mockResolvedValue(doc({ project: readOnlyProject }));
    api.diagram.mockResolvedValue(detail());
    api.projects.mockResolvedValue({ items: [readOnlyProject] });
    // Polling oddaje projekt „tak, jak go widzi pytający” — dla Viewera to read.
    api.changes.mockResolvedValue({ events: [], watermark: 0, reset: false, project: readOnlyProject, presence: [] });
    render(<ArchitectApp windowKey="w" appId="architect" payload={{}} />);

    fireEvent.click(await screen.findByText('Architektura sklepu'));

    await screen.findByTestId('architect-topbar');
    expect(screen.queryByTestId('library-panel')).toBeNull();
  });

  it('panel warstw pokazuje warstwy diagramu', async () => {
    await openEditor();
    expect(await screen.findByTestId('layers-panel')).toBeTruthy();
    expect(screen.getByText(/Domyślna/)).toBeTruthy();
  });

  it('inspektor: selektor boków wskazuje rogi i zapisuje wybór', async () => {
    await openEditor();
    const { addEdge, addNode } = await import('./model');
    const a = addNode(useArchitect.getState().data!, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 0, 0);
    const b = addNode(a.data, { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' }, 300, 0);
    const made = addEdge(b.data, a.node.id, b.node.id);
    useArchitect.getState().commit(made.data);
    useArchitect.getState().setEdgeSelection([made.edge.id]);

    const panel = await screen.findByTestId('properties-panel');
    const entrySide = within(panel).getByLabelText('Bok wejścia') as HTMLSelectElement;
    expect(within(entrySide).getByText('Róg prawy dolny')).toBeTruthy();
    expect(within(entrySide).getByText('Róg lewy górny')).toBeTruthy();
    expect(within(entrySide).getByText('Góra — 1/4 od lewej')).toBeTruthy();
    expect(within(entrySide).getByText('Prawo — 3/4 od góry')).toBeTruthy();

    fireEvent.change(entrySide, { target: { value: 'se' } });
    let edge = useArchitect.getState().data!.edges.find((item) => item.id === made.edge.id)!;
    expect(edge.to_side).toBe('se');

    fireEvent.change(entrySide, { target: { value: 'n1' } });
    edge = useArchitect.getState().data!.edges.find((item) => item.id === made.edge.id)!;
    expect(edge.to_side).toBe('n1');
  });

  it('inspektor po zaznaczeniu węzła pokazuje jego właściwości', async () => {
    await openEditor();

    const { addNode } = await import('./model');
    const result = addNode(
      useArchitect.getState().data!,
      { id: 'postgres', base: 'cylinder', category: 'database', w: 120, h: 90, fill: '#d9f2e3' },
      10,
      10,
    );
    useArchitect.getState().commit(result.data);
    useArchitect.getState().setSelection([result.node.id]);

    const panel = await screen.findByTestId('properties-panel');
    expect(within(panel).getByText('PostgreSQL')).toBeTruthy();
    expect(within(panel).getByDisplayValue('postgres')).toBeTruthy();
  });

  it('inspektor: położenie tekstu nad/pod elementem zapisuje się w węźle', async () => {
    await openEditor();

    const { addNode } = await import('./model');
    const result = addNode(
      useArchitect.getState().data!,
      { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' },
      10,
      10,
    );
    useArchitect.getState().commit(result.data);
    useArchitect.getState().setSelection([result.node.id]);

    const panel = await screen.findByTestId('properties-panel');
    const posSelect = within(panel).getByLabelText('Położenie tekstu') as HTMLSelectElement;
    expect(posSelect.value).toBe('center'); // brak pola = środek
    expect(within(posSelect).getByText('Nad elementem')).toBeTruthy();
    expect(within(posSelect).getByText('Pod elementem')).toBeTruthy();

    fireEvent.change(posSelect, { target: { value: 'top' } });
    let node = useArchitect.getState().data!.nodes.find((item) => item.id === result.node.id)!;
    expect(node.text_pos).toBe('top');

    fireEvent.change(posSelect, { target: { value: 'bottom' } });
    node = useArchitect.getState().data!.nodes.find((item) => item.id === result.node.id)!;
    expect(node.text_pos).toBe('bottom');
  });

  it('autozapis nie odznacza elementu, który właśnie edytuję w inspektorze', async () => {
    await openEditor();

    const { addNode } = await import('./model');
    const result = addNode(
      useArchitect.getState().data!,
      { id: 'rect', base: 'rect', category: 'basic', w: 100, h: 60, fill: '#eee' },
      10,
      10,
    );
    useArchitect.getState().commit(result.data);
    useArchitect.getState().setSelection([result.node.id]);

    const panel = await screen.findByTestId('properties-panel');
    const nameInput = within(panel).getByLabelText('Nazwa') as HTMLInputElement;
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: 'Brama API' } });
    expect((await screen.findByTestId('save-state')).textContent).toContain('niezapisane zmiany');

    api.saveDiagram.mockResolvedValue({ rev: 2, updated_at: '2026-01-05T11:00:00.000Z' });
    await useArchitect.getState().saveNow();
    await waitFor(() => expect(screen.getByTestId('save-state').textContent).toContain('Zapisano'));

    // Polling oddaje echo własnego zapisu — człowiek nadal edytuje ten sam węzeł.
    api.changes.mockResolvedValue({
      events: [
        {
          seq: 1,
          kind: 'diagram',
          diagram_id: 10,
          diagram: { ...doc().diagrams[0], rev: 2 },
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

    const livePanel = await screen.findByTestId('properties-panel');
    expect(within(livePanel).getByLabelText('Nazwa')).toBeTruthy();
    expect((within(livePanel).getByLabelText('Nazwa') as HTMLInputElement).value).toBe('Brama API');
    expect(document.activeElement).toBe(within(livePanel).getByLabelText('Nazwa'));
  });
  it('przycisk motywu w górnym pasku: menu z czterema paletami i przełączenie', async () => {
    await openEditor();

    fireEvent.click(screen.getByLabelText('Motyw'));
    expect(screen.getByRole('menu', { name: 'Motyw' })).toBeTruthy();
    expect(screen.getByRole('menuitemradio', { name: /Jasny/ })).toBeTruthy();
    expect(screen.getByRole('menuitemradio', { name: /Sepia/ })).toBeTruthy();
    expect(screen.getByRole('menuitemradio', { name: /Blueszkic/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitemradio', { name: /Sepia/ }));
    expect(useArchitect.getState().theme).toBe('sepia');
    expect(screen.queryByRole('menu')).toBeNull();

    // ponownie otwarte: aktualny motyw odhaczony, Escape zamyka
    fireEvent.click(screen.getByLabelText('Motyw'));
    const sepia = screen.getByRole('menuitemradio', { name: /Sepia/ });
    expect(sepia.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    useArchitect.getState().setTheme('dark');
  });
});
