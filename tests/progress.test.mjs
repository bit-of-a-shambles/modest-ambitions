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
  assert.match(home, /Studio notes <span>\[AI Generated\]<\/span>/);
  assert.match(home, /href="#progress" aria-controls="progress" aria-expanded="false"/);
  assert.match(home, /href="#studio-notes" aria-controls="progress" aria-expanded="true"/);
  assert.equal(home.match(/<section id="progress"/g).length, 1);
  const timeline = renderNotes(entries);
  assert.doesNotMatch(timeline, /<script|<iframe|data:|\/private\/|Snov|Marcode/i);
  const ids = [...timeline.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const targets = new Set(ids.map(id => '#' + id));
  assert.equal(targets.size, ids.length);
  for (const [, href] of timeline.matchAll(/href="([^"]*)"/g)) assert.ok(targets.has(href), href);
  assert.deepEqual([...timeline.matchAll(/<time datetime="([^"]+)"/g)].map(m => m[1]), entries.map(e => e.date));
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

test('a calendar week runs from Monday to Sunday even across a year boundary', () => {
  const dates = ['2027-01-04', '2027-01-03', '2027-01-01', '2026-12-28', '2026-12-27'];
  const timeline = renderNotes(dates.map(date => ({ ...entry, date })), dates[0]);
  const weeks = [...timeline.matchAll(/<article id="week-([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.deepEqual(weeks.map(([, date, html]) => [date, ...[...html.matchAll(/<time datetime="([^"]+)"/g)].map(m => m[1])]), [
    ['2027-01-04', '2027-01-04'],
    ['2026-12-28', '2027-01-03', '2027-01-01', '2026-12-28'],
    ['2026-12-21', '2026-12-27'],
  ]);
  const index = timeline.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.equal(index.match(/A &amp; B/g).length, 3, 'each project appears once per week in the index');
  assert.match(weeks[1][2], /href="#week-2027-01-04"[^>]*>Newer/);
  assert.match(weeks[1][2], /href="#week-2026-12-21"[^>]*>Older/);
});

test('prepending a week preserves earlier links and skips weeks without updates', () => {
  const initial = updateHome(base, render([entry]));
  assert.match(initial, /A &amp; B/);
  assert.match(initial, /id="progress-2026-12-19"/);
  assert.doesNotMatch(initial, /Newer|Older|All weeks/);
  assert.match(initial, /1 week\b/);
  assert.equal(updateHome(initial, render([entry])), initial);
  const january = { date: '2027-01-01', notes: [{ project: 'A', detail: 'Another update.' }] };
  const next = updateHome(initial, renderNotes([january, entry], january.date));
  assert.ok(next.startsWith('Header\n      <!-- studio notes begin -->'));
  assert.ok(next.endsWith('      <!-- studio notes end -->\nFooter'));
  assert.match(next, /id="progress-2027-01-01"[\s\S]*Another update\.[\s\S]*id="progress-2026-12-19"[\s\S]*Public text\./);
  assert.match(next, /href="#week-2026-12-14"[^>]*>Older/);
  assert.match(next, /href="#week-2026-12-28"[^>]*>Newer/);
  assert.doesNotMatch(next, /week-2026-12-21/);
  assert.match(next, /2 weeks/);
  assert.equal(next.match(/\[AI Generated\]/g).length, 1);
});

test('a refresh accepts corrections but refuses to erase an existing date', () => {
  const older = { ...entry, date: '2026-12-18' };
  const initial = updateHome(base, render([entry, older]));
  const corrected = { ...entry, notes: [{ project: 'A & B', detail: 'Correction.' }] };
  assert.match(updateHome(initial, render([corrected, older])), /Correction\./);
  assert.throws(() => updateHome(initial, render([entry])), /2026-12-18/);
  assert.throws(() => updateHome(initial, render([older])), /2026-12-19/);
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
