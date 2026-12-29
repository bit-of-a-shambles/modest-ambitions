// By default fulfil requests from public-site/ directly, without a local server.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const updates = require('../docs/progress.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const origin = process.env.HOMEPAGE_TEST_ORIGIN || 'http://127.0.0.1:8766';
  const screenshotDir = process.env.HOMEPAGE_SCREENSHOT_DIR;
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

  try {
    for (const [name, width, javaScriptEnabled] of [
      ['desktop', 1280, true],
      ['mobile', 390, true],
      ['narrow', 320, true],
      ['no-js', 390, false],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 }, javaScriptEnabled,
      });
      const page = await context.newPage();
      const errors = [];
      const externalRequests = [];
      page.on('pageerror', error => errors.push(error.message));
      // Follow real links without reaching product accounts or Google Analytics.
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
          if (process.env.HOMEPAGE_TEST_ORIGIN) return route.continue();
          const local = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
          return route.fulfill({ path: resolve(__dirname, '../public-site', '.' + local) });
        }
        externalRequests.push(url.href);
        if (route.request().isNavigationRequest()) {
          return route.fulfill({ contentType: 'text/html', body: '<h1>Product destination</h1>' });
        }
        return route.fulfill({ contentType: 'application/javascript', body: '' });
      });

      const checkRegisterDetails = async () => {
        assert.match(await page.locator('main').innerText(), /Companies House number 17363389/);
        assert.equal(await page.locator('a[href*="company-information.service.gov.uk"], a[href*="companieshouse.gov.uk"]').count(), 0);
      };
      const response = await page.goto(origin);
      assert.equal(response.status(), 200);
      await checkRegisterDetails();
      await page.getByRole('heading', { level: 1, name: /Modest Ambitions/ }).waitFor();
      const archive = page.locator('#studio-notes');
      const summary = archive.locator('.notes-bar');
      const browse = summary.getByRole('link', { name: /^Browse/ });
      const close = summary.getByRole('link', { name: 'Close notes' });
      const progress = page.locator('#progress');
      const active = progress.locator('article:visible');
      const index = progress.getByRole('navigation', { name: 'All weeks' });
      const weeks = await progress.locator('article').evaluateAll(items => items.map(el => '#' + el.id));
      const checkWeek = async (number) => {
        await progress.locator(weeks[number]).waitFor({ state: 'visible', timeout: 3000 });
        assert(await close.isVisible());
        assert.equal(await active.count(), 1);
        assert.equal('#' + await active.getAttribute('id'), weeks[number]);
        assert.equal(await active.locator('h3 a').getAttribute('href'), weeks[number]);
        assert(await index.isHidden());
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'weekly notes fit viewport');
      };
      assert.match(await summary.innerText(), /Studio notes\s+\[AI Generated\]/);
      assert(await summary.getByText('[AI Generated]', {exact:true}).isVisible());
      assert.match(await summary.innerText(), new RegExp(weeks.length + ' weeks'));
      assert(await progress.isHidden());
      assert((await archive.boundingBox()).height <= 48, 'the closed archive fits one line');
      assert.equal(await progress.locator('time').first().getAttribute('datetime'), updates[0].date);
      assert.equal(externalRequests.length, 0, 'no external requests before consent');
      if (javaScriptEnabled) {
        await page.getByRole('button', { name: 'No thanks', exact: true }).click();
      }

      await browse.focus();
      await page.keyboard.press('Enter');
      await checkWeek(0);
      await close.focus();
      await page.keyboard.press('Enter');
      await progress.waitFor({ state: 'hidden' });
      await page.getByRole('link', { name: 'Studio notes', exact: true }).click();
      assert.equal(new URL(page.url()).hash, '#progress');
      await checkWeek(0);
      await active.getByRole('link', { name: /^Older/ }).click();
      await checkWeek(1);
      await active.getByRole('link', { name: /^Newer/ }).click();
      await checkWeek(0);
      await active.getByRole('link', { name: 'All weeks' }).click();
      assert.equal(await active.count(), 0);
      assert.deepEqual(await index.locator('a').evaluateAll(links => links.map(a => a.hash)), weeks);
      assert(await index.locator('a[href="#week-2026-12-14"]').getByText(/LookupDock/).isVisible());
      await index.locator('a').last().click();
      await checkWeek(weeks.length - 1);
      await page.reload();
      await checkWeek(weeks.length - 1);
      assert.equal(new URL(page.url()).hash, weeks.at(-1));
      for (const { date, notes } of updates) {
        const item = progress.locator('#progress-' + date);
        assert.equal(await item.locator('h4 a').getAttribute('href'), '#progress-' + date);
        assert.deepEqual(await item.locator('dt').allTextContents(), notes.map(n => n.project));
        assert.deepEqual(await item.locator('dd').allTextContents(), notes.map(n => n.detail));
      }
      const relayNote = progress.locator('dd').filter({ hasText: /stopped building Relay/ });
      assert.match(await relayNote.innerText(), /stopped building.*T3 Code.*opportunity cost/);
      assert.doesNotMatch(await page.content(), /liquidat(?:or|ion)|lending auctions?|defi-allocator|control-centre\.html/i);

      // A bookmarked date must reveal the right week, even on a fresh visit without scripts.
      await page.goto(origin + '/#progress-2026-12-15');
      await page.reload();
      await checkWeek(weeks.indexOf('#week-2026-12-14'));
      const saved = page.locator('#progress-2026-12-15');
      assert(await saved.evaluate(el => el.matches(':target')));
      assert.deepEqual(await active.locator('time').evaluateAll(items => items.map(t => t.dateTime)),
        updates.map(item => item.date).filter(date => date >= '2026-12-14' && date <= '2026-12-20'));
      const heading = await saved.locator('h4').boundingBox();
      const controls = await active.locator('header').boundingBox();
      assert(heading.y >= controls.y + controls.height - 1 && heading.y < 900, 'date is clear of the week controls');
      await close.click();
      assert(await progress.isHidden());
      assert((await summary.boundingBox()).y >= 0, 'closing returns to the archive row');
      await page.goBack();
      await checkWeek(weeks.indexOf('#week-2026-12-14'));
      assert(await saved.evaluate(el => el.matches(':target')));
      await active.getByRole('link', { name: 'All weeks' }).click();
      await index.locator('a').first().click();
      await checkWeek(0);
      await close.click();
      assert(await progress.isHidden());

      const portfolio = page.locator('#portfolio + ul');
      const lookup = portfolio.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'LookupDock', exact: true }) });
      assert.match(await lookup.innerText(), /Live\./);
      assert.match(await lookup.innerText(), /phone numbers, email addresses and IP addresses.*CSV.*API and MCP/);
      assert.doesNotMatch(await lookup.innerText(), /free checks|no card|coming soon/i);
      const popadex = portfolio.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'PopaDex', exact: true }) });
      assert.match(await popadex.innerText(), /Live on web and iPhone/);
      assert.match(await popadex.innerText(), /what you own, what you owe.*net worth.*different currencies/);
      assert.doesNotMatch(await popadex.innerText(), /Premium|support/i);
      assert.doesNotMatch(await portfolio.innerHTML(), /relay/i);
      assert.doesNotMatch(await page.locator('main').innerText(), /Reorder CSV|Shopify/i);
      assert.doesNotMatch(await popadex.innerText(), /developed and operated by/);
      assert.equal(await page.getByText('Services being tested', { exact: true }).count(), 0);

      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Failed experiments' }).click();
      assert.equal(new URL(page.url()).hash, '#experiments');
      await page.getByRole('heading', { name: 'Failed experiments', exact: true }).waitFor();
      const failures = page.locator('#experiments + ul');
      for (const [label, rationale] of [
        ['Unbilled tree work', /general inboxes.*billing.*bounced.*would pay/],
        ['Cleaning up appliance testing records', /shopping for software.*Errors.*pay for a one-off cleanup/],
        ['Restaurant delivery payouts', /changed the buyer.*Nobody wrote back to say yes/],
        ['Outoffer', /merchants.*poor fit/],
      ]) {
        const item = failures.getByRole('listitem').filter({ has: page.getByText(label, {exact:true}) });
        assert.equal(await item.count(), 1, `${label} is listed under failed experiments`);
        assert.match(await item.innerText(), rationale);
      }
      assert.equal(await failures.locator('a[href*="audits.modestambitions.studio"]').count(), 0);

      for (const [label, destination] of [
        ['LookupDock', 'https://lookupdock.com/'],
      ]) {
        await page.getByRole('link', { name: label, exact: true }).last().click();
        await page.getByRole('heading', { name: 'Product destination' }).waitFor();
        assert.equal(page.url(), destination);
        await page.goBack();
      }
      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Support & contact', exact: true }).click();
      await page.getByRole('heading', { name: 'Support & contact', exact: true }).waitFor();
      await checkRegisterDetails();
      assert.equal(await page.getByRole('link', { name: 'support@popadex.com', exact: true }).getAttribute('href'), 'mailto:support@popadex.com');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'support fits viewport');
      const domains = await page.goto(origin + '/outbound-email/');
      assert.equal(domains.status(), 200);
      await checkRegisterDetails();
      assert.match(await page.locator('main').innerText(), /modestambitions\.co.*modestambitions\.studio.*Reply "no"/s);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'email domains fit viewport');
      await page.goto(origin);

      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'page fits viewport');
      assert.deepEqual(errors, [], 'no browser JavaScript errors');
      assert(!externalRequests.some(url => /google-analytics|googletagmanager/.test(url)), 'no analytics sent by the test');
      if (screenshotDir && name !== 'no-js') {
        await page.screenshot({ path: `${screenshotDir}/${name}.png`, fullPage: true });
      }
      await context.close();
      console.log(`PASS ${name}: weekly archive, permanent links, availability, navigation, support and layout`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
