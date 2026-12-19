import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../server.js';
import vercelHandler from '../api/index.js';

test('Express exposes health readiness and rejects invalid chat payloads without invoking an LLM', async (context) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  const health = await fetch(`${origin}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const robots = await fetch(`${origin}/robots.txt`);
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.match(robotsText, /Disallow: \/admin/);
  assert.match(robotsText, /Sitemap: http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml/);

  const sitemap = await fetch(`${origin}/sitemap.xml`);
  assert.equal(sitemap.status, 200);
  const sitemapXml = await sitemap.text();
  assert.match(sitemapXml, /<loc>http:\/\/127\.0\.0\.1:\d+\/<\/loc>/);

  const missingAsset = await fetch(`${origin}/manus-storage/public/portfolio/portrait/00000000-0000-0000-0000-000000000000.png`);
  assert.equal(missingAsset.status, 404);

  const badAnalytics = await fetch(`${origin}/api/analytics`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'invalid' }),
  });
  assert.equal(badAnalytics.status, 400);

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

test('Vercel serverless wrapper restores rewritten paths while preserving query strings', async (context) => {
  const http = await import('node:http');
  const server = http.createServer((req, res) => vercelHandler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${origin}/api/index?__vercel_path=/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const invalidPreview = await fetch(`${origin}/api/index?__vercel_path=/api/project-preview&url=http://127.0.0.1/`);
  assert.equal(invalidPreview.status, 400);
  assert.deepEqual(await invalidPreview.json(), { error: 'preview_url_invalid' });
});
