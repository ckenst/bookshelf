const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seedBooks, filterBooks, updateBook, parseLibrary, mergeLibrary, mergeBrowserEdits, extractLibraryEdits, parseLibraryEdits, applyLibraryEdits, groupBooksByDecade, latestShelfScrollTarget } = require('../dist/model.js');

test('physical and audiobook ownership survives editing, saving and browser merges', () => {
 const edited = updateBook(mergeLibrary([]), 'protocols', { format: 'physical-audible', notes: 'Keep my note', status: 'reading' });
 const parsed = parseLibrary(JSON.stringify(edited));
 const restored = applyLibraryEdits(mergeLibrary([]), parseLibraryEdits(JSON.stringify(extractLibraryEdits(parsed))));
 const merged = mergeBrowserEdits(restored, mergeLibrary(parsed));
 const book = merged.find(book => book.id === 'protocols');
 assert.equal(book.format, 'physical-audible');
 assert.equal(book.notes, 'Keep my note');
 assert.equal(book.status, 'reading');
 const physical = updateBook(mergeLibrary([]), 'protocols', { format:'physical' });
 const restoredPhysical = applyLibraryEdits(mergeLibrary([]), parseLibraryEdits(JSON.stringify(extractLibraryEdits(physical))));
 assert.equal(restoredPhysical.find(book => book.id === 'protocols').format, 'physical');
});
test('all 186 distinct books are retained and Vibe Coding is deduplicated', () => {
 assert.equal(seedBooks.length, 186);
 assert.equal(seedBooks.filter(b => b.id === 'vibe-coding').length, 1);
 assert.equal(seedBooks.find(b => b.id === 'protocols').status, 'reading');
});
test('books are grouped into decade shelves with the current decade first', () => {
 const groups = groupBooksByDecade([
  { id: 'older', addedAt: '2019-12-31' },
  { id: 'newer', addedAt: '2026-01-01' },
  { id: 'unknown' }
 ]);
 assert.deepEqual(groups.map(group => group.decade), [2020, 2010]);
 assert.deepEqual(groups[0].books.map(book => book.id), ['newer']);
 assert.deepEqual(groups[1].books.map(book => book.id), ['older', 'unknown']);
 assert.equal(groups[0].label, '2020s');
 assert.equal(groups[1].label, '2010s');
});
test('the default shelf position reveals the latest books', () => {
 assert.equal(latestShelfScrollTarget({ scrollWidth: 2200, clientWidth: 800 }), 1400);
 assert.equal(latestShelfScrollTarget({ scrollWidth: 600, clientWidth: 800 }), 0);
});
test('all retained Kindle review entries display with real local covers', () => {
 const { shelfBooks } = require('../dist/model.js');
 const fs = require('node:fs');
 const path = require('node:path');
 const sources = require('../dist/assets/cover-sources.json');
 assert.equal(seedBooks.length, 186);
 assert.equal(shelfBooks(seedBooks).length, 186);
 for (const book of seedBooks.filter(book => book.id.startsWith('kindle-'))) {
  assert.equal(book.format, 'kindle');
  assert.ok(book.coverSource?.startsWith('https://'), book.id);
  assert.equal(sources[book.id], book.coverSource, book.id);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'dist', book.cover)), book.id);
 }
 const signals = seedBooks.find(book => book.id === 'kindle-b0gwrwg64j');
 assert.equal(signals.title, 'Signals & Levers: Systems Thinking Tools to Unblock Software Delivery');
 assert.equal(signals.status, 'unread');
 assert.equal(signals.addedAt, '2026-09-21');
 assert.equal(seedBooks.find(book => book.id === 'kindle-b0c1fnv4dq').status, 'finished');
 assert.equal(seedBooks.find(book => book.id === 'kindle-b0016p2fg0'), undefined);
});

