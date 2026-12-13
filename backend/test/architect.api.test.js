import { describe, expect, it } from 'vitest';
import {
  ARCHITECT_DEFAULT_DIAGRAM_NAME,
  ARCHITECT_DEFAULT_PROJECT_NAME,
} from '@note/shared';
import { makeSignedApp, signInAnother } from './helpers.js';

/**
 * NOTE Architect widziany z dwóch przeglądarek: właściciel i zaproszone konta,
 * na jednym serwerze, z niczym wspólnym poza ciasteczkami sesji.
 *
 * Najciekawsze twierdzenia są ujemne — projekt, którego nikt nie udostępnił,
 * musi być *nieobecny* (404), a nie tylko zabroniony, i rola nigdy nie może
 * pochodzić z ciała żądania.
 */
const emptyData = () => ({
  format: 1,
  nodes: [],
  edges: [],
  layers: [{ id: 'default', name: 'Domyślna', visible: true, locked: false }],
  view: { grid: true, snap: true, grid_size: 20 },
});

const node = (id, extra = {}) => ({
  id,
  shape: 'postgres',
  base: 'cylinder',
  category: 'database',
  x: 10,
  y: 20,
  w: 140,
  h: 70,
  text: id,
  ...extra,
});

const edge = (id, from, to, extra = {}) => ({
  id,
  from,
  to,
  from_side: 'auto',
  to_side: 'auto',
  style: 'orthogonal',
  start_head: 'none',
  end_head: 'arrow',
  dashed: false,
  color: '',
  width: 1.5,
  label: '',
  label_t: 0.5,
  layer_id: 'default',
  waypoints: [],
  props: {},
  custom_fields: [],
  ...extra,
});

/** Projekt otwarty: owner + jedno udostępnienie + diagram z danymi. */
const open = async () => {
  const owner = await makeSignedApp({ username: 'marek' });
  const created = await owner.api.post('/api/architect/projects').send({ name: 'Architektura sklepu' });
  const projectId = created.body.project.id;
  const diagramId = created.body.diagrams[0].id;
  return { owner, projectId, diagramId, doc: created.body };
};

describe('architect — projekty', () => {
  it('tworzy projekt od razu z pierwszym pustym diagramiem', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.post('/api/architect/projects').send({ name: 'System płatności' });

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({
      name: 'System płatności',
      role: 'owner',
      member_count: 1,
      member_names: [],
      diagram_count: 1,
      archived: false,
      favorite: false,
    });
    expect(res.body.diagrams).toHaveLength(1);
    expect(res.body.diagrams[0].name).toBe(ARCHITECT_DEFAULT_DIAGRAM_NAME);
    expect(res.body.diagrams[0].rev).toBe(1);
    expect(res.body.members).toEqual([]);
    expect(res.body.shapes).toEqual([]);
    expect(res.body.watermark).toBeTypeOf('number');
  });

  it('nazywa bezimienny projekt, zamiast zostawiać okno bez nazwy', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.post('/api/architect/projects').send({});

    expect(res.body.project.name).toBe(ARCHITECT_DEFAULT_PROJECT_NAME);
  });

  it('listuje własne projekty z rolą i liczbami, z filtrem i sortem', async () => {
    const { owner, projectId } = await open();
    await owner.api.post('/api/architect/projects').send({ name: 'Drugi' });

    const list = await owner.api.get('/api/architect/projects');

    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.every((item) => item.role === 'owner')).toBe(true);
    // Najświeższy change na górze.
    expect(list.body.items.map((item) => item.id)).toEqual([2, projectId]);

    const byName = await owner.api.get('/api/architect/projects?sort=name_asc');
    expect(byName.body.items.map((item) => item.name)).toEqual(['Architektura sklepu', 'Drugi']);

    const searched = await owner.api.get('/api/architect/projects?q=sklepu');
    expect(searched.body.items.map((item) => item.id)).toEqual([projectId]);
  });

  it('zmienia nazwę i opis, ale archiwum należy się właścicielowi', async () => {
    const { owner, projectId } = await open();

    const patch = await owner.api
      .patch(`/api/architect/projects/${projectId}`)
      .send({ name: 'Nowa nazwa', description: 'Opis projektu' });
    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({ name: 'Nowa nazwa', description: 'Opis projektu' });

    const archive = await owner.api.patch(`/api/architect/projects/${projectId}`).send({ archived: true });
    expect(archive.body.archived).toBe(true);
    // Zarchiwizowany znika z domyślnego widoku, ale nie z bazy.
    const active = await owner.api.get('/api/architect/projects');
    expect(active.body.items).toHaveLength(0);
    const archived = await owner.api.get('/api/architect/projects?filter=archived');
    expect(archived.body.items).toHaveLength(1);
  });

  it('duplikuje projekt z diagramami, ale bez członkostwa', async () => {
    const { owner, projectId, diagramId } = await open();
    await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { ...emptyData(), nodes: [node('n1')] } });

    const copy = await owner.api.post(`/api/architect/projects/${projectId}/duplicate`);

    expect(copy.status).toBe(201);
    expect(copy.body.project.name).toBe('Architektura sklepu (kopia)');
    expect(copy.body.project.role).toBe('owner');
    expect(copy.body.members).toEqual([]);
    const detail = await owner.api.get(
      `/api/architect/projects/${copy.body.project.id}/diagrams/${copy.body.diagrams[0].id}`,
    );
    expect(detail.body.data.nodes).toHaveLength(1);
  });

  it('usuwa projekt tylko właścicielowi, razem z zawartością', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });

    const forbidden = await editor.api.delete(`/api/architect/projects/${projectId}`);
    expect(forbidden.status).toBe(403);

    const removed = await owner.api.delete(`/api/architect/projects/${projectId}`);
    expect(removed.status).toBe(204);
    const gone = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(gone.status).toBe(404);
  });

  it('pamięta ulubione osobno dla każdej osoby', async () => {
    const { owner, projectId } = await open();
    const other = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: other.user.id, permission: 'read' });

    await owner.api.put(`/api/architect/projects/${projectId}/favorite`).send({ favorite: true });

    const mine = await owner.api.get('/api/architect/projects?filter=favorites');
    expect(mine.body.items.map((item) => item.id)).toEqual([projectId]);
    const theirs = await other.api.get('/api/architect/projects?filter=favorites');
    expect(theirs.body.items).toHaveLength(0);
  });
});

