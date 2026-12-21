import { describe, expect, it } from 'vitest';
import { makeSignedApp, signInAnother } from './helpers.js';

/**
 * NOTE IcePanel widziany z dwóch przeglądarek: właściciel i zaproszone konta.
 *
 * Najciekawsze twierdzenia są ujemne — projekt, którego nikt nie udostępnił,
 * musi być *nieobecny* (404), a nie tylko zabroniony. Potem jest sedno tej
 * aplikacji: JEDEN model na wiele widoków — zmiana modelu jest globalna i
 * widoki nie duplikują obiektów.
 */
const emptyModel = () => ({ format: 1, elements: [], relations: [] });

const element = (id, extra = {}) => ({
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

const relation = (id, from, to, extra = {}) => ({
  id,
  from,
  to,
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
  ...extra,
});

/** Projekt otwarty: owner + pusty model + domyślny widok. */
const open = async (username = 'ala') => {
  const owner = await makeSignedApp({ username });
  const created = await owner.api.post('/api/icepanel/projects').send({ name: 'Architektura sklepu' });
  expect(created.status).toBe(201);
  const projectId = created.body.project.id;
  const viewId = created.body.views[0].id;
  return { owner, projectId, viewId, doc: created.body };
};

describe('icepanel — projekty', () => {
  it('tworzy projekt od razu z pustym modelem i jednym widokiem', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.post('/api/icepanel/projects').send({ name: 'System płatności' });

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({
      name: 'System płatności',
      role: 'owner',
      member_count: 1,
      member_names: [],
      view_count: 1,
      archived: false,
    });
    expect(res.body.model).toEqual({ data: emptyModel(), rev: 1 });
    expect(res.body.views).toHaveLength(1);
    expect(res.body.views[0]).toMatchObject({ level: 'c1', focus_id: null });
  });

  it('listuje tylko swoje i udostępnione projekty', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });

    const przed = await ola.api.get('/api/icepanel/projects');
    expect(przed.body.items).toHaveLength(0);

    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });

    const po = await ola.api.get('/api/icepanel/projects');
    expect(po.body.items).toHaveLength(1);
    expect(po.body.items[0]).toMatchObject({ id: projectId, role: 'read' });
  });

  it('cudzy projekt jest nieobecny (404), nie zabroniony (403)', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });

    const res = await ola.api.get(`/api/icepanel/projects/${projectId}`);
    expect(res.status).toBe(404);
  });

  it('duplikuje projekt razem z modelem i widokami, bez członkostwa', async () => {
    const { owner, projectId } = await open('marek');
    const model = {
      format: 1,
      elements: [element('sys-1', { name: 'Sklep' })],
      relations: [relation('rel-1', 'sys-1', 'sys-1')],
    };
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: model, base_rev: 1 });
    await owner.api.post(`/api/icepanel/projects/${projectId}/views`).send({ name: 'C2', level: 'c2', focus_id: 'sys-1' });

    const res = await owner.api.post(`/api/icepanel/projects/${projectId}/duplicate`);

    expect(res.status).toBe(201);
    expect(res.body.project.name).toBe('Architektura sklepu (kopia)');
    expect(res.body.model.data).toEqual(model);
    expect(res.body.views).toHaveLength(2);
    expect(res.body.members).toHaveLength(0);
  });

  it('rola nigdy nie pochodzi z ciała żądania', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });

    // Ola próbuje nadać sobie edit ciałem PATCH projektu — rola i tak liczy się z bazy.
    const res = await ola.api.patch(`/api/icepanel/projects/${projectId}`).send({ role: 'owner' });
    expect([200, 400]).toContain(res.status);
    const doc = await ola.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.project.role).toBe('read');
  });
});

