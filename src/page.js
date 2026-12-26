const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat('fr-FR');
const count = (n, label, plural = label + 's') => fmt.format(n) + ' ' + (n > 1 ? plural : label);
const limit = 24;
const facets = ['rarity', 'event', 'year', 'vault', 'slot', 'owner'];
const storageKey = 'deceit1-cosmetics-favorites-v1';
const seed = JSON.parse($('embedded').textContent);
const base = { query: '', starred: false };
const state = { ...base };
let stars = new Set();
let data = null,
  rows = null,
  index = null,
  selected = [],
  page = 1,
  request = 0,
  controller = null;
let opener = null;
let origin = '';
let persistence = true;
function stored() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (!Array.isArray(saved) || saved.length > 20000) throw Error();
  return new Set(saved.filter((id) => typeof id === 'string' && /^[1-9]\d{0,11}$/.test(id)));
}
function transient() {
  persistence = false;
  $('transient').hidden = false;
}
try {
  stars = stored();
} catch {
  transient();
}
window.addEventListener('storage', (event) => {
  if (!persistence || (event.key !== storageKey && event.key !== null)) return;
  try {
    stars = stored();
  } catch {
    transient();
    return;
  }
  const focused = document.activeElement;
  const id = focused.closest?.('[data-id]')?.dataset.id;
  update(false);
  if (id) {
    const item = [...$('rows').children].find((row) => row.dataset.id === id);
    (item?.querySelector(focused.matches('.star') ? '.star' : '.identity') || $('starred')).focus({
      preventScroll: true,
    });
  }
});

