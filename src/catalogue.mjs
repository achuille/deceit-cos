export const url =
  'https://raw.githubusercontent.com/BaselineGG/DeceitAPI/refs/heads/master/resources/unlocks.csv';
export const columns = [
  'Global ID',
  'Alias',
  'Rarity',
  'Default Unlock',
  'Base Reward',
  'Exclusive',
  'Event',
  'Event Year',
  'Collection ID',
  'Vault',
];
export const rarityLabels = new Map([
  ['Legendary', 'Légendaire'],
  ['Rare', 'Rare'],
  ['Uncommon', 'Peu commun'],
  ['Common', 'Commun'],
]);
const events = new Map([
  ['Christmas', 'Noël'],
  ['Easter', 'Pâques'],
  ['Summer', 'Été'],
  ['Halloween', 'Halloween'],
  ['Birthday', 'Anniversaire'],
  ['Valentines', 'Saint-Valentin'],
  ["St Patrick's", 'Saint-Patrick'],
]);
const slots = new Map([
  ['outfit', 'Tenue'],
  ['hair', 'Coiffure'],
  ['headAccessory', 'Accessoire de tête'],
  ['wristband', 'Bracelet'],
  ['pistol', 'Pistolet'],
  ['knife', 'Couteau'],
  ['terror', 'Terreur'],
]);
const aliases = new Map([
  ['Black_Beanie', 'bonnet noir black bonnet'],
  ['Blue_Beanie', 'bonnet bleu blue bonnet'],
  ['Blue_Partyhat', 'chapeau de fête bleu blue party hat'],
  ['Boater', 'canotier'],
  ['Black_Cat_Ears', 'oreilles de chat noir black cat ears'],
  ['Afro', 'afro hair cheveux afro'],
]);
export const maxBytes = 3 * 1024 * 1024;
export const fold = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
export const flag = (value) => (value === 'TRUE' ? 'Oui' : value === 'FALSE' ? 'Non' : 'Non renseigné');
const printable = (alias) => alias.replaceAll('_', ' ').trim();
const sameName = (name) => printable(name).toLowerCase();
const bad = (message) => {
  throw Error(message);
};

// Read complete quoted fields (including embedded newlines) before indexing by header.
function records(text) {
  const output = [];
  let row = [],
    field = '',
    quoted = false,
    closed = false;
  const finish = () => {
    if (row.length >= 64 || field.length > 2048) bad('Champ trop long ou ligne trop large.');
    row.push(field);
    field = '';
    closed = false;
  };
  const store = () => {
    finish();
    if (row.some((f) => f.trim())) output.push(row);
    if (output.length > 20001) bad('Le catalogue dépasse 20 000 lignes.');
    row = [];
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ',') finish();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      store();
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (closed || c === '"') bad('Guillemet inattendu dans le CSV.');
    else field += c;
    if (field.length > 2048) bad('Champ trop long dans le CSV.');
  }
  if (quoted) bad('Guillemet non refermé dans le CSV.');
  store();
  return output;
}

export function parseCSV(text) {
  if (typeof text !== 'string' || text.length > maxBytes || /[\0\ufffd]/.test(text))
    bad('CSV trop lourd ou encodage illisible. Utilise UTF-8.');
  const [raw, ...rows] = records(text);
  if (!raw?.length) bad('Le fichier est vide.');
  const headers = raw.map((x) => x.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) bad('Deux colonnes ont le même nom.');
  const keys = columns.map((k) => headers.indexOf(k.toLowerCase()));
  if (keys.includes(-1))
    bad('Colonne manquante dans le CSV Deceit 1 — ' + columns[keys.indexOf(-1)] + '.');
  if (!rows.length) bad('Le tableau ne contient aucun cosmétique.');
  const ids = new Set();
  return rows.map((row, i) => {
    const invalid = (reason) => bad('Entrée ' + (i + 1) + ' — ' + reason);
    if (row.length !== headers.length) invalid('nombre de colonnes incorrect.');
    const raw = keys.map((k) => row[k].trim());
    const [id, alias, rarity, initial, base, exclusive, event, year, collection, vault] = raw;
    if (!/^[1-9]\d{0,11}$/.test(id) || ids.has(id)) invalid('identifiant invalide ou répété.');
    if (!printable(alias) || !rarityLabels.has(rarity)) invalid('nom ou rareté non reconnu.');
    if (year && !/^\d{4}$/.test(year)) invalid('année illisible.');
    if ([initial, base, exclusive, vault].some((v) => !['TRUE', 'FALSE', ''].includes(v)))
      invalid('indicateur inconnu.');
    ids.add(id);
    return {
      id,
      alias,
      name: printable(alias),
      rarity,
      initial,
      base,
      exclusive,
      event,
      occasion: events.get(event) || event,
      year,
      collection,
      vault,
      raw,
    };
  });
}

