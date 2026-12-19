import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { createContactHandler, DEFAULT_CONTACT_RECIPIENT, validateContactSubmission } from '../server/contact.js';
import { app } from '../server.js';

test('validateContactSubmission validates fields, emails, and honeypot', () => {
  const valid = validateContactSubmission({
    name: 'Abebe',
    email: 'abebe@example.com',
    subject: 'Project Inquiry',
    message: 'Let us build an AI app.',
  });
  assert.equal(valid.ok, true);

  assert.equal(validateContactSubmission({ name: '', email: 'a@b.com', subject: 'Hi', message: 'Body' }).ok, false);
  assert.equal(validateContactSubmission({ name: 'Abebe', email: 'not-an-email', subject: 'Hi', message: 'Body' }).ok, false);
  const spam = validateContactSubmission({ name: 'Bot', email: 'bot@example.com', subject: 'Spam', message: 'Click', website: 'http://spam.example' });
  assert.equal(spam.ok, false);
  assert.equal(spam.spam, true);
});

test('POST /api/contact validates and delivers to millionwariso83@gmail.com', async (context) => {
  let deliveredPayload = null;
  let savedRecord = null;
  const testApp = express();
  testApp.use(express.json());
  testApp.post('/api/contact', createContactHandler({
    rateLimited: () => false,
    saveMessage: async (record) => { savedRecord = record; },
    trackEvent: async () => true,
    deliverEmail: async (payload) => {
      deliveredPayload = payload;
      return { channel: 'smtp', delivered: true };
    },
  }));

  const server = testApp.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const bad = await fetch(`${origin}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test', email: 'invalid', subject: 'Hi', message: 'Hello' }),
  });
  assert.equal(bad.status, 400);

  const good = await fetch(`${origin}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Visitor',
      email: 'visitor@example.com',
      subject: 'Collaboration',
      message: 'Interested in working together.',
    }),
  });
  assert.equal(good.status, 201);
  const json = await good.json();
  assert.equal(json.ok, true);
  assert.equal(json.emailDelivered, true);
  assert.equal(json.recipient, DEFAULT_CONTACT_RECIPIENT);
  assert.equal(deliveredPayload?.email, 'visitor@example.com');
});

test('admin messages endpoint requires owner authentication', async (context) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${origin}/api/admin/messages`);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'owner_login_required' });
});