function el(name, cls = '', text) {
  const node = document.createElement(name);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function control(text, label, action, cls = '') {
  const button = el('button', cls, text);
  button.type = 'button';
  if (label) button.setAttribute('aria-label', label);
  button.addEventListener('click', action);
  return button;
}
function favorite(row) {
  const on = stars.has(row.id);
  const btn = control(
    on ? '★' : '☆',
    'Favori pour ' + row.name + ', n° ' + row.id,
    () => {
      if (persistence)
        try {
          stars = stored();
        } catch {
          transient();
        }
      if (on) stars.delete(row.id);
      else stars.add(row.id);
      if (persistence)
        try {
          if (stars.size > 20000) throw Error();
          localStorage.setItem(storageKey, JSON.stringify([...stars]));
        } catch {
          transient();
        }
      const pos = [...$('rows').children].indexOf(btn.closest('li'));
      update(false);
      const target = $('rows').children[Math.min(pos, $('rows').children.length - 1)];
      (target?.querySelector('.star') || $('starred')).focus({ preventScroll: true });
    },
    'star',
  );
  btn.title = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
  btn.setAttribute('aria-pressed', String(on));
  return btn;
}
function rarityView(row) {
  const label = el('span', 'rarity', rarityLabels.get(row.rarity));
  label.dataset.value = row.rarity;
  return label;
}
function caption(row) {
  return [row.owner, row.slot].filter(Boolean).join(' · ');
}
function rowFor(row) {
  const li = el('li', 'grid item');
  li.dataset.id = row.id;
  const title = control(
    '',
    [row.name, 'n° ' + row.id, caption(row)].filter(Boolean).join(' · '),
    () => open(row, title),
    'identity',
  );
  const parts = el('span');
  parts.append(el('strong', '', row.name));
  const aliases = data.groups.get(row.family).length;
  parts.append(
    el(
      'span',
      'sub',
      [caption(row), aliases > 1 ? count(aliases, 'entrée du même nom', 'entrées du même nom') : '']
        .filter(Boolean)
        .join(' · '),
    ),
  );
  title.append(el('span', 'id', '#' + row.id), parts);
  const occasion = [row.occasion, row.year].filter(Boolean).join(' ');
  const event = el('span', 'event', occasion || '—');
  if (!occasion) event.setAttribute('aria-label', 'Aucun événement renseigné');
  const vault = el('span', 'vault');
  vault.append(el('span', 'sr', 'Vault '), el('span', 'badge', flag(row.vault)));
  li.append(title, rarityView(row), event, vault, favorite(row));
  return li;
}

function open(row, button) {
  if (!$('sheet').open) opener = button;
  $('name').textContent = row.name;
  $('number').textContent = 'Global ID · ' + row.id;
  const dl = el('dl');
  const fields = [
    ['Alias', row.alias],
    ['Rareté', rarityLabels.get(row.rarity)],
    ['Personnage', row.owner],
    ['Équipement', row.slot],
    ['Dans le Vault', flag(row.vault)],
    ['Débloqué par défaut', flag(row.initial)],
    ['Récompense de base', flag(row.base)],
    ['Exclusif', flag(row.exclusive)],
    ['Événement', row.occasion],
    ['Année de l’événement', row.year],
    ['Nº de collection', row.collection],
  ];
  for (const [key, value] of fields) if (value) dl.append(el('dt', '', key), el('dd', '', value));
  $('attributes').replaceChildren(dl);
  const family = data.groups.get(row.family).filter((other) => other !== row);
  $('family').hidden = !family.length;
  $('versions').replaceChildren();
  const more = $('more');
  function nextVersions() {
    const start = $('versions').childElementCount;
    for (const other of family.slice(start, start + limit)) {
      const li = el('li');
      const btn = control('', null, () => open(other, opener));
      btn.append(
        el('span', 'id', '#' + other.id),
        el(
          'span',
          '',
          [caption(other), rarityLabels.get(other.rarity), other.occasion, other.year]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      li.append(btn);
      $('versions').append(li);
    }
    more.hidden = $('versions').childElementCount >= family.length;
    if (start) $('versions').children[start]?.querySelector('button').focus();
  }
  more.onclick = nextVersions;
  nextVersions();
  if (!$('sheet').open) $('sheet').showModal();
  $('close').focus({ preventScroll: true });
  $('sheet').querySelector('.scroll').scrollTop = 0;
}
$('close').addEventListener('click', () => $('sheet').close());
$('sheet').addEventListener('close', () => {
  if ($('sheet').open) return;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  else $('query').focus();
  opener = null;
});

function pageTurn(number) {
  page = number;
  draw();
  $('results').focus({ preventScroll: true });
  $('results').scrollIntoView({ block: 'start' });
}
function draw() {
  if (!data) return;
  const total = Math.ceil(selected.length / limit);
  page = Math.max(1, Math.min(page, total));
  const first = (page - 1) * limit;
  const group = selected.slice(first, first + limit);
  $('rows').start = first + 1;
  $('rows').replaceChildren(...group.map(rowFor));
  $('table').hidden = !group.length;
  $('empty').hidden = !!group.length;
  $('counter').textContent =
    count(selected.length, 'entrée') +
    (selected.length !== data.items.length ? ' sur ' + fmt.format(data.items.length) : '');
  $('export').disabled = !group.length;
  if (!group.length) {
    const firstStar = state.starred && !$('starred').dataset.amount;
    $('reason').textContent = firstStar ? 'Aucun favori pour l’instant' : 'Aucune entrée trouvée';
    $('advice').textContent = firstStar
      ? 'Clique sur une étoile pour retrouver une entrée ici.'
      : 'Essaie un nom plus court ou enlève un filtre.';
    $('restart').textContent = 'Voir le catalogue';
  }
  const nav = $('paging');
  nav.replaceChildren();
  if (total <= 1) return;
  const prev = control('←', 'Page précédente', () => pageTurn(page - 1));
  const next = control('→', 'Page suivante', () => pageTurn(page + 1));
  prev.disabled = page <= 1;
  next.disabled = page >= total;
  nav.append(prev);
  let last = 0;
  for (const n of [1, page - 1, page, page + 1, total]) {
    if (n <= last || n > total) continue;
    if (n > last + 1) nav.append(el('span', 'gap', '…'));
    const btn = control(String(n), 'Page ' + n, () => pageTurn(n));
    btn.dataset.number = n;
    if (n === page) btn.setAttribute('aria-current', 'page');
    nav.append(btn);
    last = n;
  }
  const jump = el('select');
  jump.setAttribute('aria-label', 'Aller à la page');
  jump.replaceChildren(
    ...Array.from({ length: total }, (_, i) => new Option('Page ' + (i + 1) + ' sur ' + total, i + 1)),
  );
  jump.value = String(page);
  jump.onchange = () => pageTurn(Number(jump.value));
  nav.append(jump, next);
}

function chips() {
  const active = facets.filter((k) => state[k]);
  $('active').replaceChildren(
    ...active.map((key) => {
      const label = $(key).selectedOptions[0].textContent;
      return control(
        label + ' ×',
        'Retirer le filtre ' + label,
        () => {
          $(key).value = '';
          update();
          $('filters-toggle').focus();
        },
        'remove',
      );
    }),
  );
  $('active').hidden = !active.length;
  $('facet-count').textContent = active.length || '';
  $('reset').hidden = !active.length && !state.query && !state.starred;
  $('erase').hidden = !state.query;
  document.querySelector('kbd').hidden = Boolean(state.query);
  $('starred').setAttribute('aria-pressed', String(state.starred));
}
function update(reset = true) {
  state.query = $('query').value;
  for (const key of facets) state[key] = $(key).value;
  chips();
  if (!data) return;
  if (reset) page = 1;
  const n = data.items.filter((row) => stars.has(row.id)).length;
  $('star-count').textContent = fmt.format(n);
  $('starred').dataset.amount = n ? String(n) : '';
  selected = filter(data.items, state, stars);
  draw();
}
function reset() {
  $('query').value = '';
  for (const key of facets) $(key).value = '';
  state.starred = false;
  update();
  $('query').focus();
}
function setupFilters() {
  for (const key of facets) {
    const select = $(key);
    const choices = new Map();
    for (const row of data.items) {
      const value = row[key];
      if (!value) continue;
      const label =
        key === 'rarity'
          ? rarityLabels.get(value)
          : key === 'event'
            ? row.occasion
            : key === 'vault'
              ? 'Vault · ' + flag(value)
              : value;
      choices.set(value, label);
    }
    const list = [...choices].sort(
      (a, b) => a[1].localeCompare(b[1], 'fr', { numeric: true }) * (key === 'year' ? -1 : 1),
    );
    if (key === 'slot' && data.matches < data.items.length)
      list.push(['unknown', 'Sans correspondance']);
    if (key === 'vault' && data.items.some((row) => !row.vault))
      list.push(['unknown', 'Vault · Non renseigné']);
    select.replaceChildren(
      new Option('Tout', ''),
      ...list.map(([value, label]) => new Option(label, value)),
    );
    if (list.some((x) => x[0] === state[key])) select.value = state[key];
    const off = (key === 'owner' || key === 'slot') && (!data.matches || !list.length);
    select.parentElement.hidden = off;
    if (off) select.value = '';
  }
}
async function readCSV(response) {
  if (Number(response.headers.get('content-length')) > maxBytes) throw Error('CSV trop lourd.');
  if (!response.body) throw Error('La source est vide.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0,
    text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) throw Error('CSV trop lourd.');
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
async function load(mode, file) {
  const action = ++request;
  controller?.abort();
  controller = new AbortController();
  const cancel = controller;
  const signal = cancel.signal;
  $('message').textContent = 'Lecture en cours…';
  $('message').classList.remove('warning');
  let timer;
  try {
    let nextRows = rows,
      nextIndex = index,
      nextOrigin = origin;
    if (mode === 'source') {
      if (seed) {
        nextRows = parseCSV(seed.text);
        nextIndex = seed.index;
        nextOrigin = 'Copie intégrée';
      } else {
        timer = setTimeout(() => cancel.abort(), 15000);
        const response = await fetch(url, {
          signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw Error('La source ne répond pas (' + response.status + ').');
        nextRows = parseCSV(await readCSV(response));
        nextOrigin = 'DeceitAPI';
      }
    } else {
      if (!file || file.size > maxBytes) throw Error('Choisis un fichier de moins de 3 Mio.');
      const txt = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (mode === 'csv') {
        nextRows = parseCSV(txt);
        nextIndex = null;
        nextOrigin = 'CSV local';
      } else {
        try {
          nextIndex = JSON.parse(txt);
        } catch {
          throw Error('Le fichier JSON est illisible.');
        }
        if (!nextIndex) throw Error('Index vide.');
      }
    }
    if (request !== action) return;
    const next = catalogue(nextRows, nextIndex);
    data = next;
    rows = nextRows;
    index = nextIndex;
    origin = nextOrigin;
    if ($('sheet').open) $('sheet').close();
    $('include').hidden = !nextIndex;
    $('metadata').checked = false;
    $('import-index').disabled = false;
    $('import-index').textContent = index ? 'Changer l’index Skins' : 'Ajouter l’index Skins';
    $('coverage').textContent =
      fmt.format(data.items.length) + ' identifiants · ' + fmt.format(data.groups.size) + ' noms';
    const lines = [origin + '.'];
    if (index) {
      lines.push(
        count(data.matches, 'entrée reliée', 'entrées reliées') +
          ' à Skins sur ' +
          fmt.format(data.items.length) +
          '.',
      );
      if (data.conflicts)
        lines.push(count(data.conflicts, 'désaccord écarté', 'désaccords écartés') + '.');
      if (data.onlyInIndex)
        lines.push(
          count(
            data.onlyInIndex,
            'identifiant de l’index absent du CSV',
            'identifiants de l’index absents du CSV',
          ) + '.',
        );
    }
    $('source-name').textContent = lines.join(' ');
    $('message').textContent =
      mode === 'source' ? '' : 'Données chargées. Retourne au catalogue pour les consulter.';
    setupFilters();
    update();
  } catch (error) {
    if (request !== action) return;
    const why = signal.aborted
      ? 'Le délai de lecture est dépassé.'
      : error instanceof TypeError
        ? 'Impossible de lire la source. Vérifie la connexion ou le format UTF-8.'
        : error.message;
    $('message').classList.add('warning');
    $('message').textContent = why + (data ? ' Le catalogue précédent est conservé.' : '');
    if (!data) {
      $('coverage').textContent = 'Source indisponible';
      $('counter').textContent = 'Catalogue indisponible';
      $('empty').hidden = false;
      $('reason').textContent = 'Impossible de charger le catalogue';
      $('advice').textContent = why + ' Tu peux aussi ouvrir un fichier CSV local ci-dessous.';
      $('restart').textContent = 'Réessayer';
    }
  } finally {
    clearTimeout(timer);
  }
}

function setExpanded(on) {
  $('filters').hidden = !on;
  $('filters-toggle').setAttribute('aria-expanded', String(on));
}
$('filters-toggle').onclick = () => setExpanded($('filters').hidden);
$('starred').onclick = () => {
  state.starred = !state.starred;
  update();
};
$('query').addEventListener('input', () => update());
for (const key of facets) $(key).onchange = () => update();
$('erase').onclick = () => {
  $('query').value = '';
  update();
  $('query').focus();
};
$('reset').onclick = reset;
$('restart').onclick = () => (data ? reset() : load('source'));
$('reload').hidden = false;
$('reload').onclick = () => load('source');
for (const kind of ['csv', 'index']) {
  const input = $(kind + '-input');
  $('import-' + kind).onclick = () => input.click();
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (file) load(kind, file);
  };
}
$('export').onclick = () => {
  if (!selected.length) return;
  const extra = Boolean(index && $('metadata').checked);
  const blob = new Blob([exportCSV(selected, extra)], { type: 'text/csv;charset=utf-8' });
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Deceit-1-' + selected.length + (extra ? '-skins' : '') + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
document.addEventListener('keydown', (event) => {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    $('sheet').open
  )
    return;
  if (event.target === $('query')) {
    if (event.key === 'Escape') {
      event.preventDefault();
      $('erase').click();
    }
    if (event.key === 'Enter' && selected.length) {
      event.preventDefault();
      open(selected[0], $('query'));
    }
  } else if (event.key === '/') {
    event.preventDefault();
    $('query').focus();
    $('query').select();
  }
});
load('source');
