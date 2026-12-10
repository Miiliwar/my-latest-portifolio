import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../server.js';
import { closeContentStore, consumeOAuthNonce, findOwnerSession, storeOAuthNonce, storeOwnerSession } from '../server/content-store.js';
import { createOwnerSessionCookie, hashOpaqueToken, newOAuthNonce } from '../server/security.js';

const inIsolatedEnvironment = process.env.MANUS_WEBDEV_TEST_ACTIVE === '1';
if (inIsolatedEnvironment) {
  delete process.env.PORTFOLIO_SESSION_SECRET;
  process.env.PORTFOLIO_ADMIN_EMAIL = 'test-owner@example.invalid';
  process.env.MANUS_PROJECT_ID = 'isolated-test-project';
  process.env.MANUS_OAUTH_PORTAL_URL = 'https://oauth.example.invalid';
  process.env.MANUS_OAUTH_API_URL = 'http://127.0.0.1:1';
}

test('isolated MySQL content migration, DB-backed owner sessions and one-use OAuth nonces', { skip: !inIsolatedEnvironment }, async (context) => {
  assert.ok(process.env.DATABASE_URL, 'isolated test database is required');
  assert.equal(process.env.PORTFOLIO_SESSION_SECRET, undefined);
  const sessionCookie = await createOwnerSessionCookie('test-owner@example.invalid');
  assert.ok(sessionCookie, 'isolated owner session fixture is required');
  assert.match(sessionCookie, /; Partitioned;/, 'owner cookie supports partitioned Preview contexts');
  const cookieToken = sessionCookie.match(/^mw_owner_session=([A-Za-z0-9_-]{43});/)?.[1];
  assert.ok(cookieToken, 'owner cookie should contain one opaque random token');
  assert.equal(cookieToken.includes('.'), false, 'owner cookie is not a signed payload');
  const session = await findOwnerSession(hashOpaqueToken(cookieToken));
  assert.deepEqual(session && { email: session.email, active: session.expiresAt > Math.floor(Date.now() / 1000) }, {
    email: 'test-owner@example.invalid', active: true,
  });
  assert.equal(await createOwnerSessionCookie('not-the-allowlisted-owner@example.invalid'), null);
  const nonOwnerToken = newOAuthNonce();
  await storeOwnerSession(
    hashOpaqueToken(nonOwnerToken),
    'not-the-allowlisted-owner@example.invalid',
    Math.floor(Date.now() / 1000) + 60,
  );
  const nonOwnerCookie = `mw_owner_session=${nonOwnerToken}`;

  const nonce = newOAuthNonce();
  const redirectUri = 'https://portfolio.example/api/admin/oauth/callback';
  const nonceHash = hashOpaqueToken(nonce);
  const nonceExpiry = Math.floor(Date.now() / 1000) + 60;
  await storeOAuthNonce(nonceHash, redirectUri, nonceExpiry);
  assert.equal(await consumeOAuthNonce(nonceHash, 'https://other.example/api/admin/oauth/callback'), false);
  assert.equal(await consumeOAuthNonce(nonceHash, redirectUri), true);
  assert.equal(await consumeOAuthNonce(nonceHash, redirectUri), false, 'nonce can only be consumed once');
  const expiredNonce = newOAuthNonce();
  const expiredHash = hashOpaqueToken(expiredNonce);
  await storeOAuthNonce(expiredHash, redirectUri, Math.floor(Date.now() / 1000) - 1);
  assert.equal(await consumeOAuthNonce(expiredHash, redirectUri), false, 'expired nonce is not consumed');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const cookieHeader = sessionCookie.split(';', 1)[0];
  const missingNonceCallback = await fetch(`${origin}/api/admin/oauth/callback?code=isolated-code&state=invalid`);
  assert.equal(missingNonceCallback.status, 400);
  assert.match(await missingNonceCallback.text(), /Diagnostic code: nonce_cookie_missing/);
  const nonOwner = await fetch(`${origin}/api/admin/content`, {
    headers: { Cookie: nonOwnerCookie },
  });
  assert.equal(nonOwner.status, 401, 'database sessions do not bypass the server-side email allowlist');

  const oauthStart = await fetch(`${origin}/api/admin/oauth/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ origin }),
  });
  assert.equal(oauthStart.status, 200);
  const authorizationUrl = new URL((await oauthStart.json()).authorizationUrl);
  const state = authorizationUrl.searchParams.get('state');
  const nonceCookie = oauthStart.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(state && nonceCookie?.startsWith('mw_owner_oauth_nonce='));
  assert.match(oauthStart.headers.get('set-cookie') || '', /;\s*Partitioned(?:;|$)/i, 'OAuth nonce cookie is partitioned');
  const callbackUrl = `${origin}/api/admin/oauth/callback?code=isolated-code&state=${encodeURIComponent(state)}`;
  const callback = await fetch(callbackUrl, {
    headers: { Cookie: nonceCookie }, redirect: 'manual',
  });
  assert.equal(callback.status, 303, 'valid stored nonce is consumed before the OAuth token exchange');
  assert.match(callback.headers.get('set-cookie') || '', /mw_owner_oauth_nonce=;.*Partitioned/i);
  const replay = await fetch(callbackUrl, {
    headers: { Cookie: nonceCookie }, redirect: 'manual',
  });
  assert.equal(replay.status, 400, 'callback replay is rejected after nonce consumption');

  const previewOrigin = 'https://portfolio.example';
  const previewStart = await fetch(`${origin}/api/admin/oauth/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: previewOrigin,
      'X-Forwarded-Host': 'portfolio.example',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({ origin: previewOrigin }),
  });
  assert.equal(previewStart.status, 200, 'OAuth start accepts the browser origin behind the Preview proxy');
  const previewAuthorizationUrl = new URL((await previewStart.json()).authorizationUrl);
  const previewState = previewAuthorizationUrl.searchParams.get('state');
  const previewNonceCookie = previewStart.headers.get('set-cookie')?.split(';', 1)[0];
  const previewCallback = await fetch(
    `${origin}/api/admin/oauth/callback?code=isolated-code&state=${encodeURIComponent(previewState)}`,
    {
      headers: {
        Cookie: previewNonceCookie,
        'X-Forwarded-Host': 'portfolio.example',
        'X-Forwarded-Proto': 'https',
      },
      redirect: 'manual',
    },
  );
  assert.equal(previewCallback.status, 303, 'OAuth callback accepts the public host forwarded by Preview');

  const rejectedForeignOrigin = await fetch(`${origin}/api/admin/oauth/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://attacker.example',
      'X-Forwarded-Host': 'portfolio.example',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({ origin: 'https://attacker.example' }),
  });
  assert.equal(rejectedForeignOrigin.status, 403, 'foreign browser origins are rejected against the trusted proxy host');

  context.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closeContentStore();
  });

  const unauthorized = await fetch(`${origin}/api/admin/content`);
  assert.equal(unauthorized.status, 401);

  const publicInitial = await fetch(`${origin}/api/content`);
  assert.equal(publicInitial.status, 200);
  const publicData = await publicInitial.json();
  assert.equal(publicData.projects.length, 7);
  assert.equal(publicData.skills.length, 5);

  const adminRead = await fetch(`${origin}/api/admin/content`, { headers: { Cookie: cookieHeader } });
  assert.equal(adminRead.status, 200);
  const me = await fetch(`${origin}/api/admin/auth/me`, { headers: { Cookie: cookieHeader } });
  assert.deepEqual(await me.json(), { authenticated: true });
  const current = await adminRead.json();
  assert.equal(current.revision, 1);

  const updated = structuredClone(current);
  const expectedRevision = updated.revision;
  delete updated.revision;
  updated.projects[0].name = 'Isolated integration project';
  updated.skills[0].items = [...updated.skills[0].items, 'Isolated validation skill'];

  const write = await fetch(`${origin}/api/admin/content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
    body: JSON.stringify({ revision: expectedRevision, content: updated }),
  });
  assert.equal(write.status, 200);
  const saved = await write.json();
  assert.equal(saved.revision, 2);
  assert.equal(saved.projects[0].name, 'Isolated integration project');

  const staleWrite = await fetch(`${origin}/api/admin/content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
    body: JSON.stringify({ revision: expectedRevision, content: updated }),
  });
  assert.equal(staleWrite.status, 409);

  const invalidContent = structuredClone(updated);
  invalidContent.projects[0].unexpectedField = 'not allowed';
  const invalidWrite = await fetch(`${origin}/api/admin/content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
    body: JSON.stringify({ revision: saved.revision, content: invalidContent }),
  });
  assert.equal(invalidWrite.status, 400);

  const oversizedCv = await fetch(`${origin}/api/admin/uploads/cv`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf', Origin: origin, Cookie: cookieHeader },
    body: Buffer.alloc(10 * 1024 * 1024 + 1),
  });
  assert.equal(oversizedCv.status, 413);
  assert.deepEqual(await oversizedCv.json(), { error: 'upload_too_large' });

  const publicAfter = await fetch(`${origin}/api/content`);
  assert.equal(publicAfter.status, 200);
  const publicUpdated = await publicAfter.json();
  assert.equal(publicUpdated.projects[0].name, 'Isolated integration project');
  assert.equal(publicUpdated.skills[0].items.includes('Isolated validation skill'), true);

  const crossOriginLogout = await fetch(`${origin}/api/admin/auth/logout`, {
    method: 'POST', headers: { Cookie: cookieHeader },
  });
  assert.equal(crossOriginLogout.status, 403, 'logout remains protected by same-origin checks');

  const logout = await fetch(`${origin}/api/admin/auth/logout`, {
    method: 'POST', headers: { Cookie: cookieHeader, Origin: origin },
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /mw_owner_session=;.*Max-Age=0/);
  assert.match(logout.headers.get('set-cookie'), /Partitioned/i);
  const loggedOut = await fetch(`${origin}/api/admin/auth/me`, { headers: { Cookie: cookieHeader } });
  assert.deepEqual(await loggedOut.json(), { authenticated: false });
  const deniedAfterLogout = await fetch(`${origin}/api/admin/content`, { headers: { Cookie: cookieHeader } });
  assert.equal(deniedAfterLogout.status, 401);
});
