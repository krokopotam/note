import { request } from '../../api/client';
import type {
  IcePanelChanges,
  IcePanelMember,
  IcePanelModel,
  IcePanelProject,
  IcePanelProjectDoc,
  IcePanelRevision,
  IcePanelSaveResult,
  IcePanelShareableUsers,
  IcePanelView,
  IcePanelViewData,
  IcePanelViewDetail,
} from '../../api/types';

/**
 * Każdy request, który robi okno IcePanel, w jednym miejscu — komponenty nie
 * znają URL-i, a testy podstawiają ten moduł zamiast sieci (tak jak
 * architectApi). Kontrakt: ten sam niż w `@note/shared`, frontend wywiera z niego typy.
 */
export const icepanelApi = {
  projects: (params: { q?: string; sort?: string; filter?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.sort) query.set('sort', params.sort);
    if (params.filter) query.set('filter', params.filter);
    const suffix = query.toString();
    return request<{ items: IcePanelProject[] }>(`/icepanel/projects${suffix ? `?${suffix}` : ''}`);
  },

  createProject: (input: { name?: string; description?: string } = {}) =>
    request<IcePanelProjectDoc>('/icepanel/projects', { method: 'POST', body: input }),

  project: (projectId: number) => request<IcePanelProjectDoc>(`/icepanel/projects/${projectId}`),

  patchProject: (projectId: number, patch: { name?: string; description?: string; archived?: boolean }) =>
    request<IcePanelProject>(`/icepanel/projects/${projectId}`, { method: 'PATCH', body: patch }),

  removeProject: (projectId: number) =>
    request<void>(`/icepanel/projects/${projectId}`, { method: 'DELETE' }),

  duplicateProject: (projectId: number) =>
    request<IcePanelProjectDoc>(`/icepanel/projects/${projectId}/duplicate`, { method: 'POST' }),

  setFavorite: (projectId: number, favorite: boolean) =>
    request<IcePanelProject>(`/icepanel/projects/${projectId}/favorite`, {
      method: 'PUT',
      body: { favorite },
    }),

  shareable: (projectId: number) =>
    request<IcePanelShareableUsers>(`/icepanel/projects/${projectId}/shareable`),

  setMember: (projectId: number, userId: number, permission: 'read' | 'edit' | null) =>
    request<{ project: IcePanelProject; members: IcePanelMember[] }>(
      `/icepanel/projects/${projectId}/members`,
      { method: 'PUT', body: { user_id: userId, permission } },
    ),

  // --- model architektury ------------------------------------------------------

  /** Zapis modelu: dane + wersja bazowa. 409 conflict leci przez ApiError. */
  saveModel: (projectId: number, data: IcePanelModel, baseRev: number) =>
    request<IcePanelSaveResult>(`/icepanel/projects/${projectId}/model`, {
      method: 'PUT',
      body: { data, base_rev: baseRev },
    }),

  modelRevisions: (projectId: number) =>
    request<{ items: IcePanelRevision[] }>(`/icepanel/projects/${projectId}/model/revisions`),

  restoreModelRevision: (projectId: number, revisionId: number, baseRev?: number) =>
    request<IcePanelSaveResult>(
      `/icepanel/projects/${projectId}/model/revisions/${revisionId}/restore`,
      { method: 'POST', body: baseRev === undefined ? undefined : { base_rev: baseRev } },
    ),

  // --- widoki -------------------------------------------------------------------

  views: (projectId: number) => request<{ items: IcePanelView[] }>(`/icepanel/projects/${projectId}/views`),

  createView: (
    projectId: number,
    input: { name?: string; description?: string; focus_id?: string | null; level?: string },
    findOrCreate = false,
  ) =>
    request<IcePanelViewDetail>(`/icepanel/projects/${projectId}/views`, {
      method: 'POST',
      body: { ...input, ...(findOrCreate ? { find_or_create: true } : {}) },
    }),

  view: (projectId: number, viewId: number) =>
    request<IcePanelViewDetail>(`/icepanel/projects/${projectId}/views/${viewId}`),

  patchView: (
    projectId: number,
    viewId: number,
    patch: { name?: string; description?: string; focus_id?: string | null; level?: string },
  ) =>
    request<IcePanelViewDetail>(`/icepanel/projects/${projectId}/views/${viewId}`, {
      method: 'PATCH',
      body: patch,
    }),

  removeView: (projectId: number, viewId: number) =>
    request<void>(`/icepanel/projects/${projectId}/views/${viewId}`, { method: 'DELETE' }),

  saveView: (projectId: number, viewId: number, data: IcePanelViewData, baseRev: number) =>
    request<IcePanelSaveResult>(`/icepanel/projects/${projectId}/views/${viewId}`, {
      method: 'PUT',
      body: { data, base_rev: baseRev },
    }),

  viewRevisions: (projectId: number, viewId: number) =>
    request<{ items: IcePanelRevision[] }>(`/icepanel/projects/${projectId}/views/${viewId}/revisions`),

  restoreViewRevision: (projectId: number, viewId: number, revisionId: number, baseRev?: number) =>
    request<IcePanelSaveResult>(
      `/icepanel/projects/${projectId}/views/${viewId}/revisions/${revisionId}/restore`,
      { method: 'POST', body: baseRev === undefined ? undefined : { base_rev: baseRev } },
    ),

  // --- synchronizacja --------------------------------------------------------------

  changes: (projectId: number, since: number) =>
    request<IcePanelChanges>(`/icepanel/projects/${projectId}/changes?since=${since}`),
};