test('purchase dates and listening observations remain separate', () => {
 const vibe = seedBooks.find(b => b.id === 'vibe-coding');
 assert.equal(vibe.addedAt, '2026-06-25');
 assert.deepEqual(vibe.listeningEvents, [{ date: '2026-09-27', status: 'unfinished' }]);
 assert.equal(vibe.status, 'finishing');
 assert.equal(vibe.format, 'audible');
 const goal = seedBooks.find(b => b.id === 'the-goal');
 assert.equal(goal.status, 'finished');
 assert.equal(goal.listeningEvents[0].date, '2025-11-07');
 assert.equal(goal.finishedAt, undefined);
 assert.equal(goal.addedAt, '2024-01-18');
 assert.equal(seedBooks.find(b => b.id === 'titan').status, 'unread');
 assert.equal(seedBooks.find(b => b.id === 'titan').format, 'audible');
});
test('new history appears for existing browser libraries without losing edits', () => {
 const old = [{ ...seedBooks[0], notes: 'Keep this note', status: 'finished', format: 'both' }, seedBooks[1]];
 delete old[0].addedAt; delete old[0].listeningEvents;
 const merged = mergeLibrary(old);
 assert.equal(merged.length, 186);
 assert.equal(merged[0].notes, 'Keep this note');
 assert.equal(merged[0].status, 'finished');
 assert.equal(merged[0].format, 'both');
 assert.equal(merged[0].addedAt, '2026-06-25');
 assert.equal(merged[0].listeningEvents[0].date, '2026-09-27');
 assert.deepEqual(mergeLibrary(merged), merged);
});
test('first tracked-file sync preserves browser notes and deliberate status changes', () => {
 const server = mergeLibrary([]);
 const browser = mergeLibrary([]);
 browser[0] = { ...browser[0], notes:'Browser note', status:'finished', format:'both' };
 server[1] = { ...server[1], notes:'File note' };
 const merged = mergeBrowserEdits(server, browser);
 assert.equal(merged[0].notes, 'Browser note');
 assert.equal(merged[0].status, 'finished');
 assert.equal(merged[0].format, 'both');
 assert.equal(merged[1].notes, 'File note');
});
test('search and status filters distinguish active, unread and finished', () => {
 assert.equal(filterBooks(seedBooks, 'YEGGE', 'reading').length, 1);
 assert.equal(filterBooks(seedBooks, '', 'reading').length, 3);
 assert.equal(filterBooks(seedBooks, '', 'unfinished').length, 7);
 assert.equal(filterBooks(seedBooks, '', 'unread').length, 107);
 assert.equal(filterBooks(seedBooks, '', 'finished')[0].id, 'the-goal');
});
test('edits preserve identity and history while rejecting invalid fields', () => {
 const updated = updateBook(seedBooks, 'vibe-coding', { status: 'finished', notes: 'Useful', source:'https://www.amazon.com/example', id: 'wrong' });
 assert.equal(updated[0].id, 'vibe-coding'); assert.equal(updated[0].addedAt, '2026-06-25');
 assert.equal(updated[0].source, 'https://www.amazon.com/example');
 assert.equal(seedBooks[0].status, 'finishing');
 assert.throws(() => updateBook(seedBooks, 'vibe-coding', { format: 'invalid' }));
 assert.throws(() => updateBook(seedBooks, 'vibe-coding', { status: 'invalid' }));
 assert.throws(() => updateBook(seedBooks, 'vibe-coding', { source: 'javascript:alert(1)' }));
});
test('public edit overrides round-trip notes, status, format and HTTPS publisher links', () => {
 const changed = updateBook(mergeLibrary([]), 'protocols', { status:'finished', format:'kindle', notes:'Public note', source:'https://www.amazon.com/protocols' });
 const edits = extractLibraryEdits(changed);
 assert.deepEqual(edits, [{ id:'protocols', status:'finished', format:'kindle', notes:'Public note', source:'https://www.amazon.com/protocols' }]);
 const applied = applyLibraryEdits(mergeLibrary([]), parseLibraryEdits(JSON.stringify(edits)));
 const protocols = applied.find(book => book.id === 'protocols');
 assert.equal(protocols.status, 'finished'); assert.equal(protocols.format, 'kindle');
 assert.equal(protocols.notes, 'Public note'); assert.equal(protocols.source, 'https://www.amazon.com/protocols');
 assert.throws(() => parseLibraryEdits('[{"id":"protocols","source":"http://example.com"}]'));
 assert.throws(() => parseLibraryEdits('[{"id":"protocols","notes":"ok","unexpected":true}]'));
});
test('saved libraries validate old and new records and reject duplicates', () => {
 assert.deepEqual(parseLibrary(JSON.stringify(seedBooks)), seedBooks);
 assert.throws(() => parseLibrary('[{}]'));
 assert.throws(() => parseLibrary(JSON.stringify([seedBooks[0], seedBooks[0]])));
});

