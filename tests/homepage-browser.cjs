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
      const progress = page.locator('#progress');
      assert.equal(await progress.locator('h2 time').getAttribute('datetime'), updates[0].date);
      assert.match(await progress.locator('h2').innerText(), /Studio notes\s+\[AI Generated\]/);
      assert(await progress.getByText('[AI Generated]', {exact:true}).isVisible());
      assert.equal(externalRequests.length, 0, 'no external requests before consent');
      if (javaScriptEnabled) {
        await page.getByRole('button', { name: 'No thanks', exact: true }).click();
      }

      await page.getByRole('link', { name: 'Studio notes', exact: true }).click();
      assert.equal(new URL(page.url()).hash, '#progress');
      assert.deepEqual(await progress.locator(':scope > dl dd').allTextContents(), updates[0].notes.map(n => n.detail));
      const history = progress.locator('details');
      const archived = history.locator('dd').first();
      assert.equal(await archived.isVisible(), false);
      await history.locator('summary').click();
      assert.equal(await archived.isVisible(), true);
      assert.equal(await archived.textContent(), updates[1].notes[0].detail);
      const relayNote = progress.locator('dd').filter({ hasText: /stopped building Relay/ });
      assert.match(await relayNote.innerText(), /stopped building.*T3 Code.*opportunity cost/);
      assert.doesNotMatch(await page.content(), /liquidat(?:or|ion)|lending auctions?|defi-allocator|control-centre\.html/i);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'archive fits viewport');
      await history.locator('summary').click();
      assert.equal(await archived.isVisible(), false);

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
      console.log(`PASS ${name}: notes, archive, availability, navigation, support and layout`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
