import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { WORKSPACE_DEFAULT_TITLE } from '@note/shared';
import { makeSignedApp, signInAnother } from './helpers.js';

/**
 * The workspace API seen from two browsers: an owner and an invited account, on
 * one server, with nothing shared but the session cookies.
 *
 * The interesting assertions are the negative ones — a document somebody did not
 * share must be *absent* (404), not merely forbidden.
 */
const open = async () => {
  const owner = await makeSignedApp({ username: 'marek' });
  const created = await owner.api.post('/api/workspaces').send({ title: 'Plan tygodnia' });
  return { owner, doc: created.body };
};

describe('workspace — dokument', () => {
  it('creates a document that starts with one empty paragraph', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.post('/api/workspaces').send({ title: 'Plan tygodnia' });

    expect(res.status).toBe(201);
    expect(res.body.workspace).toMatchObject({
      title: 'Plan tygodnia',
      role: 'owner',
      member_count: 1,
      member_names: [],
      conversation_id: null,
    });
    // A document without a paragraph would be a page nobody can type on.
    expect(res.body.blocks).toHaveLength(1);
    expect(res.body.blocks[0]).toMatchObject({
      kind: 'text',
      html: '',
      style: 'p',
      align: 'left',
      version: 1,
      image: null,
    });
    expect(res.body.members).toEqual([]);
    expect(res.body.watermark).toBeTypeOf('number');
  });

  it('names an untitled document instead of leaving a window with no name', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.post('/api/workspaces').send({});

    expect(res.body.workspace.title).toBe(WORKSPACE_DEFAULT_TITLE);
  });

  it('lists own documents with the owner role and the newest change on top', async () => {
    const { owner, doc } = await open();

    const second = await owner.api.post('/api/workspaces').send({ title: 'Drugi' });
    const list = await owner.api.get('/api/workspaces');

    expect(list.status).toBe(200);
    expect(list.body.items.map((item) => item.id)).toEqual([
      second.body.workspace.id,
      doc.workspace.id,
    ]);
    expect(list.body.items.every((item) => item.role === 'owner')).toBe(true);
  });

  it('renames the document, owner only, and the new title is what the list shows', async () => {
    const { owner, doc } = await open();

    const res = await owner.api.patch(`/api/workspaces/${doc.workspace.id}`).send({ title: 'Inny tytuł' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Inny tytuł');
    const list = await owner.api.get('/api/workspaces');
    expect(list.body.items.find((item) => item.id === doc.workspace.id).title).toBe('Inny tytuł');
  });

  it('refuses an empty or absurd title instead of storing it', async () => {
    const { owner, doc } = await open();

    const empty = await owner.api.patch(`/api/workspaces/${doc.workspace.id}`).send({ title: '   ' });
    const tooLong = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}`)
      .send({ title: 'x'.repeat(201) });

    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('validation_error');
    expect(tooLong.status).toBe(400);
  });

  it('deletes a document and takes it out of the list', async () => {
    const { owner, doc } = await open();

    const res = await owner.api.delete(`/api/workspaces/${doc.workspace.id}`);

    expect(res.status).toBe(204);
    expect((await owner.api.get('/api/workspaces')).body.items).toEqual([]);
    expect((await owner.api.get(`/api/workspaces/${doc.workspace.id}`)).status).toBe(404);
  });

  it('refuses everything without a session', async () => {
    const { app } = await makeSignedApp({ username: 'ala' });

    for (const [method, path] of [
      ['get', '/api/workspaces'],
      ['post', '/api/workspaces'],
      ['get', '/api/workspaces/1'],
      ['get', '/api/workspaces/1/changes?since=0'],
      ['post', '/api/workspaces/1/blocks'],
      ['post', '/api/workspace-images/1'],
    ]) {
      const res = await request(app)[method](path).send({});
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('unauthorized');
    }
  });
});

describe('workspace — obcy nie widzi nic', () => {
  it('answers 404 for every route of a document that was not shared', async () => {
    const { owner, doc } = await open();
    const intruder = await signInAnother(owner, { username: 'obojetny' });
    const id = doc.workspace.id;

    const calls = await Promise.all([
      intruder.api.get('/api/workspaces'),
      intruder.api.get(`/api/workspaces/${id}`),
      intruder.api.patch(`/api/workspaces/${id}`).send({ title: 'moje' }),
      intruder.api.delete(`/api/workspaces/${id}`),
      intruder.api.get(`/api/workspaces/${id}/changes?since=0`),
      intruder.api.get(`/api/workspaces/${id}/people`),
      intruder.api.put(`/api/workspaces/${id}/members`).send({ user_id: intruder.user.id, permission: 'edit' }),
      intruder.api.post(`/api/workspaces/${id}/blocks`).send({ html: 'włamane' }),
      intruder.api.patch(`/api/workspaces/${id}/blocks`).send({ items: [{ id: 1, html: 'x' }] }),
      intruder.api.delete(`/api/workspaces/${id}/blocks/1`),
    ]);

    // 404, never 403: the API does not confirm that a stranger's document exists.
    for (const res of calls.slice(1)) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('not_found');
    }
    // The intruder's own list is simply empty.
    expect(calls[0].body).toEqual({ items: [] });
    // And the owner still has the document, untouched.
    expect((await owner.api.get(`/api/workspaces/${id}`)).body.workspace.title).toBe('Plan tygodnia');
  });

  it('404s a document id that never existed, in the same shape', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.get('/api/workspaces/424242');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('refuses an id that is not a number', async () => {
    const owner = await makeSignedApp({ username: 'ala' });

    const res = await owner.api.get('/api/workspaces/zero');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_id');
  });
});

describe('workspace — zapraszanie', () => {
  it('gives an invited account the document with the role it was granted', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });

    const res = await owner.api
      .put(`/api/workspaces/${doc.workspace.id}/members`)
      .send({ user_id: friend.user.id, permission: 'edit' });

    expect(res.status).toBe(200);
    expect(res.body.workspace.role).toBe('owner');
    expect(res.body.workspace.member_count).toBe(2);
    expect(res.body.workspace.member_names).toEqual(['ola']);
    expect(res.body.members).toEqual([
      { user_id: friend.user.id, username: 'ola', permission: 'edit' },
    ]);

    const theirs = await friend.api.get('/api/workspaces');
    expect(theirs.body.items).toHaveLength(1);
    expect(theirs.body.items[0]).toMatchObject({
      id: doc.workspace.id,
      title: 'Plan tygodnia',
      role: 'edit',
    });
  });

  it('changes the role on a second grant and takes the document away on null', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });
    const id = doc.workspace.id;

    await owner.api.put(`/api/workspaces/${id}/members`).send({ user_id: friend.user.id, permission: 'edit' });
    const downgraded = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: friend.user.id, permission: 'read' });
    expect(downgraded.body.members[0].permission).toBe('read');
    expect((await friend.api.get('/api/workspaces')).body.items[0].role).toBe('read');

    const revoked = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: friend.user.id, permission: null });
    expect(revoked.body.members).toEqual([]);
    expect((await friend.api.get('/api/workspaces')).body.items).toEqual([]);
    expect((await friend.api.get(`/api/workspaces/${id}`)).status).toBe(404);
  });

  it('will not invite the owner, a stranger, or nobody at all', async () => {
    const { owner, doc } = await open();

    const self = await owner.api
      .put(`/api/workspaces/${doc.workspace.id}/members`)
      .send({ user_id: owner.user.id, permission: 'edit' });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('self_invite');

    const ghost = await owner.api
      .put(`/api/workspaces/${doc.workspace.id}/members`)
      .send({ user_id: 999999, permission: 'edit' });
    expect(ghost.status).toBe(404);
    expect(ghost.body.error.code).toBe('not_found');

    const nonsense = await owner.api
      .put(`/api/workspaces/${doc.workspace.id}/members`)
      .send({ user_id: owner.user.id, permission: 'admin' });
    expect(nonsense.status).toBe(400);
    expect(nonsense.body.error.code).toBe('validation_error');
  });

  it('lists accounts to invite, without the asking person in them', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });

    const res = await owner.api.get(`/api/workspaces/${doc.workspace.id}/people`);

    expect(res.status).toBe(200);
    expect(res.body.items).toContainEqual({ id: friend.user.id, username: 'ola' });
    // Siebie zapraszać nie ma po co.
    expect(res.body.items.some((item) => item.id === owner.user.id)).toBe(false);
  });

  it('keeps sharing, renaming and deleting to the owner', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });
    const id = doc.workspace.id;
    await owner.api.put(`/api/workspaces/${id}/members`).send({ user_id: friend.user.id, permission: 'edit' });

    const share = await friend.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: owner.user.id, permission: 'read' });
    const rename = await friend.api.patch(`/api/workspaces/${id}`).send({ title: 'moje' });
    const remove = await friend.api.delete(`/api/workspaces/${id}`);

    for (const res of [share, rename, remove]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('not_owner');
    }
    expect((await owner.api.get(`/api/workspaces/${id}`)).body.workspace.title).toBe('Plan tygodnia');
  });
});

describe('workspace — czat dokumentu', () => {
  it('opens a group conversation with the document title on the first invitation', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });

    const res = await owner.api
      .put(`/api/workspaces/${doc.workspace.id}/members`)
      .send({ user_id: friend.user.id, permission: 'edit' });

    const conversationId = res.body.workspace.conversation_id;
    expect(conversationId).not.toBeNull();

    const thread = await owner.api.get(`/api/chat/conversations/${conversationId}`);
    expect(thread.body).toMatchObject({ id: conversationId, is_group: true, title: 'Plan tygodnia' });
    expect(thread.body.members.map((member) => member.username).sort()).toEqual(['marek', 'ola']);
    // Both of them can read it from the chat app as well — it is an ordinary group.
    expect((await friend.api.get('/api/chat/conversations')).body.items.map((c) => c.id)).toContain(
      conversationId,
    );
  });

  it('grows the same conversation for the next person, and they can write in it', async () => {
    const { owner, doc } = await open();
    const first = await signInAnother(owner, { username: 'ola' });
    const second = await signInAnother(owner, { username: 'bob' });
    const id = doc.workspace.id;

    const one = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: first.user.id, permission: 'edit' });
    const two = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: second.user.id, permission: 'read' });

    expect(two.body.workspace.conversation_id).toBe(one.body.workspace.conversation_id);
    const conversationId = two.body.workspace.conversation_id;

    const message = await second.api
      .post(`/api/chat/conversations/${conversationId}/messages`)
      .send({ body: 'widzę ten dokument?' });
    expect(message.status).toBe(201);
    expect(message.body).toMatchObject({ body: 'widzę ten dokument?', author_name: 'bob' });

    const seen = await owner.api.get(`/api/chat/conversations/${conversationId}/messages`);
    expect(seen.body.items.map((item) => item.body)).toEqual(['widzę ten dokument?']);
  });

  it('follows a rename into the conversation, so the chat app shows one name', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });
    const id = doc.workspace.id;
    const invited = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: friend.user.id, permission: 'edit' });
    const conversationId = invited.body.workspace.conversation_id;

    const renamed = await owner.api.patch(`/api/workspaces/${id}`).send({ title: 'Nowa nazwa' });

    expect(renamed.body.conversation_id).toBe(conversationId);
    const thread = await friend.api.get(`/api/chat/conversations/${conversationId}`);
    expect(thread.body.title).toBe('Nowa nazwa');
  });

  it('takes a revoked person out of the conversation as well', async () => {
    const { owner, doc } = await open();
    const friend = await signInAnother(owner, { username: 'ola' });
    const id = doc.workspace.id;
    const invited = await owner.api
      .put(`/api/workspaces/${id}/members`)
      .send({ user_id: friend.user.id, permission: 'edit' });
    const conversationId = invited.body.workspace.conversation_id;

    await owner.api.put(`/api/workspaces/${id}/members`).send({ user_id: friend.user.id, permission: null });

    expect((await friend.api.get(`/api/chat/conversations/${conversationId}`)).status).toBe(404);
    // The owner keeps the thread and its history.
    expect((await owner.api.get(`/api/chat/conversations/${conversationId}`)).status).toBe(200);
  });
});
