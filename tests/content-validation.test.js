import test from 'node:test';
import assert from 'node:assert/strict';
import { initialContent, validateContent } from '../server/content-store.js';

test('initial portfolio seed conforms to the explicit content schema', () => {
  const result = validateContent(initialContent());
  assert.equal(result.ok, true, JSON.stringify(result.errors || []));
  assert.equal(result.value.projects.length, 7);
  assert.equal(result.value.skills.length, 5);
  assert.equal(result.value.portraitKey, null);
  assert.equal(result.value.cvKey, null);
});

test('content validation rejects unrecognized top-level and project properties', () => {
  const base = initialContent();
  assert.equal(validateContent({ ...base, users: [] }).ok, false);
  assert.equal(validateContent({ ...base, projects: [{ ...base.projects[0], role: 'admin' }] }).ok, false);
});

test('content validation rejects unsafe URLs, CSS classes, malformed IDs and duplicate records', () => {
  const base = initialContent();
  const javascriptLink = { ...base.projects[0], demo: 'javascript:alert(1)' };
  assert.equal(validateContent({ ...base, projects: [javascriptLink, ...base.projects.slice(1)] }).ok, false);

  const unsupportedTone = { ...base.projects[0], tone: 'custom-class' };
  assert.equal(validateContent({ ...base, projects: [unsupportedTone, ...base.projects.slice(1)] }).ok, false);

  const malformedId = { ...base.projects[0], id: '../admin' };
  assert.equal(validateContent({ ...base, projects: [malformedId, ...base.projects.slice(1)] }).ok, false);

  assert.equal(validateContent({ ...base, projects: [base.projects[0], base.projects[0]] }).ok, false);
  assert.equal(validateContent({ ...base, skills: [base.skills[0], base.skills[0]] }).ok, false);
});

test('content validation only returns explicitly supported project and skill fields', () => {
  const base = initialContent();
  const project = { ...base.projects[0], arbitrary: 'ignored is not accepted' };
  const rejected = validateContent({ ...base, projects: [project, ...base.projects.slice(1)] });
  assert.equal(rejected.ok, false);

  const valid = validateContent(base);
  assert.equal(valid.ok, true);
  assert.equal(Object.hasOwn(valid.value.projects[0], 'number'), false);
});