describe('icepanel — model architektury', () => {
  it('zapisuje model z kontrolą wersji i podnosi rev', async () => {
    const { owner, projectId } = await open('marek');
    const model = {
      format: 1,
      elements: [element('sys-1', { name: 'Sklep' }), element('per-1', { kind: 'person', name: 'Klient' })],
      relations: [relation('rel-1', 'per-1', 'sys-1', { type: 'uses' })],
    };

    const res = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: model, base_rev: 1 });

    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(2);

    const doc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.model.data).toEqual(model);
    expect(doc.body.model.rev).toBe(2);
  });

  it('zła wersja bazowa to 409 conflict, nie ciche nadpisanie', async () => {
    const { owner, projectId } = await open('marek');
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: { format: 1, elements: [element('sys-1')], relations: [] }, base_rev: 1 });

    const res = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: { format: 1, elements: [element('sys-2')], relations: [] }, base_rev: 1 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('conflict');
  });

  it('odrzuca model z nieznany typem elementu (400)', async () => {
    const { owner, projectId } = await open('marek');

    const res = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: { format: 1, elements: [{ id: 'x', kind: 'smok' }], relations: [] }, base_rev: 1 });

    expect(res.status).toBe(400);
  });

  it('Reader nie zmodyfikuje modelu (403)', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });

    const res = await ola.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: emptyModel(), base_rev: 1 });

    expect(res.status).toBe(403);
  });

  it('trzyma historię wersji modelu i przywróci poprzednią treść', async () => {
    const { owner, projectId } = await open('marek');
    const v1 = { format: 1, elements: [element('sys-1', { name: 'Stary' })], relations: [] };
    const v2 = { format: 1, elements: [element('sys-1', { name: 'Nowy' })], relations: [] };

    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: v1, base_rev: 1 });
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: v2, base_rev: 2 });

    // Dwa zapisy = dwie wersje w historii: pusty model (rev 1) i v1 (rev 2),
    // bo przed KAŻDYM zapisem serwer chowa dotychczasową treść.
    const revisions = await owner.api.get(`/api/icepanel/projects/${projectId}/model/revisions`);
    expect(revisions.body.items).toHaveLength(2);
    expect(revisions.body.items[0].rev).toBe(2);

    const restored = await owner.api.post(
      `/api/icepanel/projects/${projectId}/model/revisions/${revisions.body.items[0].id}/restore`,
    );
    expect(restored.status).toBe(200);

    const doc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.model.data.elements[0].name).toBe('Stary');
    expect(doc.body.model.rev).toBe(4);
  });
});

