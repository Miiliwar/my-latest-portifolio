import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../server.js';
import { chunkText, classifyTrainingFile } from '../server/knowledge.js';

test('classifyTrainingFile supports PDF, Word docs, spreadsheets, text, and images', () => {
  assert.equal(classifyTrainingFile('resume.pdf', 'application/pdf')?.kind, 'pdf');
  assert.equal(classifyTrainingFile('notes.docx', '')?.kind, 'docx');
  assert.equal(classifyTrainingFile('pricing.xlsx', '')?.kind, 'sheet');
  assert.equal(classifyTrainingFile('rates.csv', 'text/csv')?.kind, 'sheet');
  assert.equal(classifyTrainingFile('faq.md', '')?.kind, 'text');
  assert.equal(classifyTrainingFile('diagram.png', 'image/png')?.kind, 'image');
  assert.equal(classifyTrainingFile('malware.exe', 'application/x-msdownload'), null);
});

test('chunkText splits long documents into overlapping chunks', () => {
  const longText = Array.from({ length: 40 }, (_, i) => `Sentence number ${i + 1} about Million Wariso software engineering and AI projects.`).join(' ');
  const chunks = chunkText(longText);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 900));
});

test('admin knowledge endpoints require owner authentication', async (context) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const list = await fetch(`${origin}/api/admin/knowledge`);
  assert.equal(list.status, 401);
  assert.deepEqual(await list.json(), { error: 'owner_login_required' });

  const upload = await fetch(`${origin}/api/admin/knowledge/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'test.txt' },
    body: Buffer.from('hello'),
  });
  assert.equal(upload.status, 401);

  const note = await fetch(`${origin}/api/admin/knowledge/note`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Test', content: 'Value' }),
  });
  assert.equal(note.status, 401);
});

