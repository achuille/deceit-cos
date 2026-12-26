import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  catalogue,
  columns,
  exportCSV,
  filter,
  flag,
  fold,
  maxBytes,
  parseCSV,
} from '../src/catalogue.mjs';

const line = (override = {}) =>
  Object.assign(
    ['5', 'Blue_Beanie', 'Uncommon', 'TRUE', 'TRUE', 'FALSE', '', '', '', 'FALSE'],
    override,
  );
const csv = (...rows) => [columns, ...rows].map((row) => row.join(',')).join('\r\n') + '\r\n';
const record = (overrides = {}) => ({
  globalId: 5,
  name: 'Blue Beanie',
  character: 'Alex',
  slot: 'hair',
  rarity: 'Uncommon',
  event: '',
  year: null,
  ...overrides,
});
const index = (...rows) => ({ format: 'deceit-skins-index-v1', rows });
const find = (data, options, stars = []) =>
  filter(data.items, { query: '', ...options }, new Set(stars)).map((r) => r.id);

test('Base Reward and Vault can disagree in either direction', () => {
  const rows = parseCSV(
    csv(line(), line({ 0: '6', 4: 'FALSE', 9: 'TRUE' }), line({ 0: '7', 4: '', 9: '' })),
  );
  assert.deepEqual(
    rows.map((x) => [x.base, x.vault, flag(x.vault)]),
    [
      ['TRUE', 'FALSE', 'Non'],
      ['FALSE', 'TRUE', 'Oui'],
      ['', '', 'Non renseigné'],
    ],
  );
  const data = catalogue(rows);
  assert.deepEqual(find(data, { vault: 'unknown' }), ['7']);
  assert.deepEqual(find(data, { vault: 'TRUE' }), ['6']);
  assert.deepEqual(find(data, { vault: 'FALSE' }), ['5']);
});
test('headers identify fields regardless of case, extensions or column order', () => {
  const row = line({ 6: 'Christmas', 7: '2019', 8: '9' });
  const source =
    '\ufeffExtra,' +
    columns.toReversed().join(',').toLowerCase() +
    '\nokay,' +
    row.toReversed().join(',');
  const [r] = parseCSV(source);
  assert.deepEqual(r.raw, row);
  assert.equal(r.occasion, 'Noël');
  assert.equal(r.collection, '9');
  assert.equal(r.year, '2019');
});
test('escaped quotes, commas, CRLF inside a field, no final newline and blank lines', () => {
  const input = csv(line({ 1: '"Satin, ""Reflet""\r\nÉté"' })).trimEnd();
  const [item] = parseCSV('\n\r\n' + input);
  assert.equal(item.alias, 'Satin, "Reflet"\r\nÉté');
  assert.deepEqual(parseCSV(exportCSV([item])), [item]);
});
test('incomplete or ambiguous input fails as a whole, with no silent row loss', () => {
  for (const bad of [
    '',
    csv(),
    csv(line()).replace('Vault', 'Else'),
    csv(line()).replace('Vault', 'Global ID'),
    csv(line(), line()),
    csv(line(), line({ 0: '5.0' })),
    csv(line({ 0: '0' })),
    csv(line({ 9: 'yes' })),
    csv(line({ 2: 'Wrong' })),
    csv(line({ 1: '' })),
    csv(line({ 1: '__' })),
    csv(line({ 7: '19' })),
    csv(line({ 1: 'a"b' })),
    csv(line({ 1: '"a"x' })),
    csv(line({ 1: '"a' })),
    csv(line({ 1: 'a\0' })),
    csv(line({ 1: 'a\ufffd' })),
    csv([...line(), 'extra']),
    csv(line().slice(1)),
    csv(line({ 1: 'x'.repeat(2049) })),
    'x'.repeat(maxBytes + 1),
    csv(...Array.from({ length: 20001 }, (_, i) => line({ 0: i + 1 }))),
  ])
    assert.throws(() => parseCSV(bad), undefined, bad.slice(0, 65));
});
test('distinct IDs survive a name collision, and no names are guessed for missing rows', () => {
  const data = catalogue(
    parseCSV(csv(line(), line({ 0: '6' }), line({ 0: '7', 1: 'Unknown' }))),
    index(record(), record({ globalId: 6, character: 'Nina' }), record({ globalId: 8 })),
  );
  assert.deepEqual(
    [data.items.length, data.groups.size, data.conflicts, data.matches, data.onlyInIndex],
    [3, 2, 0, 2, 1],
  );
  assert.deepEqual(
    data.groups.get(data.items[0].family).map((row) => row.owner),
    ['Alex', 'Nina'],
  );
  assert.deepEqual(find(data, { slot: 'unknown' }), ['7']);
  assert.deepEqual(find(data, { owner: 'Alex' }), ['5']);
  assert.deepEqual(find(data, { query: 'NiNa BONNET coiffure' }), ['6']);
});
test('a same-ID disagreement on any comparison field prevents the association', () => {
  const data = catalogue(
    parseCSV(csv(...[5, 6, 7, 8, 9].map((n) => line({ 0: n })))),
    index(
      record(),
      record({ globalId: 6, name: 'Else' }),
      record({ globalId: 7, rarity: 'Rare' }),
      record({ globalId: 8, event: 'Summer' }),
      record({ globalId: 9, year: 2021 }),
    ),
  );
  assert.equal(data.conflicts, 4);
  assert.equal(data.matches, 1);
  assert.deepEqual(find(data, { slot: 'unknown' }), ['6', '7', '8', '9']);
});
test('terror identity belongs to its slot, even without a character field value', () => {
  const data = catalogue(
    parseCSV(csv(line())),
    index(record({ character: '', slot: 'terror:experiment' })),
  );
  assert.deepEqual(find(data, { slot: 'Terreur', owner: 'Experiment' }), ['5']);
});
test('invalid, unrelated or duplicate metadata never displaces a good catalogue', () => {
  for (const x of [
    {},
    index(),
    index(null),
    index(record(), record()),
    index(record({ globalId: 9 })),
    index(record({ globalId: 5.1 })),
    index(record({ character: 3 })),
    index(record({ year: '2020' })),
    index(record({ slot: 'terror:' })),
    index(record({ slot: 'hair:extra' })),
    index(record({ slot: 'gadget' })),
    index(record({ name: 'Something else' })),
  ]) {
    assert.throws(() => catalogue(parseCSV(csv(line())), x));
  }
});
test('intersected terms, exact #ID and favorites are independent filters', () => {
  const data = catalogue(
    parseCSV(
      csv(line(), line({ 0: '51', 6: 'Easter', 7: '2019' }), line({ 0: '515', 6: 'Summer', 7: '2020' })),
    ),
  );
  assert.deepEqual(find(data, { query: ' #5 ' }), ['5']);
  assert.deepEqual(find(data, { query: '5' }), ['5', '51', '515']);
  assert.deepEqual(find(data, { query: 'pÂqUEs BLUE 19' }), ['51']);
  assert.deepEqual(find(data, { query: 'Peu COMMUN ete' }), ['515']);
  assert.deepEqual(find(data, { query: 'bonnet', starred: true, year: '2019' }, ['51', '515']), ['51']);
  assert.deepEqual(find(data, { query: 'bonnet', starred: true, event: 'Easter' }, ['5']), []);
  assert.equal(fold('L’Œil de l’été…'), 'l oeil de l ete');
});
test('filtered exports contain only ten source columns, no internal or joined fields', () => {
  const row = line({ 1: '"a,b"', 6: 'Summer', 7: '2021' });
  const data = catalogue(parseCSV(csv(line(), row.with(0, 8))), index(record()));
  const result = exportCSV([data.items[1]]);
  assert.ok(result.startsWith('\ufeff"Global ID"'));
  assert.ok(result.endsWith('\r\n'));
  assert.ok(!result.includes('Alex'));
  assert.deepEqual(parseCSV(result)[0].raw, data.items[1].raw);
});
test('spreadsheet formula prefixes are quoted as text, even inside CSV quotes', () => {
  for (const text of ['=1+1', '+1', '@test', '-test', '  =2', '\t=3']) {
    const rows = parseCSV(csv(line({ 1: text })));
    assert.equal(parseCSV(exportCSV(rows))[0].alias, "'" + text.trim());
  }
});
test('offline build only writes a new file, embeds inert text and forbids remote reads', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'd1-'));
  t.after(() => rmSync(tmp, { force: true, recursive: true }));
  const file = join(tmp, 'in.csv'),
    out = join(tmp, 'out.html');
  const build = (...args) =>
    execFileSync(process.execPath, ['build.mjs', ...args], {
      cwd: new URL('..', import.meta.url),
      stdio: 'pipe',
    });
  const options = ['--csv', file, '--output', out];
  writeFileSync(file, csv(line({ 1: '</script><script>window.injected=1</script>' })));
  assert.throws(() => build('--output', out));
  assert.ok(!existsSync(out));
  build(...options);
  const doc = readFileSync(out, 'utf8');
  assert.match(doc, /connect-src 'none'/);
  assert.doesNotMatch(doc, /<script>window.injected/);
  assert.equal((doc.match(/<\/script>/g) || []).length, 2);
  assert.throws(() => build(...options));
  build(...options, '--check');
  writeFileSync(file, csv(line()));
  assert.throws(() => build(...options, '--check'));
  assert.equal(readFileSync(out, 'utf8'), doc);
});
test('tracked document contains no local data, and is reproducible', () => {
  execFileSync(process.execPath, ['build.mjs', '--check'], { cwd: new URL('..', import.meta.url) });
  const doc = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(doc, /id="embedded">null<\/script>/);
  assert.doesNotMatch(doc, /file:\/\/|\/home\/|\/Users\//);
});

test('enriched CSV is opt-in and guards metadata that resembles a spreadsheet formula', () => {
  const data = catalogue(
    parseCSV(csv(line(), line({ 0: '51' }))),
    index(record({ character: '=Hidden' })),
  );
  const plain = exportCSV(data.items);
  const enriched = exportCSV(data.items, true);
  assert.ok(!plain.includes('Hidden'));
  assert.ok(enriched.includes('Character'));
  assert.ok(enriched.includes('"\'=Hidden","Coiffure"'));
  assert.deepEqual(parseCSV(plain), parseCSV(enriched));
});