function association(data) {
  const table = new Map();
  if (!data) return table;
  if (
    data.format !== 'deceit-skins-index-v1' ||
    !Array.isArray(data.rows) ||
    !data.rows.length ||
    data.rows.length > 20000
  )
    bad('Utilise un index de métadonnées créé par Deceit Skins.');
  for (const row of data.rows) {
    const { globalId, name, character, rarity, event, year, slot } = row ?? {};
    if (
      !Number.isSafeInteger(globalId) ||
      globalId < 1 ||
      table.has(String(globalId)) ||
      [name, character, slot, rarity, event].some((x) => typeof x !== 'string' || x.length > 180) ||
      !name ||
      !rarityLabels.has(rarity) ||
      !(year === null || Number.isInteger(year))
    )
      bad('Cet index contient un identifiant répété ou une entrée invalide.');
    const [key, terror] = slot.split(':');
    if (!slots.has(key) || (key === 'terror' ? !/^terror:[a-z]+$/.test(slot) : key !== slot))
      bad('Équipement non reconnu dans l’index.');
    table.set(String(globalId), {
      name,
      rarity,
      event,
      year: String(year ?? ''),
      slot: slots.get(key),
      owner: terror ? terror[0].toUpperCase() + terror.slice(1) : character,
    });
  }
  return table;
}

export function catalogue(records, index) {
  const lookup = association(index);
  const groups = new Map();
  let matches = 0,
    conflicts = 0;
  const items = records.map((record) => {
    const { id, name, alias, event, year, rarity, occasion } = record;
    const ref = lookup.get(id);
    let owner = '',
      slot = '';
    if (ref) {
      if (
        sameName(ref.name) === sameName(alias) &&
        rarity === ref.rarity &&
        event === ref.event &&
        year === ref.year
      ) {
        matches++;
        owner = ref.owner;
        slot = ref.slot;
      } else conflicts++;
    }
    const family = sameName(alias);
    const search = fold(
      [
        name,
        id,
        aliases.get(alias),
        rarity,
        rarityLabels.get(rarity),
        event,
        occasion,
        year,
        owner,
        slot,
      ].join(' '),
    );
    const result = { ...record, owner, slot, search, family };
    if (!groups.has(family)) groups.set(family, []);
    groups.get(family).push(result);
    return result;
  });
  if (index && !matches) bad('Aucune entrée de l’index ne correspond à ce CSV.');
  return { items, groups, matches, conflicts, onlyInIndex: lookup.size - matches - conflicts };
}

export function filter(items, state, stars) {
  const id = /^\s*#(\d+)\s*$/.exec(state.query)?.[1];
  const terms = fold(state.query).split(' ').filter(Boolean);
  const equal = (filter, value) => !filter || filter === value;
  return items.filter(
    (row) =>
      (!state.starred || stars.has(row.id)) &&
      equal(state.rarity, row.rarity) &&
      equal(state.year, row.year) &&
      equal(state.event, row.event) &&
      equal(state.vault, row.vault || 'unknown') &&
      equal(state.owner, row.owner) &&
      equal(state.slot, row.slot || 'unknown') &&
      (id ? id === row.id : terms.every((term) => row.search.includes(term))),
  );
}

// Preserve the ten fields. Prefix formula-like strings before opening in a spreadsheet.
export function exportCSV(rows, withMetadata = false) {
  const field = (value) => {
    const safe = /^[\s\u0000-\u001f]*[+=@-]/u.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const headings = withMetadata ? [...columns, 'Character', 'Equipment (fr)'] : columns;
  const values = rows.map((row) => (withMetadata ? [...row.raw, row.owner, row.slot] : row.raw));
  return '\ufeff' + [headings, ...values].map((row) => row.map(field).join(',')).join('\r\n') + '\r\n';
}
