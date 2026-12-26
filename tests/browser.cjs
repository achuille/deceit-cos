const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const engine = process.argv[2] || 'chromium';
const output = process.env.D1_DIR;
const url = 'https://d1.invalid/';
const file = fs.readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const errors = [];
const fixture = [
  'Global ID,Alias,Rarity,Default Unlock,Base Reward,Exclusive,Event,Event Year,Collection ID,Vault',
  '5,Blue_Beanie,Uncommon,TRUE,TRUE,FALSE,,,,FALSE',
  '51,Blue_Beanie,Uncommon,FALSE,FALSE,TRUE,Easter,2019,91,TRUE',
  '6,"<b>Été</b>",Rare,FALSE,TRUE,FALSE,Summer,2021,,FALSE',
  ...Array.from(
    { length: 447 },
    (_, i) => i + 100 + ',Saison_' + (i + 1) + ',Legendary,,FALSE,,Christmas,2017,,FALSE',
  ),
].join('\r\n');
const index = {
  format: 'deceit-skins-index-v1',
  rows: [
    {
      globalId: 5,
      name: 'Blue Beanie',
      character: 'Alex',
      slot: 'hair',
      rarity: 'Uncommon',
      event: '',
      year: null,
    },
    {
      globalId: 51,
      name: 'Blue Beanie',
      character: 'Nina',
      slot: 'outfit',
      rarity: 'Uncommon',
      event: 'Easter',
      year: 2019,
    },
  ],
};
const loadFile = (p, kind, content) =>
  p.setInputFiles('#' + kind + '-input', {
    name: kind === 'csv' ? 'unlocks.csv' : 'index.json',
    mimeType: kind === 'csv' ? 'text/csv' : 'application/json',
    buffer: Buffer.from(content),
  });
const count = async (p) =>
  Number((await p.textContent('#counter')).split('entrée')[0].replace(/\D/g, ''));
const visible = (p, selector) =>
  p.locator(selector).first().waitFor({ state: 'visible', timeout: 4200 });
