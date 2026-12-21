import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { FILE_DOWNLOAD_LINK_MAX_MINUTES } from '@note/shared';
import { makeSignedApp, signInAnother } from './helpers.js';

function asBinary(res, cb) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

async function fixture() {
  const context = await makeSignedApp({ username: 'ala' });
  const resource = await context.api.post('/api/files/resources').send({ name: 'Dokumenty' });
  expect(resource.status).toBe(201);
  const uploaded = await context.api
    .put(`/api/files/resources/${resource.body.id}/files/tajemnica.txt`)
    .type('text/plain')
    .send(Buffer.from('tajny plik'));
  expect(uploaded.status).toBe(201);
  return { ...context, resource: resource.body, file: uploaded.body };
}

function createLink(api, fileId, minutes = 60) {
  return api
    .post(`/api/files/${fileId}/download-links`)
    .send({ expires_in_minutes: minutes });
}

describe('public file download links', () => {
  it('serves the file without a session while the ordinary file URL stays private', async () => {
    const { app, db, api, file } = await fixture();
    const created = await createLink(api, file.id);

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ file_id: file.id });
    expect(created.body.url).toMatch(/^\/api\/files\/public\/[A-Za-z0-9_-]+\/download$/);
    expect(created.body.expires_at).toEqual(expect.any(String));

    const token = created.body.url.split('/').at(-2);
    const stored = db.prepare('SELECT token_hash FROM file_download_links').get();
    expect(stored.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.token_hash).not.toBe(token);

    const downloaded = await request(app)
      .get(created.body.url)
      .buffer(true)
      .parse(asBinary);
    expect(downloaded.status).toBe(200);
    expect(downloaded.body.toString('utf8')).toBe('tajny plik');
    expect(downloaded.headers['content-disposition']).toContain('tajemnica.txt');
    expect(downloaded.headers['cache-control']).toBe('no-store');

    expect((await request(app).get(`/api/files/${file.id}`)).status).toBe(401);
    expect(
      (
        await request(app)
          .post(`/api/files/${file.id}/download-links`)
          .send({ expires_in_minutes: 60 })
      ).status,
    ).toBe(401);
  });

  it('returns 404 after the expiry moment, even for the creator', async () => {
    const { app, db, api, file } = await fixture();
    const created = await createLink(api, file.id, 1);
    expect(created.status).toBe(201);

    db.prepare('UPDATE file_download_links SET expires_at = ? WHERE file_id = ?')
      .run(new Date(Date.now() - 1000).toISOString(), file.id);

    const expired = await request(app).get(created.body.url);
    expect(expired.status).toBe(404);
    expect(expired.body.error.code).toBe('not_found');
  });

  it('returns the same 404 for an unknown token', async () => {
    const { app } = await fixture();

    const response = await request(app).get('/api/files/public/nie-istnieje/download');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('not_found');
  });

  it('lets an editor create a link but not a reader or an outsider', async () => {
    const { app, api, resource, file } = await fixture();
    const other = await signInAnother({ app }, { username: 'ola' });

    expect((await createLink(other.api, file.id)).status).toBe(404);

    const share = (permission) =>
      api.put(`/api/files/resources/${resource.id}/members`).send({
        user_id: other.user.id,
        permission,
      });
    expect((await share('read')).status).toBe(200);
    expect((await createLink(other.api, file.id)).status).toBe(403);

    expect((await share('edit')).status).toBe(200);
    expect((await createLink(other.api, file.id)).status).toBe(201);
  });

  it('validates the requested lifetime', async () => {
    const { api, file } = await fixture();

    for (const minutes of [0, -1, 1.5, FILE_DOWNLOAD_LINK_MAX_MINUTES + 1, '60']) {
      expect((await createLink(api, file.id, minutes)).status).toBe(400);
    }
    expect((await createLink(api, file.id, FILE_DOWNLOAD_LINK_MAX_MINUTES)).status).toBe(201);
  });

  it('revokes links when the file is deleted', async () => {
    const { app, db, api, file } = await fixture();
    const created = await createLink(api, file.id);
    expect(created.status).toBe(201);

    expect((await api.delete(`/api/files/${file.id}`)).status).toBe(204);

    expect((await request(app).get(created.body.url)).status).toBe(404);
    expect(db.prepare('SELECT COUNT(*) AS n FROM file_download_links').get().n).toBe(0);
  });
});
