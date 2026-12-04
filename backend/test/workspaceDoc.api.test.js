import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORKSPACE_EVENT_LOG_KEEP } from '@note/shared';
import { makeSignedApp, signInAnother } from './helpers.js';

/**
 * Paragraphs, the change log they leave behind, and the pictures of a document.
 *
 * The log is what makes this app collaborative without sockets, so the tests
 * below are mostly about *what the second window is told*: not that something
 * changed, but the finished paragraph, in order, exactly once.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);

const invite = async (owner, id, friend, permission = 'edit') =>
  owner.api.put(`/api/workspaces/${id}/members`).send({ user_id: friend.user.id, permission });

/**
 * Owner and one invited account, and a document both of them have read *after*
 * the invitation — so a test that asks "what changed?" is not answering a
 * question about the invitation itself.
 */
const openWithFriend = async (permission = 'edit') => {
  const owner = await makeSignedApp({ username: 'marek' });
  const created = await owner.api.post('/api/workspaces').send({ title: 'Plan' });
  const id = created.body.workspace.id;
  const friend = await signInAnother(owner, { username: 'ola' });
  await invite(owner, id, friend, permission);
  const theirs = await friend.api.get(`/api/workspaces/${id}`);
  return {
    owner,
    friend,
    id,
    db: owner.db,
    filesDir: owner.filesDir,
    doc: theirs.body,
    conversationId: theirs.body.workspace.conversation_id,
  };
};

const filesOf = (filesDir, id) => {
  const dir = path.join(filesDir, 'workspaces', String(id));
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

describe('workspace — akapity', () => {
  it('saves the text of a paragraph and bumps its version', async () => {
    const { owner, doc } = await openWithFriend();
    const block = doc.blocks[0];

    const res = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: block.id, html: '<b>Plan</b> na poniedziałek' }] });

    expect(res.status).toBe(200);
    expect(res.body.blocks).toEqual([
      expect.objectContaining({
        id: block.id,
        html: '<b>Plan</b> na poniedziałek',
        version: block.version + 1,
        updated_by_name: 'marek',
      }),
    ]);

    const doc2 = await owner.api.get(`/api/workspaces/${doc.workspace.id}`);
    expect(doc2.body.blocks[0].html).toBe('<b>Plan</b> na poniedziałek');
  });

  it('stores the sanitized form, and answers with what everybody else will see', async () => {
    const { owner, doc } = await openWithFriend();

    const res = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: '<span style="color:red">uwaga</span><script>alert(1)</script>' }] });

    expect(res.body.blocks[0].html).toBe('<span style="color:red">uwaga</span>');
    const stored = await owner.api.get(`/api/workspaces/${doc.workspace.id}`);
    expect(stored.body.blocks[0].html).toBe('<span style="color:red">uwaga</span>');
  });

  it('saves the shape of a paragraph — nagłówek and wyśrodkowanie', async () => {
    const { owner, doc } = await openWithFriend();

    const res = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, style: 'h2', align: 'center' }] });

    expect(res.body.blocks[0]).toMatchObject({ style: 'h2', align: 'center', version: 2 });
  });

  it('does not pretend a paragraph changed when it did not', async () => {
    const { owner, doc } = await openWithFriend();
    await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: 'ten sam' }] });

    const again = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: 'ten sam' }] });

    // No event for a write that changed nothing — otherwise every save would echo.
    expect(again.body.blocks).toEqual([]);
  });

  it('inserts a paragraph under the one it is told about, and keeps the order', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const first = doc.blocks[0];

    const middle = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ html: 'środek', after: first.id });
    const last = await owner.api.post(`/api/workspaces/${id}/blocks`).send({ html: 'koniec' });
    const second = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ html: 'zaraz pod pierwszym', after: first.id });

    expect(middle.status).toBe(201);
    const doc2 = await owner.api.get(`/api/workspaces/${id}`);
    expect(doc2.body.blocks.map((block) => block.html)).toEqual([
      '',
      'zaraz pod pierwszym',
      'środek',
      'koniec',
    ]);
    expect(doc2.body.blocks[1].id).toBe(second.body.id);
    expect(doc2.body.blocks[3].id).toBe(last.body.id);
  });

  it('renumbers the document when there is no room left between two neighbours', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    let anchor = doc.blocks[0].id;

    // Always in the same gap: the halves run out of digits long before the 2000
    // paragraphs the document is allowed to hold.
    for (let i = 0; i < 60; i += 1) {
      const inserted = await owner.api
        .post(`/api/workspaces/${id}/blocks`)
        .send({ html: `w ${i}`, after: anchor });
      anchor = inserted.body.id;
    }

    const doc2 = await owner.api.get(`/api/workspaces/${id}`);
    const positions = doc2.body.blocks.map((block) => block.position);
    expect(new Set(positions).size).toBe(positions.length);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(doc2.body.blocks.map((block) => block.html)).toContain('w 59');
  });

  it('deletes a paragraph, and leaves an empty one when the document would be blank', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;

    const res = await owner.api.delete(`/api/workspaces/${id}/blocks/${doc.blocks[0].id}`);

    expect(res.status).toBe(204);
    const doc2 = await owner.api.get(`/api/workspaces/${id}`);
    expect(doc2.body.blocks).toHaveLength(1);
    expect(doc2.body.blocks[0].html).toBe('');
    expect(doc2.body.blocks[0].id).not.toBe(doc.blocks[0].id);

    const changes = await owner.api.get(`/api/workspaces/${id}/changes?since=${doc.watermark}`);
    expect(changes.body.events.map((event) => event.kind)).toEqual(['block_removed', 'block']);
  });

  it('refuses a paragraph that is not in this document', async () => {
    const { owner, doc } = await openWithFriend();
    const other = await owner.api.post('/api/workspaces').send({ title: 'Inny' });

    const patch = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: other.body.blocks[0].id, html: 'obcy akapit' }] });
    const remove = await owner.api.delete(`/api/workspaces/${doc.workspace.id}/blocks/${other.body.blocks[0].id}`);
    const after = await owner.api
      .post(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ html: 'x', after: other.body.blocks[0].id });

    expect(patch.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(after.status).toBe(404);
    expect((await owner.api.get(`/api/workspaces/${other.body.workspace.id}`)).body.blocks[0].html).toBe('');
  });

  it('refuses a paragraph shape nobody offered', async () => {
    const { owner, doc } = await openWithFriend();

    const res = await owner.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, style: 'tabela' }] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });
});