test('explicit status corrections migrate old browser records once and preserve later edits', () => {
 const stale = seedBooks.map(b => ({ ...b, statusRevision: 0, notes: 'Keep notes', status: b.id === 'engineering-management' ? 'unfinished' : b.id === 'protocols' ? 'finished' : b.id === 'titan' ? 'unknown' : b.status }));
 const merged = mergeLibrary(stale);
 assert.equal(merged.find(b => b.id === 'engineering-management').status, 'reading');
 assert.equal(merged.find(b => b.id === 'protocols').status, 'reading');
 assert.equal(merged.find(b => b.id === 'titan').status, 'unread');
 assert.ok(merged.every(b => b.notes === 'Keep notes'));
 const edited = updateBook(merged, 'engineering-management', {status:'finished'});
 assert.equal(mergeLibrary(edited).find(b => b.id === 'engineering-management').status, 'finished');
});
test('Kindle review status corrections replace older defaults and retain notes', () => {
 const expected = {
  'radical-candor-fully-revised-updated-edition': 'unread',
  'charlie-munger': 'unfinished',
  'me': 'finished',
  'high-growth-handbook': 'paused'
 };
 const stale = seedBooks.map(book => ({ ...book, notes: 'My local note', statusRevision: 1 }));
 const merged = mergeLibrary(stale);
 for (const [id, status] of Object.entries(expected)) {
  const book = seedBooks.find(book => book.id === id);
  assert.equal(book.status, status, id);
  assert.equal(merged.find(book => book.id === id).status, status, id);
 }
 assert.ok(merged.every(book => book.notes === 'My local note'));
});

test('all author names use consistent published full names', () => {
 const expected = {'vibe-coding':'Gene Kim & Steve Yegge', protocols:'Andrew D. Huberman', kissinger:'Walter Isaacson', titan:'Ron Chernow', 'the-nvidia-way':'Tae Kim', breakneck:'Dan Wang', 'the-comfort-crisis':'Michael Easter', 'engineering-management':'Sarah Drasner', 'the-goal':'Eliyahu M. Goldratt & Jeff Cox', 'elon-musk':'Walter Isaacson', dust:'Hugh Howey', shift:'Hugh Howey', wool:'Hugh Howey'};
 for (const [id, authors] of Object.entries(expected)) assert.equal(seedBooks.find(b => b.id === id).authors, authors);
});
test('long titles reserve room for two readable text columns', () => {
 const { shelfDimensions } = require('../dist/model.js');
 const book = seedBooks.find(b => b.id === 'engineering-management');
 assert.ok(shelfDimensions(book).width >= 46);
});
test('year navigation centers a group and clamps scrolling at the shelf edges', () => {
 const { yearScrollTarget } = require('../dist/model.js');
 assert.equal(yearScrollTarget({scrollLeft:0,viewportLeft:0,viewportWidth:200,groupLeft:150,groupWidth:100,maxScroll:500}),100);
 assert.equal(yearScrollTarget({scrollLeft:100,viewportLeft:0,viewportWidth:200,groupLeft:50,groupWidth:100,maxScroll:500}),100);
 assert.equal(yearScrollTarget({scrollLeft:0,viewportLeft:0,viewportWidth:200,groupLeft:-50,groupWidth:100,maxScroll:500}),0);
 assert.equal(yearScrollTarget({scrollLeft:0,viewportLeft:0,viewportWidth:200,groupLeft:1000,groupWidth:100,maxScroll:500}),500);
});

