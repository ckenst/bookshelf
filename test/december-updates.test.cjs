const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { seedBooks, shelfBooks, mergeLibrary, applyLibraryEdits, parseLibraryEdits, updateBook, parseLibrary, mergeBrowserEdits } = require('../dist/model.js');
const trackedEdits = () => parseLibraryEdits(fs.readFileSync(path.join(__dirname, '../dist/library-edits.json'), 'utf8'));

test('Build is added on the issue purchase date with published cover provenance and Kindle plus Audible ownership', () => {
  const book = seedBooks.find(book => book.id === 'build');
  assert.ok(book, 'Build should be in the catalog');
  assert.equal(book.title, 'Build');
  assert.equal(book.subtitle, 'An Unorthodox Guide to Making Things Worth Making');
  assert.equal(book.authors, 'Tony Fadell');
  assert.equal(book.addedAt, '2026-12-28');
  assert.equal(book.format, 'both');
  assert.equal(book.audibleAddedAt, undefined);
  assert.equal(book.status, 'unread');
  assert.equal(book.startedAt, undefined);
  assert.equal(book.finishedAt, undefined);
  assert.equal(book.pages, 416);
  assert.equal(book.source, 'https://www.penguin.co.uk/books/442426/build-by-fadell-tony/9780552177757');
  assert.equal(book.coverSource, 'https://cdn.penguin.co.uk/dam-assets/books/9780552177757/9780552177757-jacket-large.jpg');
  assert.equal(require('../dist/assets/cover-sources.json')[book.id], book.coverSource);
  assert.ok(fs.statSync(path.join(__dirname, '../dist', book.cover)).size > 1000);
  assert.ok(shelfBooks(seedBooks).some(book => book.id === 'build'));
});

test('The Nvidia Way is finished on the issue date while retaining its purchase date and note', () => {
  const books = applyLibraryEdits(mergeLibrary([]), trackedEdits());
  const book = books.find(book => book.id === 'the-nvidia-way');
  assert.equal(book.status, 'finished');
  assert.equal(book.finishedAt, '2026-12-29');
  assert.equal(book.addedAt, '2026-03-21');
  assert.equal(book.notes, "Such a timely and fascinating look at Nvidia and it's founders. ");
  const restored = mergeLibrary(parseLibrary(JSON.stringify(books)));
  assert.equal(restored.find(book => book.id === 'the-nvidia-way').finishedAt, '2026-12-29');
});

test('new metadata reaches existing libraries without losing notes or deliberate status edits', () => {
  const previousBooks = seedBooks.filter(book => book.id !== 'build').map(book => ({ ...book }));
  const saved = updateBook(previousBooks, 'protocols', { status: 'finishing', notes: 'Keep my local note' });
  const merged = mergeLibrary(parseLibrary(JSON.stringify(saved)));
  assert.equal(merged.filter(book => book.id === 'build').length, 1);
  const published = applyLibraryEdits(mergeLibrary([]), trackedEdits());
  const synced = mergeBrowserEdits(published, merged);
  const protocols = synced.find(book => book.id === 'protocols');
  assert.equal(protocols.status, 'finishing');
  assert.equal(protocols.notes, 'Keep my local note');
  assert.equal(synced.filter(book => book.id === 'build').length, 1);
  assert.deepEqual(mergeLibrary(synced), synced);
});

test('the local library API serves both issue updates', async () => {
  const { createServer } = require('../server.cjs');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/library`);
    assert.equal(response.status, 200);
    const { books } = await response.json();
    assert.equal(books.find(book => book.id === 'build')?.addedAt, '2026-12-28');
    const nvidia = books.find(book => book.id === 'the-nvidia-way');
    assert.equal(nvidia.status, 'finished');
    assert.equal(nvidia.finishedAt, '2026-12-29');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
