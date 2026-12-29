// Only reviewed editorial copy belongs in this source. No private data imports.
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const begin = '      <!-- studio notes begin -->\n';
const end = '      <!-- studio notes end -->';
const digest = text => createHash('sha256').update(text).digest('hex');
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const weekDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// The source already contains Zürich calendar dates. Do calendar arithmetic in UTC
// so a clock change cannot move Sunday or Monday into an adjacent week.
function mondayOf(day) {
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

// This also applies to older entries when rebuilding the archive.
const privateResearch = /\bliquidat(?:or|ion)s?\b|lending auctions?|defi-allocator/iu;

function checkFields(item, fields) {
  if (!item || Object.keys(item).sort().join(',') !== fields) {
    throw new Error(`Expected only ${fields} fields`);
  }
}

function publicText(value, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength || privateResearch.test(value) ||
      /[<>@\p{Cc}\p{Cf}$£€]|https?:|www\.|\/Users\/|\.env\b|\b(?:MRR|ARR|API[_ -]?KEY|PRIVATE[_ -]?KEY|SECRET|PASSWORD)\b|\d{7,}/iu.test(value)) {
    throw new Error('Review public copy. Use short plain text without private figures, links or contact details.');
  }
  return value.trim().replaceAll('&', '&amp;');
}

export function renderNotes(entries, today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date())) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('No progress entries');
  let previous;
  const issues = entries.map(entry => {
    checkFields(entry, 'date,notes');
    const { date, notes } = entry;
    const day = new Date(date + 'T00:00:00Z');
    if (typeof date !== 'string' || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
        date > today || (previous && date >= previous)) {
      throw new Error('Use past or current YYYY-MM-DD dates once each, newest first');
    }
    previous = date;
    if (!Array.isArray(notes) || !notes.length) throw new Error('Empty progress entry');
    const projects = [];
    const items = notes.map(note => {
      checkFields(note, 'detail,project');
      const project = publicText(note.project, 48);
      projects.push(project);
      return `                  <dt>${project}</dt>\n                  <dd>${publicText(note.detail, 500)}</dd>`;
    });
    return { date, monday: mondayOf(day), label: dateFormat.format(day), short: dayLabel.format(day), projects, items };
  });

  const weeks = Array.from(Map.groupBy(issues, issue => issue.monday), ([monday, days]) => ({
    id: 'week-' + monday,
    label: weekDate.format(new Date(monday)),
    projects: [...new Set(days.flatMap(day => day.projects))].join(', '),
    days,
  }));
  const count = weeks.length === 1 ? '1 week' : `${weeks.length} weeks`;
  const lines = [
    '      <div id="studio-notes" tabindex="-1">',
    '        <div class="notes-bar">',
    '          <h2 id="progress-title">Studio notes <span>[AI Generated]</span></h2>',
    `          <a href="#progress" aria-controls="progress" aria-expanded="false">Browse ${count}</a>`,
    '          <a href="#studio-notes" aria-controls="progress" aria-expanded="true">Close notes</a>',
    '        </div>',
    '        <section id="progress" aria-labelledby="progress-title" tabindex="-1">',
  ];
  if (weeks.length > 1) {
    lines.push('          <nav id="all-weeks" aria-label="All weeks" tabindex="-1">',
      '            <h3>All weeks</h3>');
    for (const week of weeks) {
      lines.push(`            <a href="#${week.id}"><strong>${week.label}</strong> <span>${week.projects}</span></a>`);
    }
    lines.push('          </nav>');
  }
  for (const [i, week] of weeks.entries()) {
    const newer = weeks[i - 1];
    const older = weeks[i + 1];
    lines.push(
      `          <article id="${week.id}" tabindex="-1">`,
      '            <header>',
      `              <h3><a href="#${week.id}">Week of ${week.label}</a></h3>`,
    );
    if (newer) lines.push(`              <a href="#${newer.id}" aria-label="Newer week, ${newer.label}">Newer</a>`);
    if (weeks.length > 1) lines.push('              <a href="#all-weeks">All weeks</a>');
    if (older) lines.push(`              <a href="#${older.id}" aria-label="Older week, ${older.label}">Older</a>`);
    lines.push('            </header>', '            <ol>');
    for (const day of week.days) {
      lines.push(
        `              <li id="progress-${day.date}" tabindex="-1">`,
        `                <h4><a href="#progress-${day.date}" aria-label="${day.label}"><time datetime="${day.date}">${day.short}</time></a></h4>`,
        '                <dl>', ...day.items, '                </dl>',
        '              </li>',
      );
    }
    lines.push('            </ol>', '          </article>');
  }
  return [...lines, '        </section>', '      </div>', ''].join('\n');
}

export function updateHome(home, notes) {
  const halves = home.split(begin);
  const rest = halves[1]?.split(end);
  if (halves.length !== 2 || rest.length !== 2 || halves[0].includes(end)) {
    throw new Error('Expected exactly one studio notes area');
  }
  const [old, suffix] = rest;
  const checked = text => `      <!-- generated by scripts/progress.mjs ${digest(text)} -->\n${text}`;
  if (old && old !== checked(old.slice(old.indexOf('\n') + 1))) {
    throw new Error('Studio notes were edited directly. Reconcile the local changes before refreshing.');
  }
  // Both the original archive and the timeline identify each issue by its time element.
  for (const [, date] of old.matchAll(/<time datetime="(\d{4}-\d{2}-\d{2})"/g)) {
    if (!notes.includes(`<time datetime="${date}"`)) {
      throw new Error(`Missing studio notes for ${date}. Keep earlier dates in docs/progress.json.`);
    }
  }
  return halves[0] + begin + checked(notes) + end + suffix;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2] ?? '--check';
  if (!['--write', '--check'].includes(action) || process.argv.length > 3) {
    throw new Error('Usage: node scripts/progress.mjs [--check|--write]');
  }
  const file = fileURLToPath(new URL('../public-site/index.html', import.meta.url));
  const entries = JSON.parse(readFileSync(new URL('../docs/progress.json', import.meta.url), 'utf8'));
  const existing = readFileSync(file, 'utf8');
  const updated = updateHome(existing, renderNotes(entries));
  if (updated === existing) {
    console.log(`Local homepage matches studio notes for ${entries[0].date}.`);
  } else if (action === '--write') {
    const temp = file + '.' + process.pid + '.tmp';
    writeFileSync(temp, updated, { flag: 'wx' });
    renameSync(temp, file);
    console.log(`Refreshed local studio notes for ${entries[0].date}. No publication.`);
  } else {
    console.error('Local studio notes differ. Review docs/progress.json before running --write.');
    process.exitCode = 1;
  }
}