describe('icepanel — widoki', () => {
  it('tworzy widok z fokusem i poziomem, a fokus zostaje w metadanych', async () => {
    const { owner, projectId } = await open('marek');

    const res = await owner.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send({ name: 'Kontenery sklepu', level: 'c2', focus_id: 'sys-1' });

    expect(res.status).toBe(201);
    expect(res.body.view).toMatchObject({ name: 'Kontenery sklepu', level: 'c2', focus_id: 'sys-1', rev: 1 });
    expect(res.body.data.focus_id).toBe('sys-1');
    expect(res.body.data.layout).toEqual({});
  });

  it('widoki nie duplikują modelu — wszystkie czytają ten sam dokument', async () => {
    const { owner, projectId } = await open('marek');
    const model = {
      format: 1,
      elements: [
        element('sys-1', { name: 'Sklep' }),
        element('con-1', { kind: 'container', name: 'API', parent_id: 'sys-1' }),
      ],
      relations: [],
    };
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: model, base_rev: 1 });
    const v2 = await owner.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send({ name: 'C2', level: 'c2', focus_id: 'sys-1' });
    const v3 = await owner.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send({ name: 'C3 API', level: 'c3', focus_id: 'con-1' });

    // Zmiana nazwy elementu w modelu jest globalna: oba widoki vidzą nowy objaw po odświeżeniu modelu.
    const renamed = {
      ...model,
      elements: model.elements.map((el) => (el.id === 'con-1' ? { ...el, name: 'Bramka API' } : el)),
    };
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: renamed, base_rev: 2 });

    const docA = await owner.api.get(`/api/icepanel/projects/${projectId}/views/${v2.body.view.id}`);
    const docB = await owner.api.get(`/api/icepanel/projects/${projectId}/views/${v3.body.view.id}`);
    // Same dokumenty układu — oba odwołują się do tych samych id elementów.
    expect(docA.body.data.focus_id).toBe('sys-1');
    expect(docB.body.data.focus_id).toBe('con-1');

    const modelDoc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(modelDoc.body.model.data.elements.find((el) => el.id === 'con-1').name).toBe('Bramka API');
  });

  it('zapisuje układ widoku z kontrolą wersji', async () => {
    const { owner, projectId, viewId } = await open('marek');

    const data = {
      format: 1,
      focus_id: null,
      level: 'c1',
      pinned: [],
      hidden: [],
      layout: { 'sys-1': { x: 100, y: 200 } },
      view: { grid: true, snap: true, grid_size: 20 },
    };
    const res = await owner.api
      .put(`/api/icepanel/projects/${projectId}/views/${viewId}`)
      .send({ data, base_rev: 1 });

    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(2);

    const detail = await owner.api.get(`/api/icepanel/projects/${projectId}/views/${viewId}`);
    expect(detail.body.data.layout).toEqual({ 'sys-1': { x: 100, y: 200 } });
  });

  it('zmiana fokusu widoku aktualizuje kolumny i lustro w dokumencie', async () => {
    const { owner, projectId, viewId } = await open('marek');

    const res = await owner.api
      .patch(`/api/icepanel/projects/${projectId}/views/${viewId}`)
      .send({ focus_id: 'sys-1', level: 'c2' });

    expect(res.status).toBe(200);
    expect(res.body.view).toMatchObject({ focus_id: 'sys-1', level: 'c2' });
    expect(res.body.data.focus_id).toBe('sys-1');
    expect(res.body.data.level).toBe('c2');
  });

  it('usuwa widok i raportuje view_removed w logu', async () => {
    const { owner, projectId, viewId } = await open('marek');

    const res = await owner.api.delete(`/api/icepanel/projects/${projectId}/views/${viewId}`);
    expect(res.status).toBe(204);

    const list = await owner.api.get(`/api/icepanel/projects/${projectId}/views`);
    expect(list.body.items).toHaveLength(0);

    const changes = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=0`);
    const removed = changes.body.events.find((event) => event.kind === 'view_removed');
    expect(removed).toBeTruthy();
    expect(removed.view_id).toBe(viewId);
  });

  it('Reader nie tworzy widoku (403)', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });

    const res = await ola.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send({ name: 'C2', level: 'c2' });

    expect(res.status).toBe(403);
  });
});

describe('icepanel — log zmian i synchronizacja', () => {
  it('zmiana modelu jedzie w logu z gotowymi danymi', async () => {
    const { owner, projectId } = await open('marek');
    const model = { format: 1, elements: [element('sys-1', { name: 'Sklep' })], relations: [] };
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: model, base_rev: 1 });

    const changes = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=0`);

    expect(changes.body.reset).toBe(false);
    const event = changes.body.events.find((item) => item.kind === 'model');
    expect(event).toBeTruthy();
    expect(event.model).toEqual(model);
    expect(changes.body.watermark).toBeGreaterThanOrEqual(event.seq);
  });

  it('kursor spod przyciętego logu dostaje reset', async () => {
    const { owner, projectId } = await open('marek');
    // log_floor = 0 na starcie; symulujemy przycięcie ustawiając go nad bieżącym max seq.
    owner.db.prepare('UPDATE icepanel_projects SET log_floor = 9999 WHERE id = ?').run(projectId);

    const changes = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=0`);
    expect(changes.body.reset).toBe(true);
    expect(changes.body.events).toHaveLength(0);
  });

  it('udostępnianie: owner zaprasza, zmiana roli, odwołanie', async () => {
    const { owner, projectId } = await open('marek');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });

    const invited = await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'edit' });
    expect(invited.body.members).toEqual([{ user_id: ola.user.id, username: 'ola', permission: 'edit' }]);

    const changed = await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });
    expect(changed.body.members[0].permission).toBe('read');

    const revoked = await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: null });
    expect(revoked.body.members).toHaveLength(0);

    // Po odwołaniu projekt znowu jest nieobecny.
    const doc = await ola.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.status).toBe(404);
  });

  it('nie da się zaprosić siebie ani usunąć projektu poza właścicielem', async () => {
    const { owner, projectId } = await open('marek');

    const self = await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: owner.user.id, permission: 'edit' });
    expect(self.status).toBe(400);

    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'edit' });
    const deleteByEditor = await ola.api.delete(`/api/icepanel/projects/${projectId}`);
    expect(deleteByEditor.status).toBe(403);
  });
});

describe('icepanel — review regressions', () => {
  it('paginates changes without skipping events after the first 200 rows', async () => {
    const { owner, projectId } = await open('review');
    const insert = owner.db.prepare(
      `INSERT INTO icepanel_events (project_id, kind, payload, actor_id, created_at)
       VALUES (?, 'project', ?, ?, ?)`,
    );
    for (let i = 0; i < 205; i += 1) {
      insert.run(projectId, JSON.stringify({ project: null }), owner.user.id, '2026-01-05T12:00:00.000Z');
    }

    const first = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=0`);
    expect(first.status).toBe(200);
    expect(first.body.events).toHaveLength(200);
    const cursor = first.body.events.at(-1).seq;
    expect(first.body.watermark).toBe(cursor);

    const second = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=${cursor}`);
    expect(second.body.events).toHaveLength(5);
    expect(second.body.events[0].seq).toBe(cursor + 1);
    expect(second.body.watermark).toBe(second.body.events.at(-1).seq);
  });

  it('rejects duplicate ids, broken hierarchy and dangling relations without saving', async () => {
    const { owner, projectId } = await open('review');
    const invalid = {
      format: 1,
      elements: [
        element('dup', { kind: 'container' }),
        element('dup', { kind: 'component', parent_id: 'missing' }),
      ],
      relations: [relation('r', 'dup', 'missing')],
    };

    const response = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: invalid, base_rev: 1 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_error');

    const doc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.model.rev).toBe(1);
    expect(doc.body.model.data.elements).toEqual([]);

    const future = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: { ...emptyModel(), format: 2 }, base_rev: 1 });
    expect(future.status).toBe(400);
  });

  it('requires the current base_rev when restoring a revision', async () => {
    const { owner, projectId } = await open('review');
    const oldModel = { format: 1, elements: [element('sys', { name: 'Stary' })], relations: [] };
    const newModel = { format: 1, elements: [element('sys', { name: 'Nowy' })], relations: [] };
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: oldModel, base_rev: 1 });
    await owner.api.put(`/api/icepanel/projects/${projectId}/model`).send({ data: newModel, base_rev: 2 });
    const revisions = await owner.api.get(`/api/icepanel/projects/${projectId}/model/revisions`);
    const revision = revisions.body.items.find((item) => item.rev === 2);

    const stale = await owner.api
      .post(`/api/icepanel/projects/${projectId}/model/revisions/${revision.id}/restore`)
      .send({ base_rev: 2 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('conflict');

    const restored = await owner.api
      .post(`/api/icepanel/projects/${projectId}/model/revisions/${revision.id}/restore`)
      .send({ base_rev: 3 });
    expect(restored.status).toBe(200);
    const doc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.model.data.elements[0].name).toBe('Stary');
    expect(doc.body.model.rev).toBe(4);
  });

  it('rejects a system nested under a person', async () => {
    const { owner, projectId } = await open('review');
    const invalid = {
      format: 1,
      elements: [
        element('per', { kind: 'person' }),
        element('sys', { kind: 'software_system', parent_id: 'per' }),
      ],
      relations: [],
    };

    const response = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: invalid, base_rev: 1 });
    expect(response.status).toBe(400);
    const doc = await owner.api.get(`/api/icepanel/projects/${projectId}`);
    expect(doc.body.model.data.elements).toEqual([]);
  });

  it('find_or_create is idempotent and read-only users cannot create missing views', async () => {
    const { owner, projectId } = await open('review');
    const input = { name: 'C2', focus_id: 'sys', level: 'c2', find_or_create: true };
    const [first, second] = await Promise.all([
      owner.api.post(`/api/icepanel/projects/${projectId}/views`).send(input),
      owner.api.post(`/api/icepanel/projects/${projectId}/views`).send(input),
    ]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.view.id).toBe(first.body.view.id);
    const views = await owner.api.get(`/api/icepanel/projects/${projectId}/views`);
    expect(views.body.items.filter((view) => view.focus_id === 'sys' && view.level === 'c2')).toHaveLength(1);

    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });
    const existing = await ola.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send(input);
    expect(existing.status).toBe(201);
    expect(existing.body.view.id).toBe(first.body.view.id);
    const missing = await ola.api
      .post(`/api/icepanel/projects/${projectId}/views`)
      .send({ ...input, focus_id: 'other', level: 'c3' });
    expect(missing.status).toBe(403);
  });

  it('marks large model events for a client-side reload', async () => {
    const { owner, projectId } = await open('review');
    const largeModel = {
      format: 1,
      elements: Array.from({ length: 70 }, (_, index) =>
        element(`sys-${index}`, { description: 'x'.repeat(4000) }),
      ),
      relations: [],
    };
    const saved = await owner.api
      .put(`/api/icepanel/projects/${projectId}/model`)
      .send({ data: largeModel, base_rev: 1 });
    expect(saved.status).toBe(200);

    const changes = await owner.api.get(`/api/icepanel/projects/${projectId}/changes?since=0`);
    const event = changes.body.events.find((item) => item.kind === 'model');
    expect(event.model).toBeNull();
    expect(event.model_rev).toBe(2);
  });

  it('allows only the owner to enumerate invitation candidates', async () => {
    const { owner, projectId } = await open('review');
    const ola = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/icepanel/projects/${projectId}/members`)
      .send({ user_id: ola.user.id, permission: 'read' });

    expect((await ola.api.get(`/api/icepanel/projects/${projectId}/shareable`)).status).toBe(403);
    const ownerResponse = await owner.api.get(`/api/icepanel/projects/${projectId}/shareable`);
    expect(ownerResponse.status).toBe(200);
    expect(ownerResponse.body.items).toEqual(expect.arrayContaining([{ id: ola.user.id, username: 'ola' }]));
  });
});