const ids = (p) => p.locator('#rows li').evaluateAll((ll) => ll.map((li) => li.dataset.id));
const inspect = (p) => {
  p.setDefaultTimeout(4500);
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('dialog', (d) => {
    errors.push('unexpected prompt');
    return d.dismiss();
  });
};
async function layout(p) {
  const issues = [];
  await p.click('#filters-toggle');
  for (const width of [280, 320, 375, 390, 540, 705, 720, 860, 884, 1024, 1440]) {
    await p.setViewportSize({ width, height: 820 });
    for (const z of [1, 2]) {
      const problems = await p.evaluate((z) => {
        document.documentElement.style.fontSize = 16 * z + 'px';
        return [
          ...document.querySelectorAll(
            'body,.grid,.page,.cap,.summary,.commands,button,#filters,.tools,.field,.id,.event,.rarity,.vault,h1,h2,#paging,footer,.loaders,.intro',
          ),
        ]
          .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
          .slice(0, 5)
          .map((el) => [el.id || el.className || el.tagName, el.clientWidth, el.scrollWidth]);
      }, z);
      if (problems.length) issues.push([width, z, problems]);
      if (output && engine === 'chromium' && z === 1 && [320, 390, 1440].includes(width)) {
        await p.evaluate(() => scrollTo(0, 0));
        await p.screenshot({ path: join(output, width + '.png') });
      }
    }
  }
  if (issues.length) errors.push(['layout', issues.slice(0, 8)]);
  await p.evaluate(() => (document.documentElement.style.fontSize = ''));
  await p.click('#filters-toggle');
  console.log('22 layouts', issues.length, 'failures');
}
async function functional(browser) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  let attempt = 0,
    mode = 'live';
  const requests = [];
  await ctx.route(/https?:.*/, (route) => {
    const u = new URL(route.request().url());
    if (u.href === url)
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: file });
    if (u.hostname !== 'raw.githubusercontent.com') {
      requests.push(u.href);
      return route.abort();
    }
    attempt++;
    return route.fulfill({
      status: attempt === 1 ? 503 : 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'text/csv; charset=utf-8',
      body: mode === 'live' ? fixture : 'bad input',
    });
  });
  const p = await ctx.newPage();
  inspect(p);
  await p.goto(url);
  await visible(p, '#empty');
  assert.equal(await p.textContent('#restart'), 'Réessayer');
  await p.click('#restart');
  await visible(p, '.item');
  assert.equal(await count(p), 450);
  assert.equal(await p.locator('#rows li').count(), 24);
  assert.equal(await p.locator('#rows b').count(), 0);
  assert.equal(await p.locator('[data-id="6"] strong').textContent(), '<b>Été</b>');
  assert.equal(await p.locator('[data-id="5"] .badge').textContent(), 'Non');
  assert.equal(await p.locator('[data-id="51"] .badge').textContent(), 'Oui');
  await p.selectOption('#paging select', '10');
  assert.equal((await ids(p))[0], '313');
  await p.click('[aria-label="Page suivante"]');
  assert.equal((await ids(p))[0], '337');
  await p.selectOption('#paging select', '19');
  assert.equal(await p.locator('#rows li').count(), 18);
  assert.ok(await p.isDisabled('[aria-label="Page suivante"]'));
  await p.keyboard.press('/');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'query');
  await p.keyboard.type('bonnet bleu');
  assert.deepEqual(await ids(p), ['5', '51']);
  await p.keyboard.press('Enter');
  await visible(p, 'dialog');
  assert.match(await p.textContent('#number'), / 5$/);
  assert.match(await p.textContent('#attributes'), /Dans le VaultNon/);
  await p.click('#versions button');
  assert.match(await p.textContent('#number'), / 51$/);
  assert.match(await p.textContent('#attributes'), /Dans le VaultOui/);
  await p.keyboard.press('Escape');
  await p.waitForFunction(
    () => !document.querySelector('dialog').open && document.activeElement.id === 'query',
  );
  await p.keyboard.press('Escape');
  assert.equal(await count(p), 450);
  await p.click('[data-id="5"] .star');
  await p.click('#starred');
  assert.deepEqual(await ids(p), ['5']);
  const q = await ctx.newPage();
  inspect(q);
  await q.goto(url);
  await visible(q, '.item');
  await q.click('[data-id="51"] .star');
  await p.waitForFunction(() => document.querySelectorAll('#rows li').length === 2);
  assert.deepEqual(await ids(p), ['5', '51']);
  await p.click('[data-id="5"] .star');
  await q.waitForFunction(() => document.getElementById('star-count').textContent === '1');
  await q.close();
  await p.reload();
  await visible(p, '.item');
  await p.click('#starred');
  assert.deepEqual(await ids(p), ['51']);
  await p.click('.star');
  assert.ok(await p.isDisabled('#export'));
  await p.click('#restart');
  await loadFile(p, 'index', JSON.stringify(index));
  await p.waitForFunction(() =>
    document.querySelector('#source-name').textContent.includes('2 entrées reliées'),
  );
  assert.ok(await p.isVisible('#metadata'));
  assert.ok(!(await p.isChecked('#metadata')));
  await p.check('#metadata');
  await p.click('#filters-toggle');
  await p.selectOption('#owner', 'Nina');
  await p.selectOption('#event', 'Easter');
  await p.selectOption('#vault', 'TRUE');
  await p.selectOption('#slot', 'Tenue');
  await p.fill('#query', 'bleu');
  assert.deepEqual(await ids(p), ['51']);
  assert.equal(await p.locator('.remove').count(), 4);
  await p.click('#filters-toggle');
  await p.click('#active .remove:first-child');
  assert.equal(await p.locator('.remove').count(), 3);
  await loadFile(p, 'csv', 'garbage input');
  await visible(p, '#message.warning');
  assert.deepEqual(await ids(p), ['51']);
  assert.match(await p.textContent('#message'), /conservé/);
  await loadFile(p, 'index', 'null');
  await p.waitForFunction(() => document.querySelector('#message').textContent.includes('Index vide'));
  assert.deepEqual(await ids(p), ['51']);
  await p.click('#reset');
  await p.fill('#query', '#5');
  assert.deepEqual(await ids(p), ['5']);
  await p.fill('#query', 'paques 19');
  assert.deepEqual(await ids(p), ['51']);
  await p.fill('#query', 'impossible to find');
  assert.equal(await count(p), 0);
  await p.click('#restart');
  assert.equal(await count(p), 450);
  await p.setViewportSize({ width: 280, height: 400 });
  await p.click('#rows li:first-child .identity');
  await p.click('#versions button');
  assert.equal(
    await p.evaluate(
      () =>
        document.querySelector('.scroll').scrollWidth <=
        document.querySelector('.scroll').clientWidth + 1,
    ),
    true,
  );
  await p.click('#close');
  await p.waitForFunction(() => document.activeElement.matches('.identity'));
  await layout(p);
  mode = 'bad';
  await p.click('#reload');
  await visible(p, '#message.warning');
  assert.equal(await count(p), 450);
  await loadFile(p, 'csv', fixture.split('\r\n').slice(0, 4).join('\r\n'));
  await p.waitForFunction(() => document.querySelector('#source-name').textContent === 'CSV local.');
  assert.equal(await count(p), 3);
  await p.click('#filters-toggle');
  assert.ok(!(await p.isVisible('#slot')));
  assert.ok(!(await p.isVisible('#metadata')));
  assert.ok(!(await p.isChecked('#metadata')));
  await loadFile(p, 'csv', fixture.replace(/Saison_\d+/g, 'Duplicated'));
  await p.waitForFunction(() => document.querySelectorAll('#rows li').length === 24);
  await p.locator('[data-id="100"] .identity').click();
  assert.equal(await p.locator('#versions li').count(), 24);
  await p.click('#more');
  assert.equal(await p.locator('#versions li').count(), 48);
  await p.click('#close');
  assert.equal(requests.length, 0);
  await ctx.close();
  console.log('Retry, field semantics, keyboard, pages, stars, tabs, files and recovery OK');
}
async function racing(browser) {
  const ctx = await browser.newContext();
  await ctx.route(url, (r) =>
    r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: file }),
  );
  await ctx.addInitScript((csv) => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access denied', 'SecurityError');
      },
    });
    window.fetch = () =>
      new Promise((resolve) => {
        window.finish = () => resolve(new Response(csv));
      });
  }, fixture);
  const p = await ctx.newPage();
  inspect(p);
  await p.goto(url);
  await loadFile(p, 'csv', fixture.split('\r\n').slice(0, 3).join('\r\n'));
  await visible(p, '.item');
  await p.evaluate(async () => {
    window.finish();
    await new Promise((r) => setTimeout(r, 50));
  });
  assert.deepEqual(await ids(p), ['5', '51']);
  await p.click('[data-id="5"] .star');
  await p.click('#starred');
  assert.deepEqual(await ids(p), ['5']);
  assert.ok(await p.isVisible('#transient'));
  await p.evaluate(() => {
    window.fetch = async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(3 * 1024 * 1024));
            c.enqueue(new Uint8Array(1));
            c.close();
          },
        }),
      );
  });
  await p.click('#reload');
  await visible(p, '#message.warning');
  assert.match(await p.textContent('#message'), /trop lourd/);
  assert.deepEqual(await ids(p), ['5']);
  await ctx.close();
  console.log('Late source, refused storage and chunked response cap OK');
}
async function standalone(browser) {
  const ctx = await browser.newContext({ offline: engine !== 'webkit', acceptDownloads: true });
  const requests = [];
  await ctx.route(/https?:.*/, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const p = await ctx.newPage();
  inspect(p);
  await p.goto(pathToFileURL(process.env.D1_LOCAL).href);
  await visible(p, '.item');
  assert.equal(await count(p), 1277);
  assert.match(await p.textContent('#source-name'), /884 entrées reliées/);
  assert.match(await p.textContent('#source-name'), /17 identifiants/);
  await p.fill('#query', 'alex bonnet bleu');
  assert.ok((await ids(p)).includes('5'));
  if (output && engine === 'chromium') {
    await p.setViewportSize({ width: 1250, height: 840 });
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: join(output, 'usage.png') });
  }
  await p.click('#reset');
  await p.click('#filters-toggle');
  await p.selectOption('#vault', 'TRUE');
  assert.equal(await count(p), 514);
  await p.selectOption('#vault', 'FALSE');
  assert.equal(await count(p), 763);
  await p.selectOption('#vault', '');
  await p.selectOption('#slot', 'unknown');
  assert.equal(await count(p), 393);
  await p.click('#reset');
  await p.fill('#query', 'Perks');
  await p.locator('.identity').first().click();
  assert.equal(await p.locator('#versions button').count(), 23);
  await p.click('#close');
  await p.click('#reset');
  if (output) {
    const download = p.waitForEvent('download');
    await p.click('#export');
    const d = await download;
    assert.equal(d.suggestedFilename(), 'Deceit-1-1277.csv');
    await d.saveAs(join(output, engine + '-export.csv'));
    await p.check('#metadata');
    const extra = p.waitForEvent('download');
    await p.click('#export');
    const e = await extra;
    assert.equal(e.suggestedFilename(), 'Deceit-1-1277-skins.csv');
    await e.saveAs(join(output, engine + '-joined.csv'));
  }
  assert.deepEqual(requests, []);
  await ctx.close();
  console.log(
    'File, 1277 entries, 884 matches, 514 vault, 393 unlinked, export and no remote access OK',
  );
}
(async () => {
  const browser = await pw[engine].launch({ headless: true });
  try {
    console.log(engine);
    await functional(browser);
    await racing(browser);
    if (process.env.D1_LOCAL) await standalone(browser);
  } finally {
    await browser.close();
    if (errors.length) {
      console.error(JSON.stringify(errors));
      process.exitCode = 1;
    }
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
