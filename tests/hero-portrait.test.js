import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultHeroPortraitUrl, getEffectiveHeroPortraitUrl, legacyStoredHeroPortraitUrl } from '../src/data/heroPortrait.js';

test('the supplied transparent portrait remains the hero default until an owner replacement exists', () => {
  assert.equal(getEffectiveHeroPortraitUrl(null), defaultHeroPortraitUrl);
  assert.equal(getEffectiveHeroPortraitUrl(undefined), defaultHeroPortraitUrl);
});

test('a newly uploaded owner portrait becomes the effective hero portrait', () => {
  assert.equal(getEffectiveHeroPortraitUrl('/manus-storage/public/portfolio/portrait/new-owner-photo.png'), '/manus-storage/public/portfolio/portrait/new-owner-photo.png');
});

test('the legacy portrait remains ignored and falls back to the supplied default', () => {
  assert.equal(getEffectiveHeroPortraitUrl(legacyStoredHeroPortraitUrl), defaultHeroPortraitUrl);
});
