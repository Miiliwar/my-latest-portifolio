import test from 'node:test';
import assert from 'node:assert/strict';
import { projects } from '../src/data/content.js';
import { filterProjects } from '../src/data/filterProjects.js';
import { heroHeadlines } from '../src/data/heroHeadlines.js';
import en from '../src/i18n/translations/en.js';
import am from '../src/i18n/translations/am.js';
import om from '../src/i18n/translations/om.js';
import ar from '../src/i18n/translations/ar.js';

const dictionaries = { en, am, om, ar };

test('hero rotator uses all ten headlines verbatim and in the supplied order', () => {
  assert.deepEqual(heroHeadlines.map(({ text }) => text), [
    "WHAT'S SLOWING YOUR BUSINESS DOWN? LET'S BUILD A SOLUTION.",
    "TIRED OF DOING EVERYTHING MANUALLY? LET'S AUTOMATE YOUR BUSINESS.",
    "WHAT BUSINESS PROBLEM IS KEEPING YOU BUSY? LET'S MAKE TECHNOLOGY HANDLE IT.",
    "WHAT IF YOUR BUSINESS COULD DO MORE WITH LESS EFFORT? LET'S MAKE IT HAPPEN.",
    "STILL WASTING TIME ON REPETITIVE TASKS? LET'S PUT AI TO WORK FOR YOU.",
    "WHAT'S YOUR BIGGEST BUSINESS CHALLENGE? I'LL TURN IT INTO A DIGITAL SOLUTION.",
    'WHY WORK HARDER ON REPETITIVE TASKS WHEN SMART SOFTWARE CAN DO THEM FOR YOU?',
    'YOUR BUSINESS HAS PROBLEMS. I BUILD DIGITAL SOLUTIONS THAT SOLVE THEM.',
    'READY TO LET AI AND SOFTWARE HANDLE THE BUSYWORK WHILE YOU FOCUS ON GROWING?',
    "WHAT IF YOUR NEXT BUSINESS SOLUTION WAS JUST ONE IDEA AWAY? LET'S BUILD IT.",
  ]);
  assert.equal(heroHeadlines.length, 10);
  assert.ok(heroHeadlines.every(({ text, accent }) => text.includes(accent)));
});

function structure(value) {
  if (Array.isArray(value)) return ['array', ...value.map(structure)];
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, structure(value[key])]));
  }
  return typeof value;
}

test('all projects can be selected and every supplied demo URL is preserved', () => {
  assert.equal(filterProjects(projects, 'all').length, 7);
  assert.equal(projects.find((project) => project.id === 'osu').demo, 'https://osu-ai.lovable.app/');
  assert.equal(projects.find((project) => project.id === 'tibabude').demo, 'https://tibabudeschool.com/');
});

test('project categories filter to their assigned records', () => {
  assert.deepEqual(filterProjects(projects, 'web').map((project) => project.id), ['batu-tourism', 'tibabude']);
  assert.deepEqual(filterProjects(projects, 'business').map((project) => project.id), ['humsj-shop', 'batu-tech']);
  assert.deepEqual(filterProjects(projects, 'ai').map((project) => project.id), ['osu', 'milichat']);
});

test('in-development filter includes each project explicitly marked in development', () => {
  assert.deepEqual(filterProjects(projects, 'dev').map((project) => project.id), ['coffee-ai', 'milichat']);
});

test('English, Amharic, Afaan Oromo, and Arabic dictionaries have the same complete structure', () => {
  for (const [language, dictionary] of Object.entries(dictionaries)) {
    assert.deepEqual(structure(dictionary), structure(en), `${language} translation structure differs from English`);
  }
  assert.equal(Object.keys(dictionaries).length, 4);
});

test('all four learning phases and all seven project descriptions are present in every language', () => {
  for (const [language, dictionary] of Object.entries(dictionaries)) {
    assert.equal(dictionary.journey.phases.length, 4, `${language} phases`);
    assert.equal(Object.keys(dictionary.projects.descriptions).length, 7, `${language} project descriptions`);
  }
});

test('the English professional identity includes the technology entrepreneur role', () => {
  assert.match(en.about.identity, /Technology Entrepreneur/);
});