describe('architect — diagramy', () => {
  it('zapisuje dane i podnosi wersję', async () => {
    const { owner, projectId, diagramId } = await open();

    const data = {
      ...emptyData(),
      nodes: [node('n1'), node('n2', { x: 300 })],
      edges: [edge('e1', 'n1', 'n2', { label: 'TCP : 5432' })],
      layers: [
        { id: 'default', name: 'Domyślna', visible: true, locked: false },
        { id: 'l2', name: 'Sieć', visible: true, locked: false },
      ],
    };
    const res = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data });

    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(2);

    const detail = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(detail.body.data.nodes).toHaveLength(2);
    expect(detail.body.data.edges[0].label).toBe('TCP : 5432');
    expect(detail.body.diagram.rev).toBe(2);
  });

  it('przyjmuje kotwice rogów, stare boki i odrzuca wartości spoza listy', async () => {
    const { owner, projectId, diagramId } = await open();
    const corner = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 1,
        data: {
          ...emptyData(),
          nodes: [node('n1'), node('n2', { x: 300 })],
          edges: [edge('e1', 'n1', 'n2', { from_side: 'se', to_side: 'nw' })],
        },
      });
    expect(corner.status).toBe(200);
    const saved = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(saved.body.data.edges[0]).toMatchObject({ from_side: 'se', to_side: 'nw' });

    // stare dane (boki/auto) przechodzą jak zawsze — enum tylko poszerzony
    const legacy = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 2,
        data: {
          ...emptyData(),
          nodes: [node('n1'), node('n2', { x: 300 })],
          edges: [edge('e1', 'n1', 'n2', { from_side: 'auto', to_side: 'e' })],
        },
      });
    expect(legacy.status).toBe(200);

    // literówka poza enumem wciąż dostaje 400, nie ciche 200
    const bogus = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 3,
        data: {
          ...emptyData(),
          nodes: [node('n1'), node('n2', { x: 300 })],
          edges: [edge('e1', 'n1', 'n2', { to_side: 'sse' })],
        },
      });
    expect(bogus.status).toBe(400);
  });

  it('przyjmuje kotwice ćwierciowe boku i odrzuca nieistniejące', async () => {
    const { owner, projectId, diagramId } = await open();
    const quarter = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 1,
        data: {
          ...emptyData(),
          nodes: [node('n1'), node('n2', { x: 300 })],
          edges: [edge('e1', 'n1', 'n2', { from_side: 'e1', to_side: 'n1' })],
        },
      });
    expect(quarter.status).toBe(200);
    const saved = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(saved.body.data.edges[0]).toMatchObject({ from_side: 'e1', to_side: 'n1' });

    const bogus = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 2,
        data: {
          ...emptyData(),
          nodes: [node('n1'), node('n2', { x: 300 })],
          edges: [edge('e1', 'n1', 'n2', { to_side: 'n7' })],
        },
      });
    expect(bogus.status).toBe(400);
  });

  it('przyjmuje położenie tekstu węzła i odrzuca wartości spoza listy', async () => {
    const { owner, projectId, diagramId } = await open();
    const saved = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({
        base_rev: 1,
        data: {
          ...emptyData(),
          nodes: [node('n1', { text_pos: 'top' }), node('n2', { x: 300, text_pos: 'bottom' })],
        },
      });
    expect(saved.status).toBe(200);
    const read = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(read.body.data.nodes[0].text_pos).toBe('top');
    expect(read.body.data.nodes[1].text_pos).toBe('bottom');

    const bogus = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 2, data: { ...emptyData(), nodes: [node('n1', { text_pos: 'obok' })] } });
    expect(bogus.status).toBe(400);
  });

  it('odrzuca zapis na nieaktualnej wersji konfliktem, nie cichym nadpisaniem', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });

    // Oba okna widzą wersję 1; pierwsze zapisuje, drugie potyka się o konflikt.
    const first = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { ...emptyData(), nodes: [node('n1')] } });
    expect(first.status).toBe(200);

    const second = await editor.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { ...emptyData(), nodes: [node('n2')] } });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('conflict');

    // Praca pierwszej osoby jest nietknięta.
    const detail = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(detail.body.data.nodes.map((item) => item.id)).toEqual(['n1']);
  });

  it('trzyma wersje do przywrócenia', async () => {
    const { owner, projectId, diagramId } = await open();
    await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { ...emptyData(), nodes: [node('pierwszy')] } });
    await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 2, data: { ...emptyData(), nodes: [node('drugi')] } });

    const revisions = await owner.api.get(
      `/api/architect/projects/${projectId}/diagrams/${diagramId}/revisions`,
    );
    expect(revisions.status).toBe(200);
    // Każdy zapis chowa PRZED sobą starą treść: po dwóch zapisach są dwie wersje.
    expect(revisions.body.items.map((item) => item.rev)).toEqual([2, 1]);

    const restore = await owner.api.post(
      `/api/architect/projects/${projectId}/diagrams/${diagramId}/revisions/${revisions.body.items[0].id}/restore`,
    );
    expect(restore.status).toBe(200);
    // Przywrócenie to też zapis: bieżąca treść chowa się do historii, rev rośnie.
    expect(restore.body.rev).toBe(4);

    const detail = await owner.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(detail.body.data.nodes.map((item) => item.id)).toEqual(['pierwszy']);
  });

  it('dodaje i usuwa diagramy w projekcie', async () => {
    const { owner, projectId } = await open();

    const created = await owner.api
      .post(`/api/architect/projects/${projectId}/diagrams`)
      .send({ name: 'Sieć' });
    expect(created.status).toBe(201);
    expect(created.body.diagram.name).toBe('Sieć');

    const list = await owner.api.get(`/api/architect/projects/${projectId}/diagrams`);
    expect(list.body.items.map((item) => item.name)).toEqual([ARCHITECT_DEFAULT_DIAGRAM_NAME, 'Sieć']);

    const removed = await owner.api.delete(
      `/api/architect/projects/${projectId}/diagrams/${created.body.diagram.id}`,
    );
    expect(removed.status).toBe(204);
  });

  it('odrzuca zęzłe dane zamiast przechowywać śmieci', async () => {
    const { owner, projectId, diagramId } = await open();

    const bad = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { nodes: 'nie string', edges: [] } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('validation_error');

    const missingRev = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ data: emptyData() });
    expect(missingRev.status).toBe(400);
  });

  it('pilnuje sufitu rozmiaru diagramu', async () => {
    const { owner, projectId, diagramId } = await open();
    const big = { ...emptyData(), nodes: [node('n1', { props: { notatki: 'x'.repeat(2_100_000) } })] };

    const res = await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: big });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('diagram_too_large');
  });
});

