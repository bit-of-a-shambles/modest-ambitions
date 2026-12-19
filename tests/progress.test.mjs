import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { renderNotes, updateHome } from '../scripts/progress.mjs';

const home = readFileSync(new URL('../public-site/index.html', import.meta.url), 'utf8');
const entries = JSON.parse(readFileSync(new URL('../docs/progress.json', import.meta.url), 'utf8'));
const entry = { date: '2026-12-19', notes: [{ project: 'A & B', detail: 'Public text.' }] };
const base = 'Header\n      <!-- studio notes begin -->\n      <!-- studio notes end -->\nFooter';
const render = values => renderNotes(values, '2026-12-19');

test('checked-in public notes follow the reviewed source and work as static HTML', () => {
  assert.equal(updateHome(home, renderNotes(entries)), home);
  assert.match(home, /href="#progress">Studio notes/);
  assert.match(home, /<h2 id="progress-title">Studio notes <span>\[AI Generated\]<\/span>/);
  assert.equal(home.match(/<section id="progress"/g).length, 1);
  assert.match(home, /<summary>Earlier notes<\/summary>/);
  assert.doesNotMatch(renderNotes(entries), /<script|<iframe|href=|data:|\/private\/|Snov|Marcode/i);
});

test('the December notes distinguish tests and research from product launches', () => {
  const record = entries.find(note => note.date === entry.date);
  const copy = Object.fromEntries(record.notes.map(({project, detail}) => [project, detail]));
  assert.match(copy.PopaDex, /TikTok.*profile link.*haven't started on Instagram/);
  assert.match(copy['Affiliate ads'], /Official Site.*agency/);
  assert.match(copy['Pokémon cards'], /If the PopaDex test falls short.*German.*before we build/);
  assert.match(copy.Relay, /stopped building.*T3 Code.*opportunity cost/);
});

test('private research stays out of public files and the notes archive', () => {
  const root = new URL('../public-site/', import.meta.url);
  const excluded = /liquidat(?:or|ion)|lending auctions?|defi-allocator|control-centre\.html/i;
  for (const file of readdirSync(root, { recursive: true })) {
    if (/\.(html|js|css|json|xml|txt)$/i.test(file)) {
      assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), excluded, file);
    }
  }
  assert.doesNotMatch(JSON.stringify(entries), excluded);
  for (const note of [{project:'Lending auctions',detail:'Example'}, {project:'News',detail:'A liquidation'}]) {
    assert.throws(() => render([entry, {date:'2026-12-18',notes:[note]}]), /Review public copy/);
  }
});

test('the update is bounded and idempotent with an archive only when needed', () => {
  const initial = updateHome(base, render([entry]));
  assert.match(initial, /A &amp; B/);
  assert.doesNotMatch(initial, /<details>/);
  assert.match(initial, /\[AI Generated\]/);
  assert.equal(updateHome(initial, render([entry])), initial);
  const next = updateHome(initial, render([entry, { ...entry, date: '2026-12-18' }]));
  assert.ok(next.startsWith('Header\n      <!-- studio notes begin -->'));
  assert.ok(next.endsWith('      <!-- studio notes end -->\nFooter'));
  assert.match(next, /19 December 2026[\s\S]*<details>[\s\S]*18 December 2026/);
  assert.equal(next.match(/\[AI Generated\]/g).length, 1);
});

test('missing or duplicate markers and hand-edited notes fail closed', () => {
  const generated = updateHome(base, render([entry]));
  for (const input of ['no markers', base + base, generated.replace('Public text.', 'Unreviewed edit.')]) {
    assert.throws(() => updateHome(input, render([entry])));
  }
});

test('reject empty, future, duplicated, invalid and unsorted dates', () => {
  for (const input of [[], [entry,entry], [{...entry, notes:[]}], [{...entry, date:'2026-12-20'}],
    [{...entry, date:'2026-11-31'}], [{...entry,date:'2026-12-16'},entry]]) {
    assert.throws(() => render(input));
  }
});

test('the update refuses extra fields, markup, contact details and obvious internal material', () => {
  assert.throws(() => render([{ ...entry, internal: 'no' }]));
  assert.throws(() => render([{ ...entry, notes: [{ ...entry.notes[0], extra: 'no' }] }]));
  for (const detail of ['', '<script>', 'Contact someone@example.com', '+41780000000', '£20 MRR', 'https://example.org/', 'API_KEY=fixture', 'a\nb']) {
    assert.throws(() => render([{ ...entry, notes: [{ project: 'Public', detail }] }]));
  }
});