test('new purchases and explicit completion dates are retained separately', () => {
 const get = id => seedBooks.find(b => b.id === id);
 const pleasure = get('the-pleasure-of-finding-things-out');
 assert.equal(pleasure.title, 'The Pleasure of Finding Things Out: The Best Short Works of Richard P. Feynman');
 assert.equal(pleasure.authors, 'Richard P. Feynman');
 assert.equal(pleasure.addedAt, '2026-11-11');
 assert.equal(pleasure.format, 'both');
 assert.equal(pleasure.status, 'unread');
 assert.equal(pleasure.pages, 288);
 assert.equal(pleasure.audibleSource, 'https://www.audible.com/pd/The-Pleasure-of-Finding-Things-Out-Audiobook/B00BSU83HI');
 assert.equal(seedBooks.filter(b => b.title.startsWith('The Pleasure of Finding Things Out')).length, 1);
 assert.equal(get('protocols').addedAt, '2026-10');
 assert.equal(get('engineering-management').addedAt, '2025-10-25');
 for (const [id,purchase,finish] of [['elon-musk','2025-08-22','2025-10'],['dust','2025-07-21','2025-08-01'],['shift','2025-06-04','2025-06-18'],['wool','2025-01-24','2025-02-19']]) {
  assert.equal(get(id).addedAt,purchase); assert.equal(get(id).finishedAt,finish); assert.equal(get(id).status,'finished');
 }
 const old = seedBooks.map(b => ({...b,notes:'Preserve'}));
 delete old.find(b=>b.id==='protocols').addedAt;
 delete old.find(b=>b.id==='dust').finishedAt;
 const merged=mergeLibrary(old);
 assert.equal(merged.find(b=>b.id==='protocols').addedAt,'2026-10');
 assert.equal(merged.find(b=>b.id==='dust').finishedAt,'2025-08-01');
 assert.ok(merged.every(b=>b.notes==='Preserve'));
});
test('month precision never displays an invented day', () => {
 const {formatBookDate}=require('../dist/model.js');
 assert.equal(formatBookDate('2026-10'),'Oct 2026');
 assert.equal(formatBookDate('2025-12-12'),'Dec 12, 2025');
});