describe('architect — uprawnienia', () => {
  it('udostępnia projekt i egzekwuje role po stronie serwera', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    const viewer = await signInAnother({ app: owner.app }, { username: 'ela' });

    const inviteEditor = await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });
    expect(inviteEditor.status).toBe(200);
    expect(inviteEditor.body.members).toEqual([
      { user_id: editor.user.id, username: 'ola', permission: 'edit' },
    ]);

    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: viewer.user.id, permission: 'read' });

    // Viewer czyta, ale nie rysuje.
    const read = await viewer.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`);
    expect(read.status).toBe(200);
    const write = await viewer.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: emptyData() });
    expect(write.status).toBe(403);
    expect(write.body.error.code).toBe('not_editable');

    // Editor rysuje.
    const edit = await editor.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: { ...emptyData(), nodes: [node('n1')] } });
    expect(edit.status).toBe(200);

    // Nikt nie udostępnia sam sobie ani nie zmienia roli poza właścicielem.
    const selfInvite = await editor.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: viewer.user.id, permission: 'edit' });
    expect(selfInvite.status).toBe(403);

    // Wycofanie dostępu: projekt znów jest nieobecny.
    const revoke = await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: viewer.user.id, permission: null });
    expect(revoke.status).toBe(200);
    const gone = await viewer.api.get(`/api/architect/projects/${projectId}`);
    expect(gone.status).toBe(404);
  });

  it('nie potwierdza istnienia cudzego projektu — 404 zamiast 403', async () => {
    const { owner, projectId, diagramId } = await open();
    const stranger = await signInAnother({ app: owner.app }, { username: 'ktos' });

    expect((await stranger.api.get(`/api/architect/projects/${projectId}`)).status).toBe(404);
    expect(
      (await stranger.api.get(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)).status,
    ).toBe(404);
    expect(
      (
        await stranger.api
          .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
          .send({ base_rev: 1, data: emptyData() })
      ).status,
    ).toBe(404);
    const list = await stranger.api.get('/api/architect/projects');
    expect(list.body.items).toHaveLength(0);
  });

  it('bierze rolę z bazy, nie z ciała żądania', async () => {
    const { owner, projectId, diagramId } = await open();
    const viewer = await signInAnother({ app: owner.app }, { username: 'ela' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: viewer.user.id, permission: 'read' });

    // Ciało z dopisaną rolą niczego nie zmienia: zapis i tak zostaje 403.
    const res = await viewer.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data: emptyData(), role: 'owner' });
    expect(res.status).toBe(403);
  });

  it('pilnuje sufitu osób w projekcie', async () => {
    // Konta wstawione wprost do bazy: test dotyczy sufitu członkostwa, nie
    // rejestracji — 33 hashowania haseł tylko po to, by dostać identyfikatory.
    const { owner, projectId } = await open();
    const stamp = new Date().toISOString();
    const insert = owner.db.prepare(
      'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)',
    );
    const ids = Array.from({ length: 33 }, (_, i) =>
      insert.run(`osoba${i}`, 'x', stamp).lastInsertRowid,
    );

    for (const id of ids.slice(0, 32)) {
      const res = await owner.api
        .put(`/api/architect/projects/${projectId}/members`)
        .send({ user_id: id, permission: 'read' });
      expect(res.status).toBe(200);
    }
    const tooMany = await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: ids[32], permission: 'read' });
    expect(tooMany.status).toBe(409);
  });
});

describe('architect — synchronizacja i obecność', () => {
  it('przenosi zmianę do drugiego okna przez log zmian', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });

    const start = await editor.api.get(`/api/architect/projects/${projectId}`);
    const watermark = start.body.watermark;

    const data = { ...emptyData(), nodes: [node('n1'), node('n2')] };
    await owner.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ base_rev: 1, data });

    const changes = await editor.api.get(`/api/architect/projects/${projectId}/changes?since=${watermark}`);
    expect(changes.status).toBe(200);
    expect(changes.body.reset).toBe(false);
    const event = changes.body.events.find((item) => item.kind === 'diagram');
    expect(event).toBeTruthy();
    expect(event.diagram_id).toBe(diagramId);
    expect(event.actor_name).toBe('marek');
    // Zdarzenie niesie gotowe dane — okno stosuje zmianę bez dopraszenia.
    expect(event.data.nodes.map((item) => item.id)).toEqual(['n1', 'n2']);
    expect(changes.body.project.id).toBe(projectId);
    expect(changes.body.watermark).toBeGreaterThanOrEqual(event.seq);
  });

  it('ktoś spoza projektu nie dostaje ani zmian, ani obecności', async () => {
    const { owner, projectId } = await open();
    const stranger = await signInAnother({ app: owner.app }, { username: 'ktos' });

    const res = await stranger.api.get(`/api/architect/projects/${projectId}/changes?since=0`);
    expect(res.status).toBe(404);
  });

  it('puls obecności widoczny jest dla osób z dostępem i wygasa', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });

    const ping = await editor.api
      .put(`/api/architect/projects/${projectId}/diagrams/${diagramId}/presence`)
      .send({ x: 120, y: 60 });
    expect(ping.status).toBe(204);

    const changes = await owner.api.get(`/api/architect/projects/${projectId}/changes?since=0`);
    const presence = changes.body.presence.find((item) => item.user_id === editor.user.id);
    expect(presence).toMatchObject({ username: 'ola', diagram_id: diagramId, x: 120, y: 60 });

    // Stary puls (przed TTL) znika z listy sam, bez sprzątania.
    owner.db
      .prepare('UPDATE architect_presence SET updated_at = ? WHERE user_id = ?')
      .run('2020-01-01T00:00:00.000Z', editor.user.id);
    const later = await owner.api.get(`/api/architect/projects/${projectId}/changes?since=0`);
    expect(later.body.presence.find((item) => item.user_id === editor.user.id)).toBeUndefined();
  });

  it('zmiana nazwy diagramu dociera do innych jako metadane', async () => {
    const { owner, projectId, diagramId } = await open();
    const editor = await signInAnother({ app: owner.app }, { username: 'ola' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: editor.user.id, permission: 'edit' });

    const start = await editor.api.get(`/api/architect/projects/${projectId}`);
    await owner.api
      .patch(`/api/architect/projects/${projectId}/diagrams/${diagramId}`)
      .send({ name: 'Widok C4' });

    const changes = await editor.api.get(
      `/api/architect/projects/${projectId}/changes?since=${start.body.watermark}`,
    );
    const event = changes.body.events.find((item) => item.kind === 'diagram');
    expect(event.diagram.name).toBe('Widok C4');
  });
});

describe('architect — własna biblioteka kształtów', () => {
  it('zapisuje i oddaje własne elementy projektu', async () => {
    const { owner, projectId } = await open();
    const shapes = [
      {
        id: 'wlasny-serwer',
        name: 'Serwer filarów',
        category: 'Moje',
        base: 'rect',
        fill: '#123456',
        stroke: '',
        icon: '🖥',
        w: 160,
        h: 90,
      },
    ];

    const put = await owner.api.put(`/api/architect/projects/${projectId}/shapes`).send({ shapes });
    expect(put.status).toBe(200);
    expect(put.body.items).toHaveLength(1);

    const get = await owner.api.get(`/api/architect/projects/${projectId}/shapes`);
    expect(get.body.items).toEqual(shapes);
  });

  it('edycja wymaga roli edit, a Viewer tylko czyta', async () => {
    const { owner, projectId } = await open();
    const viewer = await signInAnother({ app: owner.app }, { username: 'ela' });
    await owner.api
      .put(`/api/architect/projects/${projectId}/members`)
      .send({ user_id: viewer.user.id, permission: 'read' });

    const res = await viewer.api
      .put(`/api/architect/projects/${projectId}/shapes`)
      .send({ shapes: [] });
    expect(res.status).toBe(403);
    expect((await viewer.api.get(`/api/architect/projects/${projectId}/shapes`)).status).toBe(200);
  });

  it('odrzuca kształt spoza znanych podstaw geometrycznych', async () => {
    const { owner, projectId } = await open();

    const res = await owner.api
      .put(`/api/architect/projects/${projectId}/shapes`)
      .send({ shapes: [{ id: 'x', name: 'X', category: 'Moje', base: 'script' }] });
    expect(res.status).toBe(400);
  });
});

describe('architect — brudne żądania', () => {
  it('odpowiada 404 na nieistniejące id i 400 na śmieci w query', async () => {
    const { owner } = await open();

    expect((await owner.api.get('/api/architect/projects/999999')).status).toBe(404);
    expect((await owner.api.get('/api/architect/projects/abc')).status).toBe(400);
    expect((await owner.api.get('/api/architect/projects?sort=czymkolwiek')).status).toBe(400);
    expect((await owner.api.get('/api/architect/projects?filter=moje')).status).toBe(400);
    expect((await owner.api.get('/api/architect/projects/1/changes?since=-5')).status).toBe(400);
  });

  it('odrzuca patch bez żadnej zmiany', async () => {
    const { owner, projectId } = await open();

    const res = await owner.api.patch(`/api/architect/projects/${projectId}`).send({});
    expect(res.status).toBe(400);
  });
});
