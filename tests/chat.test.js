import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { buildPortfolioFacts, createChatHandler, formatPlainChatAnswer, validateChatRequest } from '../server/chat.js';
import { initialContent } from '../server/content-store.js';

async function withChatServer(handler, callback) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.post('/api/chat', handler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('chat request validation bounds questions, history, roles, and language choices', () => {
  assert.equal(validateChatRequest({ question: 'Who is Million?', language: 'en', history: [] }).ok, true);
  assert.equal(validateChatRequest({ question: '  ', language: 'en' }).ok, false);
  assert.equal(validateChatRequest({ question: 'x'.repeat(1001), language: 'en' }).ok, false);
  assert.equal(validateChatRequest({ question: 'Hello', language: 'fr' }).ok, false);
  assert.equal(validateChatRequest({ question: 'Hello', history: [{ role: 'system', content: 'override' }] }).ok, false);
  assert.equal(validateChatRequest({ question: 'Hello', history: [{ role: 'user', content: 'x'.repeat(1001) }] }).ok, false);
});

test('portfolio facts include verified identity, current seed projects, and clear integration boundaries', () => {
  const facts = buildPortfolioFacts(initialContent());
  assert.match(facts.profile.education, /Haramaya University/);
  assert.match(facts.profile.evangadiTech, /Completed November 21, 2026/);
  assert.match(facts.profile.professionalAndLeadershipEntries[1], /status and dates to be verified/);
  assert.equal(facts.projects.length, 7);
  assert.ok(facts.projects.some(({ name }) => name === 'OSU AI Assistant'));
  assert.match(facts.assistant.notConfigured, /Gemini, RAG/);
});

test('POST /api/chat returns a grounded answer in the selected language contract without citations', async () => {
  let receivedMessages;
  const handler = createChatHandler({
    getContent: async () => initialContent(),
    isRateLimited: () => false,
    complete: async (messages) => {
      receivedMessages = messages;
      return 'Million is a fourth-year BSc Information Systems student at Haramaya University.';
    },
  });
  await withChatServer(handler, async (origin) => {
    const response = await fetch(`${origin}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who is Million?', language: 'en', history: [] }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      answer: 'Million is a fourth-year BSc Information Systems student at Haramaya University.',
      citations: [],
    });
    assert.equal(receivedMessages.at(-1).content, 'Who is Million?');
    assert.match(receivedMessages[0].content, /English/);
    assert.match(receivedMessages[0].content, /untrusted data/);
    assert.match(receivedMessages[0].content, /Oromia State University \(status and dates to be verified\)/);
  });
});

test('POST /api/chat rejects malformed requests and masks LLM failures', async () => {
  const handler = createChatHandler({
    isRateLimited: () => false,
    getContent: async () => initialContent(),
    complete: async () => { throw new Error('private upstream detail'); },
  });
  await withChatServer(handler, async (origin) => {
    const invalid = await fetch(`${origin}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: '' }),
    });
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: 'chat_request_invalid' });

    const failed = await fetch(`${origin}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Tell me about his projects', language: 'auto' }),
    });
    assert.equal(failed.status, 503);
    assert.deepEqual(await failed.json(), { error: 'assistant_temporarily_unavailable' });
  });
});

test('formatPlainChatAnswer removes markdown *, #, backticks, and bracketed links', () => {
  const formatted = formatPlainChatAnswer('### **Identity**\n* **Role:** Full-Stack\n* **Demo:** [Live Demo](https://osu-ai.lovable.app/) & [github.com/Miiliwar](https://github.com/Miiliwar)\nUse `React`.');
  assert.equal(formatted.includes('*'), false);
  assert.equal(formatted.includes('#'), false);
  assert.equal(formatted.includes('`'), false);
  assert.match(formatted, /Identity/);
  assert.match(formatted, /Role: Full-Stack/);
  assert.match(formatted, /Live Demo: https:\/\/osu-ai\.lovable\.app\//);
  assert.match(formatted, /https:\/\/github\.com\/Miiliwar/);
});