describe('workspace — log zmian', () => {
  it('tells the second window what the first one wrote, with a cursor to send back', async () => {
    const { friend, doc } = await openWithFriend();

    const changes = await friend.api.get(`/api/workspaces/${doc.workspace.id}/changes?since=${doc.watermark}`);
    expect(changes.body).toMatchObject({ reset: false, workspace: { title: 'Plan' } });
    expect(changes.body.events).toEqual([]);

    await friend.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: 'napisała Ola' }] });

    const after = await friend.api.get(`/api/workspaces/${doc.workspace.id}/changes?since=${doc.watermark}`);
    expect(after.body.events).toHaveLength(1);
    expect(after.body.events[0]).toMatchObject({
      kind: 'block',
      actor_name: 'ola',
      block: { id: doc.blocks[0].id, html: 'napisała Ola', version: 2 },
    });
    expect(after.body.watermark).toBeGreaterThan(doc.watermark);

    // The cursor moves: the same question no longer brings the same line.
    const next = await friend.api.get(
      `/api/workspaces/${doc.workspace.id}/changes?since=${after.body.watermark}`,
    );
    expect(next.body.events).toEqual([]);
  });

  it('carries a new paragraph, a removed one and a new title to the other window', async () => {
    const { owner, friend, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const inserted = await owner.api.post(`/api/workspaces/${id}/blocks`).send({ html: 'nowy' });

    const events = await friend.api.get(`/api/workspaces/${id}/changes?since=${doc.watermark}`);
    expect(events.body.events.map((event) => event.kind)).toEqual(['block']);
    expect(events.body.events[0].block).toMatchObject({ id: inserted.body.id, html: 'nowy' });

    await owner.api.delete(`/api/workspaces/${id}/blocks/${inserted.body.id}`);
    const removed = await friend.api.get(`/api/workspaces/${id}/changes?since=${events.body.watermark}`);
    expect(removed.body.events.map((event) => event.kind)).toEqual(['block_removed']);

    await owner.api.patch(`/api/workspaces/${id}`).send({ title: 'Zmieniony' });
    const renamed = await friend.api.get(`/api/workspaces/${id}/changes?since=${removed.body.watermark}`);
    expect(renamed.body.events[0]).toMatchObject({ kind: 'title', workspace: { title: 'Zmieniony' } });
  });

  it('reports the invitation, so the other window can show the chat', async () => {
    const owner = await makeSignedApp({ username: 'marek' });
    const created = await owner.api.post('/api/workspaces').send({ title: 'Plan' });
    const id = created.body.workspace.id;
    const friend = await signInAnother(owner, { username: 'ola' });

    await invite(owner, id, friend);

    const changes = await friend.api.get(`/api/workspaces/${id}/changes?since=${created.body.watermark}`);
    expect(changes.body.events[0]).toMatchObject({
      kind: 'member',
      actor_name: 'marek',
      workspace: { member_count: 2, member_names: ['ola'] },
    });
  });

  it('asks for a fresh read when the cursor is older than the kept log', async () => {
    const { owner, db, doc } = await openWithFriend();
    const id = doc.workspace.id;

    // A week of somebody else's typing, older than what the log is allowed to keep.
    const stamp = new Date().toISOString();
    const insert = db.prepare(
      `INSERT INTO workspace_events (workspace_id, kind, block_id, payload, actor_id, created_at)
       VALUES (?, 'block', NULL, '{}', ?, ?)`,
    );
    for (let i = 0; i < WORKSPACE_EVENT_LOG_KEEP + 20; i += 1) insert.run(id, owner.user.id, stamp);

    // Writing trims the log, so the next write is what notices the hole.
    await owner.api
      .patch(`/api/workspaces/${id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: 'po przycince' }] });

    const stale = await owner.api.get(`/api/workspaces/${id}/changes?since=${doc.watermark}`);
    expect(stale.body).toMatchObject({ reset: true, events: [] });

    const fresh = await owner.api.get(`/api/workspaces/${id}/changes?since=${stale.body.watermark - 1}`);
    expect(fresh.body.reset).toBe(false);
    expect(fresh.body.events.at(-1).block.html).toBe('po przycince');
  });

  it('tells a window with no cursor at all to read the document', async () => {
    const { owner, doc } = await openWithFriend();

    const res = await owner.api.get(`/api/workspaces/${doc.workspace.id}/changes`);

    expect(res.body).toMatchObject({ reset: true, events: [] });
  });

  it('refuses a cursor that is not a number', async () => {
    const { owner, doc } = await openWithFriend();

    const res = await owner.api.get(`/api/workspaces/${doc.workspace.id}/changes?since=wczoraj`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_since');
  });
});

describe('workspace — prawo do pisania', () => {
  it('lets a read-only account read everything and write nothing', async () => {
    const { friend, doc } = await openWithFriend('read');
    const id = doc.workspace.id;

    expect((await friend.api.get(`/api/workspaces/${id}`)).status).toBe(200);
    expect((await friend.api.get(`/api/workspaces/${id}/changes?since=0`)).status).toBe(200);

    const writes = await Promise.all([
      friend.api.patch(`/api/workspaces/${id}/blocks`).send({ items: [{ id: doc.blocks[0].id, html: 'x' }] }),
      friend.api.post(`/api/workspaces/${id}/blocks`).send({ html: 'x' }),
      friend.api.delete(`/api/workspaces/${id}/blocks/${doc.blocks[0].id}`),
      friend.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG),
    ]);

    for (const res of writes) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('not_editable');
    }
    // Nothing was written anywhere.
    expect((await friend.api.get(`/api/workspaces/${id}`)).body.blocks).toHaveLength(1);
  });

  it('lets an edit account write, and its own name is on the paragraph', async () => {
    const { friend, doc } = await openWithFriend('edit');

    const res = await friend.api
      .patch(`/api/workspaces/${doc.workspace.id}/blocks`)
      .send({ items: [{ id: doc.blocks[0].id, html: 'pisała Ola' }] });

    expect(res.body.blocks[0]).toMatchObject({ updated_by_name: 'ola', version: 2 });
  });
});

describe('workspace — obrazy', () => {
  it('stores a picture, hands back its address, and shows it to the members', async () => {
    const { owner, friend, filesDir, doc } = await openWithFriend();
    const id = doc.workspace.id;

    const res = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ file_name: 'kot.png', mime: 'image/png', size: PNG.length });
    expect(res.body.url).toMatch(new RegExp(`^/api/workspace-images/\\d+\\?v=`));
    expect(filesOf(filesDir, id)).toHaveLength(1);

    for (const who of [owner, friend]) {
      const picture = await who.api.get(res.body.url);
      expect(picture.status).toBe(200);
      expect(picture.headers['content-type']).toBe('image/png');
      expect(picture.headers['cache-control']).toBe('private, max-age=3600');
      expect(picture.body.length).toBe(PNG.length);
    }
  });

  it('has no picture at all for somebody outside the document', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const stranger = await signInAnother(owner, { username: 'obcy' });

    const res = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);

    const stolen = await stranger.api.get(res.body.url);
    expect(stolen.status).toBe(404);
    expect(stolen.body.error.code).toBe('not_found');
  });

  it('refuses a file that is not a picture, an empty one, and one that is too big', async () => {
    const tiny = await makeSignedApp({ username: 'marek', maxWorkspaceImageBytes: 64 });
    const created = await tiny.api.post('/api/workspaces').send({ title: 'Plan' });
    const id = created.body.workspace.id;

    const notAnImage = await tiny.api
      .post(`/api/workspaces/${id}/images?name=auto.exe`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('bajty'));
    const empty = await tiny.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(Buffer.alloc(0));
    const tooBig = await tiny.api
      .post(`/api/workspaces/${id}/images?name=kot.png`)
      .set('Content-Type', 'image/png')
      .send(Buffer.alloc(4096, 7));

    expect(notAnImage.status).toBe(415);
    expect(notAnImage.body.error.code).toBe('not_an_image');
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('empty_upload');
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('file_too_large');
    // A refused upload leaves no corpse on the disk.
    expect(filesOf(tiny.filesDir, id)).toEqual([]);
  });

  it('makes a paragraph out of a picture, with the address the server wrote', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const uploaded = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);

    const block = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ kind: 'image', attachment_id: uploaded.body.id });

    expect(block.status).toBe(201);
    expect(block.body).toMatchObject({ kind: 'image', html: '' });
    expect(block.body.image).toMatchObject({ id: uploaded.body.id, url: uploaded.body.url });

    const doc2 = await owner.api.get(`/api/workspaces/${id}`);
    expect(doc2.body.blocks.at(-1).image.url).toBe(uploaded.body.url);
  });

  it('will not hand the same picture to a second paragraph, a foreign one or a stranger upload', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const uploaded = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);
    await owner.api.post(`/api/workspaces/${id}/blocks`).send({ kind: 'image', attachment_id: uploaded.body.id });

    const twice = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ kind: 'image', attachment_id: uploaded.body.id });
    const invented = await owner.api.post(`/api/workspaces/${id}/blocks`).send({ kind: 'image', attachment_id: 424242 });
    const withoutId = await owner.api.post(`/api/workspaces/${id}/blocks`).send({ kind: 'image' });

    const other = await owner.api.post('/api/workspaces').send({ title: 'Drugi dokument' });
    const foreign = await owner.api
      .post(`/api/workspaces/${other.body.workspace.id}/blocks`)
      .send({ kind: 'image', attachment_id: uploaded.body.id });

    // An image paragraph without a number is a bad payload; a number that is not
    // a picture of this document, of this person, unused — is a refused write.
    expect(withoutId.status).toBe(400);
    expect(withoutId.body.error.code).toBe('validation_error');
    for (const res of [twice, invented, foreign]) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('invalid_attachment');
    }
  });

  it('deletes the bytes with the paragraph, and with the document', async () => {
    const { owner, filesDir, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const uploaded = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);
    const block = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ kind: 'image', attachment_id: uploaded.body.id });
    expect(filesOf(filesDir, id)).toHaveLength(1);

    await owner.api.delete(`/api/workspaces/${id}/blocks/${block.body.id}`);
    expect(filesOf(filesDir, id)).toEqual([]);
    expect((await owner.api.get(uploaded.body.url)).status).toBe(404);

    const second = await owner.api.post(`/api/workspaces/${id}/images?name=pies.png`).set('Content-Type', 'image/png').send(PNG);
    await owner.api.post(`/api/workspaces/${id}/blocks`).send({ kind: 'image', attachment_id: second.body.id });
    expect(filesOf(filesDir, id)).toHaveLength(1);

    await owner.api.delete(`/api/workspaces/${id}`);
    expect(filesOf(filesDir, id)).toEqual([]);
  });

  it('has no text to correct in a paragraph that is a picture', async () => {
    const { owner, doc } = await openWithFriend();
    const id = doc.workspace.id;
    const uploaded = await owner.api.post(`/api/workspaces/${id}/images?name=kot.png`).set('Content-Type', 'image/png').send(PNG);
    const block = await owner.api
      .post(`/api/workspaces/${id}/blocks`)
      .send({ kind: 'image', attachment_id: uploaded.body.id });

    const res = await owner.api
      .patch(`/api/workspaces/${id}/blocks`)
      .send({ items: [{ id: block.body.id, html: 'podpis' }] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('image_block');
  });
});
