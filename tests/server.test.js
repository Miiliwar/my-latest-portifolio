import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../server.js';

test('Express exposes health readiness and rejects invalid chat payloads without invoking an LLM', async (context) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  const health = await fetch(`${origin}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const chat = await fetch(`${origin}/api/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: '' }),
  });
  assert.equal(chat.status, 400);
  assert.deepEqual(await chat.json(), { error: 'chat_request_invalid' });

  const session = await fetch(`${origin}/api/admin/auth/me`);
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), { authenticated: false });

  const protectedRead = await fetch(`${origin}/api/admin/content`);
  assert.equal(protectedRead.status, 401);
  assert.deepEqual(await protectedRead.json(), { error: 'owner_login_required' });

  for (const [url, options] of [
    [`${origin}/api/admin/content`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }],
    [`${origin}/api/admin/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }],
    [`${origin}/api/admin/uploads/portrait`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Buffer.from('not-an-image') }],
  ]) {
    const response = await fetch(url, options);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'owner_login_required' });
  }
});
