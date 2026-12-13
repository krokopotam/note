import { request } from '../../api/client';
import type {
  ArchitectChanges,
  ArchitectCustomShape,
  ArchitectDiagram,
  ArchitectDiagramCreateInput,
  ArchitectDiagramData,
  ArchitectDiagramDetail,
  ArchitectMember,
  ArchitectProject,
  ArchitectProjectDoc,
  ArchitectRevision,
  ArchitectSaveResult,
  ArchitectShareableUsers,
} from '../../api/types';

/**
 * Każdy request, który robi okno Architekta, w jednym miejscu — komponenty
 * nie znają URL-i, a testy podstawiają ten moduł zamiast sieci (tak jak
 * workspaceApi).
 */
export const architectApi = {
  projects: (params: { q?: string; sort?: string; filter?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.sort) query.set('sort', params.sort);
    if (params.filter) query.set('filter', params.filter);
    const suffix = query.toString();
    return request<{ items: ArchitectProject[] }>(`/architect/projects${suffix ? `?${suffix}` : ''}`);
  },

  createProject: (input: { name?: string; description?: string } = {}) =>
    request<ArchitectProjectDoc>('/architect/projects', { method: 'POST', body: input }),

  project: (projectId: number) => request<ArchitectProjectDoc>(`/architect/projects/${projectId}`),

  patchProject: (projectId: number, patch: { name?: string; description?: string; archived?: boolean }) =>
    request<ArchitectProject>(`/architect/projects/${projectId}`, { method: 'PATCH', body: patch }),

  removeProject: (projectId: number) =>
    request<void>(`/architect/projects/${projectId}`, { method: 'DELETE' }),

  duplicateProject: (projectId: number) =>
    request<ArchitectProjectDoc>(`/architect/projects/${projectId}/duplicate`, { method: 'POST' }),

  setFavorite: (projectId: number, favorite: boolean) =>
    request<ArchitectProject>(`/architect/projects/${projectId}/favorite`, {
      method: 'PUT',
      body: { favorite },
    }),

  shareable: (projectId: number) =>
    request<ArchitectShareableUsers>(`/architect/projects/${projectId}/shareable`),

  setMember: (projectId: number, userId: number, permission: 'read' | 'edit' | null) =>
    request<{ project: ArchitectProject; members: ArchitectMember[] }>(
      `/architect/projects/${projectId}/members`,
      { method: 'PUT', body: { user_id: userId, permission } },
    ),

  diagrams: (projectId: number) =>
    request<{ items: ArchitectDiagram[] }>(`/architect/projects/${projectId}/diagrams`),

  createDiagram: (projectId: number, input: ArchitectDiagramCreateInput) =>
    request<ArchitectDiagramDetail>(`/architect/projects/${projectId}/diagrams`, {
      method: 'POST',
      body: input,
    }),

  diagram: (projectId: number, diagramId: number) =>
    request<ArchitectDiagramDetail>(`/architect/projects/${projectId}/diagrams/${diagramId}`),

  patchDiagram: (projectId: number, diagramId: number, patch: { name?: string; description?: string }) =>
    request<ArchitectDiagramDetail>(`/architect/projects/${projectId}/diagrams/${diagramId}`, {
      method: 'PATCH',
      body: patch,
    }),

  removeDiagram: (projectId: number, diagramId: number) =>
    request<void>(`/architect/projects/${projectId}/diagrams/${diagramId}`, { method: 'DELETE' }),

  /**
   * Zapis diagramu. Conflict (409) leci przez ApiError jak każdy inny błąd —
   * store łapie go po kodzie i proponuje człowiekowi wybór.
   */
  saveDiagram: (projectId: number, diagramId: number, data: ArchitectDiagramData, baseRev: number) =>
    request<ArchitectSaveResult>(`/architect/projects/${projectId}/diagrams/${diagramId}`, {
      method: 'PUT',
      body: { data, base_rev: baseRev },
    }),

  revisions: (projectId: number, diagramId: number) =>
    request<{ items: ArchitectRevision[] }>(
      `/architect/projects/${projectId}/diagrams/${diagramId}/revisions`,
    ),

  restoreRevision: (projectId: number, diagramId: number, revisionId: number) =>
    request<ArchitectSaveResult>(
      `/architect/projects/${projectId}/diagrams/${diagramId}/revisions/${revisionId}/restore`,
      { method: 'POST' },
    ),

  changes: (projectId: number, since: number) =>
    request<ArchitectChanges>(`/architect/projects/${projectId}/changes?since=${since}`),

  presence: (projectId: number, diagramId: number, x: number | null, y: number | null) =>
    request<void>(`/architect/projects/${projectId}/diagrams/${diagramId}/presence`, {
      method: 'PUT',
      body: { x, y },
    }),

  shapes: (projectId: number) =>
    request<{ items: ArchitectCustomShape[] }>(`/architect/projects/${projectId}/shapes`),

  putShapes: (projectId: number, shapes: ArchitectCustomShape[]) =>
    request<{ items: ArchitectCustomShape[] }>(`/architect/projects/${projectId}/shapes`, {
      method: 'PUT',
      body: { shapes },
    }),
};