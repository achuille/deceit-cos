import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Script } from 'node:vm';
import { catalogue, parseCSV, maxBytes } from './src/catalogue.mjs';

const { values } = parseArgs({
  options: {
    csv: { type: 'string' },
    index: { type: 'string' },
    output: { type: 'string' },
    check: { type: 'boolean' },
  },
});
const read = (path) => readFileSync(path, 'utf8');
const src = (name) => read(new URL('src/' + name, import.meta.url));
const standalone = Boolean(values.csv);
if (Boolean(values.output) !== standalone || (values.index && !standalone))
  throw Error('Use --csv and --output together for a separate, local copy.');
const js =
  "\n(() => {\n'use strict';\n" +
  src('catalogue.mjs').replace(/^export /gm, '') +
  '\n' +
  src('page.js') +
  '\n})();\n';
new Script(js, { filename: 'index.html' });
const css = src('style.css');
if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw Error('Unsafe element end in source.');
let seed = 'null';
if (standalone) {
  const text = read(values.csv);
  const raw = values.index ? read(values.index) : null;
  if (Buffer.byteLength(text) > maxBytes || (raw && Buffer.byteLength(raw) > maxBytes))
    throw Error('File too large.');
  const index = raw === null ? null : JSON.parse(raw);
  const data = catalogue(parseCSV(text), index);
  console.log(
    'records',
    data.items.length,
    'unique aliases',
    data.groups.size,
    'matched',
    data.matches,
    'disagreements',
    data.conflicts,
    'only in index',
    data.onlyInIndex,
  );
  seed = JSON.stringify({ text, index }).replaceAll('<', '\\u003c');
}
const tokens = {
  css,
  js,
  seed,
  connection: standalone ? "'none'" : 'https://raw.githubusercontent.com',
};
const doc = src('page.html').replace(/@@(\w+)@@/g, (_, key) => {
  if (!Object.hasOwn(tokens, key)) throw Error('Unknown field ' + key);
  return tokens[key];
});
const destination = values.output || new URL('index.html', import.meta.url);
if (values.check) {
  if (read(destination) !== doc) throw Error('Built document is stale.');
} else writeFileSync(destination, doc, standalone ? { mode: 0o600, flag: 'wx' } : {});
console.log('HTML bytes', Buffer.byteLength(doc));
