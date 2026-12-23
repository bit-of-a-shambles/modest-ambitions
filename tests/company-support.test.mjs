import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = new URL('../public-site/', import.meta.url);
const home = readFileSync(new URL('index.html', root), 'utf8');
const support = readFileSync(new URL('support/index.html', root), 'utf8');

test('homepage clearly associates the trading name and PopaDex with the legal entity', () => {
  assert.match(home, /trading name of <strong>Administrative Burden Ltd/);
  assert.match(home, /This is our official company website/);
  assert.match(home, /Our current focus is [\s\S]*?>PopaDex<\/a>[\s\S]*?>LookupDock<\/a>/);
  assert.match(home, /href="\/support\/"/);
  assert.match(home, /17363389/);
  assert.match(home, /WC2H 9JQ/);
});

test('public support page provides working contact destinations and legal details', () => {
  assert.match(support, /href="mailto:support@popadex.com"/);
  assert.match(support, /href="mailto:hello@modestambitions.co"/);
  assert.match(support, /without signing in or buying a product/);
  assert.match(support, /account deletion or privacy requests/);
  assert.match(support, /Never send passwords, verification codes/);
  assert.match(support, /17363389/);
  assert.match(support, /WC2H 9JQ/);
});

test('company details remain readable without linking to the public register', () => {
  for (const file of readdirSync(root, { recursive: true }).filter(path => path.endsWith('.html'))) {
    const html = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(html, /company-information\.service\.gov\.uk|companieshouse\.gov\.uk/i, file);
  }

  for (const path of ['', 'support/', 'outbound-email/', 'arborist-invoice-audit/',
    'delivery-payout-reconciliation/', 'pat-testing-records/']) {
    const file = path + 'index.html';
    const html = readFileSync(new URL(file, root), 'utf8');
    assert.match(html, /Administrative Burden Ltd/, file);
    assert.match(html, /England and Wales/, file);
    assert.match(html, /Companies House number 17363389/, file);
    assert.match(html, /71-75 Shelton Street[\s\S]*Covent Garden[\s\S]*London[\s\S]*WC2H 9JQ/, file);
  }
});

test('local navigation links resolve to published files', () => {
  for (const html of [home, support]) {
    for (const [, href] of html.matchAll(/href="(\/[^"#]*)"/g)) {
      const path = href.endsWith('/') ? `${href}index.html` : href;
      assert.ok(existsSync(resolve(root.pathname, `.${path}`)), href);
    }
  }
});