test('reading chronology records only confirmed completion months and explicit starts', () => {
 const get = id => seedBooks.find(book => book.id === id);
 assert.equal(get('the-hitchhikers-guide-to-the-galaxy').authors, 'Douglas Adams');
 assert.equal(get('the-hitchhikers-guide-to-the-galaxy').status, 'finished');
 assert.equal(get('the-hitchhikers-guide-to-the-galaxy').addedAt, '2025-11');
 assert.equal(get('the-hitchhikers-guide-to-the-galaxy').finishedAt, '2025-11-25');
 assert.equal(get('software-testing-with-generative-ai').authors, 'Mark Winteringham');
 assert.equal(get('software-testing-with-generative-ai').status, 'paused');
 assert.equal(get('software-testing-with-generative-ai').startedAt, '2025-11-26');
 assert.equal(get('software-testing-with-generative-ai').addedAt, '2024-12-20');
 assert.equal(get('engineering-management').startedAt, '2026-02');
 assert.equal(get('engineering-management').finishedAt, undefined);
 const fs = require('node:fs');
 const savedEdits = fs.readFileSync(require.resolve('../dist/library-edits.json'), 'utf8');
 const restoredSavedEdits = applyLibraryEdits(mergeLibrary([]), parseLibraryEdits(savedEdits));
 assert.equal(restoredSavedEdits.find(book => book.id === 'engineering-management').status, 'paused');
 assert.equal(restoredSavedEdits.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').finishedAt, '2025-11-25');
 assert.equal(restoredSavedEdits.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').format, 'audible');
 const coverSources = require('../dist/assets/cover-sources.json');
 assert.equal(coverSources['the-hitchhikers-guide-to-the-galaxy'], get('the-hitchhikers-guide-to-the-galaxy').coverSource);
 assert.equal(coverSources['software-testing-with-generative-ai'], get('software-testing-with-generative-ai').coverSource);
 const { formatBookHistory } = require('../dist/model.js');
 assert.equal(formatBookHistory(get('the-hitchhikers-guide-to-the-galaxy')), 'Added Nov 2025 · Finished Nov 25, 2025');
 assert.equal(formatBookHistory(get('software-testing-with-generative-ai')), 'Added Dec 20, 2024 · Started Nov 26, 2025');
 assert.equal(formatBookHistory(get('engineering-management')), 'Added Oct 25, 2025 · Started Feb 2026');
 assert.equal(formatBookHistory(get('source-code')), 'Added Apr 2026 · Finished Apr 2026');
 const restoredHistory = mergeLibrary([
  { ...get('the-hitchhikers-guide-to-the-galaxy'), addedAt:undefined, notes:'Keep my note' },
  { ...get('software-testing-with-generative-ai'), addedAt:undefined }
 ]);
 assert.equal(restoredHistory.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').addedAt, '2025-11');
 assert.equal(restoredHistory.find(book => book.id === 'software-testing-with-generative-ai').addedAt, '2024-12-20');
 assert.equal(restoredHistory.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').notes, 'Keep my note');
 assert.throws(() => parseLibrary(JSON.stringify([{ ...get('software-testing-with-generative-ai'), startedAt:'2025-13' }])), /date/i);
});

test('physical acquisitions have exact added dates and published edition metadata', () => {
 const get = id => seedBooks.find(book => book.id === id);
 assert.equal(get('taking-testing-seriously').title, 'Taking Testing Seriously');
 assert.equal(get('taking-testing-seriously').authors, 'James Bach & Michael Bolton');
 assert.equal(get('taking-testing-seriously').format, 'physical');
 assert.equal(get('taking-testing-seriously').addedAt, '2025-11-15');
 assert.equal(get('software-testing-strategies').authors, 'Matthew Heusser & Michael Larsen');
 assert.equal(get('software-testing-strategies').subtitle, 'A Testing Guide for the 2020s');
 assert.equal(get('software-testing-strategies').format, 'physical');
 assert.equal(get('software-testing-strategies').addedAt, '2025-11-15');
 assert.equal(get('how-to-reduce-the-cost-of-software-testing').authors, 'Matthew Heusser & Govind Kulkarni (eds.)');
 assert.equal(get('how-to-reduce-the-cost-of-software-testing').format, 'physical');
 assert.equal(get('how-to-reduce-the-cost-of-software-testing').addedAt, '2026-07-16');
 const beyond = get('beyond-vibe-coding');
 assert.equal(beyond.format, 'physical-audible');
 assert.equal(beyond.addedAt, '2026-07-08');
 assert.equal(beyond.audibleAddedAt, '2026-12-12');
 const staleBeyond = { ...beyond, addedAt:'2026-12-12', notes:'Keep this note' };
 delete staleBeyond.audibleAddedAt;
 const restoredBeyond = mergeLibrary([staleBeyond]).find(book => book.id === 'beyond-vibe-coding');
 assert.equal(restoredBeyond.addedAt, '2026-07-08');
 assert.equal(restoredBeyond.audibleAddedAt, '2026-12-12');
 assert.equal(restoredBeyond.notes, 'Keep this note');
 const { formatBookHistory } = require('../dist/model.js');
 assert.equal(formatBookHistory(beyond), 'Added Jul 8, 2026 · Audiobook added Dec 12, 2026');
 for (const id of ['taking-testing-seriously','software-testing-strategies','how-to-reduce-the-cost-of-software-testing']) {
  const book = get(id);
  assert.equal(book.status, 'unread');
  assert.equal(require('../dist/assets/cover-sources.json')[id], book.coverSource);
 }
});

test('Testing Web APIs is listed with the supplied added date and real cover provenance', () => {
 const book = seedBooks.find(item => item.id === 'testing-web-apis');
 assert.ok(book);
 assert.equal(book.title, 'Testing Web APIs');
 assert.equal(book.authors, 'Mark Winteringham');
 assert.equal(book.addedAt, '2022-10-25');
 assert.equal(book.pages, 325);
 assert.equal(book.status, 'unread');
 assert.equal(book.format, 'unspecified');
 assert.equal(require('../dist/assets/cover-sources.json')[book.id], book.coverSource);
 const coverPath = require('node:path').join(__dirname, '../dist', book.cover);
 assert.ok(require('node:fs').existsSync(coverPath));
 assert.ok(require('node:fs').statSync(coverPath).size > 1000);
});

test('completion date corrections migrate stale browser data while preserving user edits', () => {
 assert.throws(() => parseLibrary(JSON.stringify([{ ...seedBooks.find(book => book.id === 'elon-musk'), finishedAtRevision:'1' }])), /Invalid library record/);
 const old = seedBooks.map(book => ({ ...book, notes:'Keep this note' }));
 const oldElon = old.find(book => book.id === 'elon-musk');
 oldElon.finishedAt = '2025-12-12';
 delete oldElon.finishedAtRevision;
 oldElon.status = 'paused';
 const oldSourceCode = old.find(book => book.id === 'source-code');
 oldSourceCode.finishedAt = '2026-09-26';
 delete oldSourceCode.finishedAtRevision;
 const oldHitchhiker = old.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy');
 oldHitchhiker.finishedAt = '2025-11-01';
 delete oldHitchhiker.finishedAtRevision;
 const migrated = mergeLibrary(old);
 assert.equal(migrated.find(book => book.id === 'elon-musk').finishedAt, '2025-10');
 assert.equal(migrated.find(book => book.id === 'source-code').finishedAt, '2026-04');
 assert.equal(migrated.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').finishedAt, '2025-11-25');
 assert.ok(migrated.every(book => book.notes === 'Keep this note'));
 const browserMerged = mergeBrowserEdits(mergeLibrary([]), old);
 assert.equal(browserMerged.find(book => book.id === 'elon-musk').finishedAt, '2025-10');
 assert.equal(browserMerged.find(book => book.id === 'elon-musk').status, 'paused');
 assert.equal(browserMerged.find(book => book.id === 'source-code').finishedAt, '2026-04');
 assert.equal(browserMerged.find(book => book.id === 'the-hitchhikers-guide-to-the-galaxy').finishedAt, '2025-11-25');
});


test('sample-only titles are excluded and every reviewed book has its chosen status', () => {
 const sourceCode = seedBooks.find(b => b.id === 'source-code');
 assert.equal(sourceCode.title, 'Source Code');
 assert.equal(sourceCode.subtitle, 'My Beginnings');
 assert.equal(sourceCode.authors, 'Bill Gates');
 assert.equal(sourceCode.addedAt, '2026-04');
 assert.equal(sourceCode.status, 'finished');
 assert.equal(sourceCode.format, 'audible');
 assert.equal(sourceCode.finishedAt, '2026-04');
 const review = {
  'the-profiteers':'paused', 'caffeine':'finished', 'the-tales-of-beedle-the-bard':'finished',
  'the-age-of-surveillance-capitalism':'paused', 'an-elegant-puzzle-systems-of-engineering-management':'paused',
  'food-rules':'finished', 'love-pamela':'finished', 'capitalism-in-america':'finished',
  'me':'finished', 'the-revolt-of-the-public-and-the-crisis-of-authority-in-the-new-millennium':'paused',
  'friends-lovers-and-the-big-terrible-thing':'finished', 'thinking-in-systems':'paused',
  'million-dollar-weekend':'finished', 'dune-messiah':'finished', 'what-the-heck-is-eos':'finished',
  'radical-candor-fully-revised-updated-edition':'unread', 'tiny-experiments':'paused'
 };
 assert.equal(seedBooks.length,186);
 for (const [id,status] of Object.entries(review)) assert.equal(seedBooks.find(b=>b.id===id)?.status,status,id);
 for (const id of ['it-s-not-luck','dreamland','invent-and-wander']) {
  assert.equal(seedBooks.find(b=>b.id===id),undefined);
  assert.equal(mergeLibrary([{id,title:id,authors:'Test',status:'unread',format:'audible',notes:'Saved note'}]).find(b=>b.id===id),undefined);
 }
 assert.ok(seedBooks.every(b=>b.status && b.status!=='unknown'));
 const prior={...seedBooks.find(b=>b.id==='the-profiteers'),status:'unfinished',statusRevision:0,notes:'Keep note'};
 const migrated=mergeLibrary([prior]).find(b=>b.id==='the-profiteers');
 assert.equal(migrated.status,'paused'); assert.equal(migrated.notes,'Keep note');
 assert.equal(mergeLibrary(updateBook([migrated],'the-profiteers',{status:'reading'})).find(b=>b.id==='the-profiteers').status,'reading');
 assert.equal(updateBook(seedBooks,'the-profiteers',{status:'paused'}).find(b=>b.id==='the-profiteers').status,'paused');
 assert.deepEqual(parseLibrary(JSON.stringify(seedBooks)),seedBooks);
});


test('visible book history shows known completion dates without Audible activity', () => {
 const { formatBookHistory } = require('../dist/model.js');
 const completed = seedBooks.find(b => b.id === 'elon-musk');
 assert.equal(formatBookHistory(completed), 'Added Aug 22, 2025 · Finished Oct 2025');
 assert.equal(formatBookHistory(completed, false), 'Added Aug 22, 2025');
 const goal = seedBooks.find(b => b.id === 'the-goal');
 assert.equal(formatBookHistory(goal), 'Added Jan 18, 2024');
 assert.ok(goal.audibleObservation);
 assert.ok(goal.listeningEvents?.length);
});

test('marking a book finished leaves the date unknown until explicitly entered', () => {
 const books = updateBook(mergeLibrary([]), 'protocols', { status:'finished' });
 assert.equal(books.find(book => book.id === 'protocols').finishedAt, undefined);
 const dated = updateBook(books, 'protocols', { finishedAt:'2026-03-05', notes:'Keep this note' });
 const rereading = updateBook(dated, 'protocols', { status:'reading' });
 const book = rereading.find(book => book.id === 'protocols');
 assert.equal(book.finishedAt, '2026-03-05');
 assert.equal(book.status, 'reading');
 assert.equal(book.notes, 'Keep this note');
});

test('completion dates must be real calendar dates or an explicit clear', () => {
 const book = seedBooks.find(book => book.id === 'protocols');
 for (const finishedAt of ['2025-02-29', '2024-04-31', '2024-13', '2024-00', '2024-02-29T00:00:00Z', '0000-01', '', 20240229]) {
  assert.throws(() => updateBook([book], book.id, { finishedAt }), /completion date/i);
  assert.throws(() => parseLibrary(JSON.stringify([{ ...book, finishedAt }])), /completion date/i);
  assert.throws(() => parseLibraryEdits(JSON.stringify([{ id:book.id, finishedAt }])), /completion date/i);
 }
 assert.equal(updateBook([book], book.id, { finishedAt:'2024-02-29' })[0].finishedAt, '2024-02-29');
 assert.equal(updateBook([book], book.id, { finishedAt:'2024-02' })[0].finishedAt, '2024-02');
 assert.equal(parseLibrary(JSON.stringify([{ ...book, finishedAt:'2024-02' }]))[0].finishedAt, '2024-02');
 assert.equal(parseLibraryEdits(JSON.stringify([{ id:book.id, finishedAt:'2024-02' }]))[0].finishedAt, '2024-02');
});

test('first browser sync keeps completion date overrides and leaves tracked dates alone for untouched books', () => {
 const server = applyLibraryEdits(mergeLibrary([]), [{ id:'wool', finishedAt:'2025-02-20' }]);
 let browser = updateBook(mergeLibrary([]), 'dust', { finishedAt:null, notes:'Keep this note' });
 browser = updateBook(browser, 'shift', { finishedAt:'2025-06-19' });
 const restored = mergeLibrary(parseLibrary(JSON.stringify(browser)));
 const merged = mergeBrowserEdits(server, restored);
 const get = id => merged.find(book => book.id === id);
 assert.equal(get('wool').finishedAt, '2025-02-20');
 assert.equal(get('dust').finishedAt, null);
 assert.equal(get('dust').notes, 'Keep this note');
 assert.equal(get('shift').finishedAt, '2025-06-19');
 assert.equal(get('shift').status, 'finished');
});


test('year-only completion dates preserve known precision through saving and history', () => {
 const {formatBookDate,formatBookHistory}=require('../dist/model.js');
 assert.equal(formatBookDate('2014'), '2014');
 const books = updateBook(mergeLibrary([]), 'kindle-b004j4xg0o', { finishedAt:'2014' });
 const parsed = parseLibrary(JSON.stringify(books));
 const edits = parseLibraryEdits(JSON.stringify(extractLibraryEdits(parsed)));
 const restored = applyLibraryEdits(mergeLibrary([]), edits);
 const book = restored.find(book => book.id === 'kindle-b004j4xg0o');
 assert.equal(book.finishedAt, '2014');
 assert.match(formatBookHistory(book), /Finished 2014$/);
 const merged = mergeBrowserEdits(restored, mergeLibrary(parsed));
 assert.equal(merged.find(book => book.id === 'kindle-b004j4xg0o').finishedAt, '2014');
 for (const finishedAt of ['0000', '014', '02014', 2014]) {
  assert.throws(() => updateBook(restored, book.id, { finishedAt }), /completion date/i);
  assert.throws(() => parseLibrary(JSON.stringify([{ ...book, finishedAt }])), /completion date/i);
  assert.throws(() => parseLibraryEdits(JSON.stringify([{ id:book.id, finishedAt }])), /completion date/i);
 }
});
