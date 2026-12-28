const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../dist/model.js');
const totalBooks = model.seedBooks.length;

// Run the actual app with a small DOM adapter and no browser dependencies.
async function loadApp(local = false, serverBooks = model.mergeLibrary([])) {
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.dataset = {}; this.style = {};
      this.attributes = {}; this.listeners = {}; this.value = ''; this.hidden = false;
      this.className = ''; this.textContent = ''; this.scrollLeft = 0;
      this.clientWidth = 800; this.scrollWidth = 1600;
      this.classList = {
        toggle: (name, force) => {
          const classes = new Set(this.className.split(' ').filter(Boolean));
          const enabled = force ?? !classes.has(name);
          if (enabled) classes.add(name); else classes.delete(name);
          this.className = [...classes].join(' ');
        },
        add: name => this.classList.toggle(name, true),
        remove: name => this.classList.toggle(name, false)
      };
    }
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(name, callback) { (this.listeners[name] ??= []).push(callback); }
    dispatch(name) { for (const callback of this.listeners[name] || []) callback({ target: this }); }
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, right: 100 }; }
    closest(selector) { return this.className.split(' ').includes(selector.slice(1)) ? this : this.parent?.closest(selector); }
    scrollTo({ left }) { this.scrollLeft = left; }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  get('filter').value = 'all';
  const descendants = root => root.children.flatMap(child => [child, ...descendants(child)]);
  const document = {
    documentElement: new Element('html'),
    getElementById: get,
    createElement: tag => new Element(tag),
    querySelector: selector => selector === '.shelf-room' ? get('shelf-room') : document.querySelectorAll(selector)[0],
    querySelectorAll: selector => descendants(get('spines')).filter(node => node.className.split(' ').includes(selector.slice(1)))
  };
  const windowListeners = {};
  const savedValues = new Map();
  const context = {
    BookshelfModel: model, document,
    location: { protocol: 'https:', hostname: local ? 'localhost' : 'bookshelf.example' },
    localStorage: { getItem: key => savedValues.get(key) ?? null, setItem: (key, value) => savedValues.set(key, value) },
    fetch: async () => ({ ok: true, text: async () => '[]', json: async () => ({ books: serverBooks }) }),
    requestAnimationFrame: callback => callback(), matchMedia: () => ({ matches: true }),
    window: { addEventListener: (name, callback) => (windowListeners[name] ??= []).push(callback) },
    setTimeout: callback => { callback(); return 0; }, clearTimeout: () => {}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../dist/app.js'), 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  return {
    get, document, windowListeners, savedValues,
    search: value => { get('search').value = value; get('search').dispatch('input'); },
    spines: () => document.querySelectorAll('.spine')
  };
}

test('search is available above the shelf outside the collapsed local journal', () => {
  const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
  const collection = html.slice(html.indexOf('<section class="collection"'), html.indexOf('<details id="journal-disclosure"'));
  assert.match(collection, /id="search" type="search"/);
  assert.equal((html.match(/id="search"/g) || []).length, 1);
  assert.match(collection, /id="book-count"[^>]*aria-live="polite"/);
});

test('published shelf searches titles and authors, opens matches and restores all books when cleared', async () => {
  const app = await loadApp();
  assert.equal(app.spines().length, model.seedBooks.length);
  app.search('  vIbE CoDiNg  ');
  assert.deepEqual(app.spines().map(spine => spine.attributes['aria-label']).sort(), [
    'Beyond Vibe Coding by Addy Osmani',
    'Vibe Coding by Gene Kim & Steve Yegge'
  ]);
  assert.equal(app.get('book-count').textContent, `2 of ${totalBooks} books`);
  app.spines().find(spine => spine.attributes['aria-label'].startsWith('Vibe Coding by ')).dispatch('click');
  assert.equal(app.get('detail-title').textContent, model.seedBooks.find(book => book.id === 'vibe-coding').title);
  assert.equal(app.get('book-dialog').open, true);
  app.search('YEGGE');
  assert.equal(app.spines().length, 1);
  app.search('no matching title exists');
  assert.equal(app.spines().length, 0);
  assert.equal(app.get('shelf-empty').hidden, false);
  assert.equal(app.get('book-count').textContent, `0 of ${totalBooks} books`);
  app.search('   ');
  assert.equal(app.spines().length, model.seedBooks.length);
  assert.equal(app.get('shelf-empty').hidden, true);
  assert.equal(app.get('book-count').textContent, `${totalBooks} books`);
});

test('search resets year navigation and does not accumulate window drag listeners', async () => {
  const app = await loadApp();
  app.get('year-nav').children.find(button => button.dataset.year === '2019').dispatch('click');
  app.search('Vibe Coding');
  assert.equal(app.get('shelf-heading').textContent, 'The collection');
  assert.deepEqual(app.get('year-nav').children.map(button => button.dataset.year), ['all', '2026']);
  app.search('');
  app.search('Vibe Coding');
  assert.equal(app.windowListeners.pointerup.length, 1);
  assert.equal(app.windowListeners.pointercancel.length, 1);
});

test('local journal combines the public search with its reading status filter', async () => {
  const app = await loadApp(true);
  app.search('Vibe Coding');
  assert.equal(app.spines().length, 2);
  assert.equal(app.get('journal').children.length, 2);
  app.get('filter').value = 'finished';
  app.get('filter').dispatch('change');
  assert.equal(app.spines().length, 2);
  assert.equal(app.get('journal').children[0].className, 'empty');
});

test('saving other details does not erase a month-precision completion date', async () => {
  const app = await loadApp(true);
  app.search('Source Code');
  app.spines()[0].dispatch('click');
  assert.equal(app.get('edit-finished-at').value, '');
  await app.get('book-form').listeners.submit[0]({ preventDefault() {} });
  const saved = JSON.parse(app.savedValues.get('personal-bookshelf-v1'));
  assert.equal(saved.find(book => book.id === 'source-code').finishedAt, '2026-04');
});


test('saving other details preserves a year-only completion date', async () => {
  const books = model.updateBook(model.mergeLibrary([]), 'kindle-b004j4xg0o', { finishedAt:'2014' });
  const app = await loadApp(true, books);
  app.search('Poke the Box');
  app.spines()[0].dispatch('click');
  assert.match(app.get('detail-history').textContent, /Finished 2014$/);
  assert.equal(app.get('edit-finished-at').value, '');
  app.get('edit-notes').value = 'Keep the known completion year';
  await app.get('book-form').listeners.submit[0]({ preventDefault() {} });
  const saved = JSON.parse(app.savedValues.get('personal-bookshelf-v1'));
  assert.equal(saved.find(book => book.id === 'kindle-b004j4xg0o').finishedAt, '2014');
  assert.equal(saved.find(book => book.id === 'kindle-b004j4xg0o').notes, 'Keep the known completion year');
});
