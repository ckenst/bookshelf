(() => {
  const { filterBooks, updateBook, parseLibrary, mergeLibrary, mergeBrowserEdits, parseLibraryEdits, applyLibraryEdits, shelfBooks, groupBooksByDecade, shelfDimensions, isLocalLibrary, yearScrollTarget, latestShelfScrollTarget, formatBookHistory } = BookshelfModel;
  const key = 'personal-bookshelf-v1';
  const fileSyncKey = 'personal-bookshelf-public-sync-v1';
  const localMode = isLocalLibrary(location);
  document.documentElement.classList.toggle('local-library', localMode);
  const $ = id => document.getElementById(id);
  const tooltip = $('spine-tooltip');
  const shelfRoom = document.querySelector('.shelf-room');
  const labels = { reading: 'Reading', finishing: 'Nearly finished', paused: 'Paused', finished: 'Finished', 'want-to-read': 'Want to read', unknown: 'Unread', unread: 'Unread', unfinished: 'Not finished' };
  let books = mergeLibrary([]);
  let activeId;
  let finishedAtChanged = false;
  let activeYear = 'all';
  let toastTimer;
  let tooltipTarget;
  function notify(message) { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 4000); }
  async function persistPublishedLibrary(nextBooks) {
    const response = await fetch('/api/library', { method:'PUT', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ books:nextBooks }) });
    if (!response.ok) throw Error('Published library save failed');
  }
  async function loadLocalLibrary() {
    let browserBooks;
    let hasFileSync = false;
    try {
      const saved = localStorage.getItem(key);
      if (saved) browserBooks = mergeLibrary(parseLibrary(saved));
      hasFileSync = localStorage.getItem(fileSyncKey) === 'true';
    } catch { notify('The browser copy could not be loaded. Checking the tracked edits file instead.'); }
    try {
      const response = await fetch('/api/library', { headers:{ Accept:'application/json' } });
      if (!response.ok) throw Error('Published library load failed');
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.books)) throw Error('Invalid published library response');
      if (payload.books.length) {
        books = mergeLibrary(parseLibrary(JSON.stringify(payload.books)));
        if (browserBooks && !hasFileSync) {
          books = mergeBrowserEdits(books, browserBooks);
          await persistPublishedLibrary(books);
        }
      }
      else {
        if (browserBooks) books = browserBooks;
        await persistPublishedLibrary(books);
      }
      localStorage.setItem(key, JSON.stringify(books));
      localStorage.setItem(fileSyncKey, 'true');
      $('footer-note').textContent = 'Edits are saved to dist/library-edits.json; commit and push to publish them.';
    } catch {
      if (browserBooks) books = browserBooks;
      try { localStorage.setItem(key, JSON.stringify(books)); } catch {}
      $('footer-note').textContent = 'Published edits file unavailable; edits are saved only in this browser.';
      notify('Published edits file is unavailable. Your browser copy is still in use.');
    }
    render();
  }
  async function loadPublishedLibrary() {
    try {
      const response = await fetch('library-edits.json', { headers:{ Accept:'application/json' } });
      if (!response.ok) throw Error('Published edits load failed');
      books = applyLibraryEdits(books, parseLibraryEdits(await response.text()));
    } catch {}
    render();
  }
  function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  function hideTooltip() { tooltip.hidden = true; tooltipTarget = undefined; }
  function positionTooltip(spine) {
    const spineRect = spine.getBoundingClientRect(), roomRect = shelfRoom.getBoundingClientRect();
    tooltip.style.left = Math.max(12, Math.min(shelfRoom.clientWidth - tooltip.offsetWidth - 12, spineRect.left - roomRect.left + spineRect.width / 2 - tooltip.offsetWidth / 2)) + 'px';
    tooltip.style.top = Math.max(8, spineRect.top - roomRect.top - tooltip.offsetHeight - 12) + 'px';
  }
  function showTooltip(spine, book) {
    tooltipTarget = spine;
    tooltip.replaceChildren(element('span', 'tooltip-title', book.title), element('span', 'tooltip-author', book.authors));
    tooltip.hidden = false;
    positionTooltip(spine);
  }
  function coverImage(b, className) {
    const image = element('img', className);
    image.src = b.cover;
    image.alt = `${b.title} — published book cover`;
    return image;
  }
  function syncFinishedDateVisibility(book) {
    $('finished-date-field').hidden = $('edit-status').value !== 'finished'
      && !book.finishedAt && !$('edit-finished-at').value;
  }
  function openBook(id) {
    const book = books.find(b => b.id === id); activeId = id;
    finishedAtChanged = false;
    $('detail-title').textContent = book.title; $('detail-authors').textContent = book.authors;
    $('detail-subtitle').textContent = book.subtitle || '';
    $('detail-cover').replaceChildren(coverImage(book, 'detail-cover-image'));
    $('detail-history').textContent = formatBookHistory(book, localMode) || 'No added date supplied.';
    $('detail-status').className = `status detail-status ${book.status}`; $('detail-status').textContent = labels[book.status];
    $('detail-notes-section').hidden = !book.notes.trim(); $('detail-notes').textContent = book.notes;
    if (localMode) {
      $('edit-status').value = book.status;
      $('edit-format').value = book.format;
      $('edit-notes').value = book.notes;
      $('edit-source').value = book.source || '';
      $('edit-finished-at').value = /^\d{4}-\d{2}-\d{2}$/.test(book.finishedAt || '') ? book.finishedAt : '';
      syncFinishedDateVisibility(book);
    }
    const source = book.source;
    $('publisher-link').hidden = !source; if (source) $('publisher-link').href = source;
    $('book-dialog').showModal();
  }
  function makeYearGroup(year, groupBooks) {
    const group = element('section', 'year-group');
    group.setAttribute('aria-label', year);
    group.dataset.year = year === 'Date unknown' ? 'unknown' : year;
    const bookRow = element('div', 'year-books');
    for (const b of groupBooks) {
      const spine = element('button', b.spineAtlas ? 'spine' : 'spine imported');
      const dims = shelfDimensions(b);
      spine.type = 'button'; spine.setAttribute('aria-label', `${b.title} by ${b.authors}${localMode ? ', ' + labels[b.status] : ''}`);
      spine.style.width = dims.width + 'px'; spine.style.height = Math.round(dims.height * .68) + 'px';
      const texture = element('span', 'spine-art');
      texture.setAttribute('aria-hidden', 'true');
      texture.style.backgroundImage = `url('${b.spineAtlas || b.cover}')`;
      texture.style.backgroundSize = b.spineAtlas ? `${b.spineCount * 100}% 100%` : 'auto 100%';
      texture.style.backgroundPosition = b.spineAtlas ? `${b.spineIndex / (b.spineCount - 1) * 100}% top` : 'center';
      spine.append(texture);
      spine.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') showTooltip(spine, b); });
      spine.addEventListener('pointerleave', hideTooltip);
      spine.addEventListener('focus', () => showTooltip(spine, b));
      spine.addEventListener('blur', hideTooltip);
      spine.addEventListener('click', () => { hideTooltip(); openBook(b.id); });
      bookRow.append(spine);
    }
    group.append(bookRow, element('h4', 'year-caption', year));
    return group;
  }
  function render() {
    const allDisplayBooks = shelfBooks(books);
    const query = $('search').value;
    const displayBooks = filterBooks(allDisplayBooks, query);
    $('book-count').textContent = query.trim() ? `${displayBooks.length} of ${allDisplayBooks.length} books` : `${allDisplayBooks.length} books`;
    $('shelf-empty').hidden = displayBooks.length > 0;
    $('shelf-heading').textContent = activeYear === 'all' ? 'The collection' : activeYear === 'unknown' ? 'Added date unknown' : 'Added in ' + activeYear;
    hideTooltip(); $('spines').replaceChildren(); $('year-nav').replaceChildren();
    for (const decadeGroup of groupBooksByDecade(displayBooks)) {
      const shelf = element('section', 'decade-shelf');
      shelf.dataset.decade = decadeGroup.decade;
      const shelfLabel = element('h3', 'decade-label', decadeGroup.label);
      const scroller = element('div', 'shelf-content');
      const row = element('div', 'spines');
      const yearGroups = new Map();
      for (const b of [...decadeGroup.books].sort((a, b) => (a.addedAt || '9999').localeCompare(b.addedAt || '9999'))) {
        const year = b.addedAt ? b.addedAt.slice(0, 4) : 'Date unknown';
        if (!yearGroups.has(year)) yearGroups.set(year, []);
        yearGroups.get(year).push(b);
      }
      for (const [year, groupBooks] of yearGroups) row.append(makeYearGroup(year, groupBooks));
      scroller.append(row);
      shelf.append(shelfLabel, scroller, element('div', 'wood-shelf'));
      $('spines').append(shelf);
    }
    const years = [...new Set(displayBooks.filter(b => b.addedAt).map(b => b.addedAt.slice(0, 4)))].sort();
    const options = [['all', 'All books'], ...years.map(y => [y,y])];
    if (displayBooks.some(b => !b.addedAt)) options.push(['unknown','Date unknown']);
    for (const [value, label] of options) {
      const nav = element('button', 'year-link', label);
      nav.dataset.year = value;
      nav.type = 'button'; nav.setAttribute('aria-pressed', String(value === activeYear));
      nav.addEventListener('click', () => {
        selectYear(value);
      });
      $('year-nav').append(nav);
    }
    setupShelfScrolling();
    requestAnimationFrame(() => selectYear(activeYear, true));
    if (!localMode) return;
    const visible = filterBooks(displayBooks, $('search').value, $('filter').value);
    $('journal').replaceChildren();
    if (!visible.length) $('journal').append(element('p', 'empty', 'No books here yet. Try another search or filter.'));
    for (const b of visible) {
      const row = element('article', 'journal-row');
      const cover = coverImage(b, 'mini-cover official-cover'); cover.alt = '';
      const copy = element('div'); const title = element('button', 'row-title', b.title); title.type = 'button'; title.addEventListener('click', () => openBook(b.id));
      const format = { kindle: ' · Kindle', audible: ' · Audiobook', both: ' · Kindle & Audiobook', physical: ' · Physical', 'physical-audible': ' · Physical & Audiobook', unspecified: '' }[b.format];
      copy.append(title, element('p', 'row-author', b.authors + format));
      if (formatBookHistory(b)) copy.append(element('p', 'row-history', formatBookHistory(b)));
      row.append(cover, copy, element('span', `status ${b.status}`, labels[b.status])); $('journal').append(row);
    }
  }
  function selectYear(year, instant = false) {
    hideTooltip(); activeYear = year;
    const groups = [...document.querySelectorAll('.year-group')];
    $('spines').classList.toggle('has-selection', year !== 'all');
    for (const group of groups) group.classList.toggle('is-selected', group.dataset.year === year);
    for (const button of $('year-nav').children) button.setAttribute('aria-pressed', String(button.dataset.year === year));
    $('shelf-heading').textContent = year === 'all' ? 'The collection' : year === 'unknown' ? 'Added date unknown' : 'Added in ' + year;
    if (year === 'all') {
      for (const shelfScroller of document.querySelectorAll('.shelf-content')) shelfScroller.scrollTo({left:latestShelfScrollTarget(shelfScroller), behavior:instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      return;
    }
    const target = groups.find(group => group.dataset.year === year);
    const scroller = target?.closest('.shelf-content') || document.querySelector('.shelf-content');
    if (!scroller) return;
    const viewport = scroller.getBoundingClientRect();
    const first = groups[0]?.getBoundingClientRect(), last = groups.at(-1)?.getBoundingClientRect();
    if (!first || !last) return;
    const bounds = target ? target.getBoundingClientRect() : {left:first.left, width:last.right-first.left};
    scroller.scrollTo({left:yearScrollTarget({scrollLeft:scroller.scrollLeft,viewportLeft:viewport.left,viewportWidth:viewport.width,groupLeft:bounds.left,groupWidth:bounds.width,maxScroll:scroller.scrollWidth-scroller.clientWidth}),behavior:instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
  let endShelfDrag;
  window.addEventListener('pointerup', () => endShelfDrag?.());
  window.addEventListener('pointercancel', () => endShelfDrag?.());
  function setupShelfScrolling() {
    endShelfDrag?.(); endShelfDrag = undefined;
    for (const scroller of document.querySelectorAll('.shelf-content')) {
      let drag = null, suppressClick = false;
      scroller.addEventListener('scroll', () => { if (!tooltip.hidden && tooltipTarget?.isConnected) positionTooltip(tooltipTarget); }, { passive: true });
      scroller.addEventListener('pointerdown', event => {
        if (event.button !== 0 || event.pointerType === 'touch') return;
        endShelfDrag?.(); endShelfDrag = endDrag;
        drag = {x:event.clientX, scroll:scroller.scrollLeft, moved:false}; suppressClick = false;
      });
      scroller.addEventListener('pointermove', event => {
        if (!drag) return;
        const delta = event.clientX - drag.x;
        if (Math.abs(delta) > 5) { drag.moved = true; suppressClick = true; scroller.classList.add('dragging'); }
        if (drag.moved) { event.preventDefault(); scroller.scrollLeft = drag.scroll - delta; }
      });
      const endDrag = () => { drag = null; scroller.classList.remove('dragging'); };
      scroller.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); event.stopPropagation(); suppressClick = false; } }, true);
    }
  }
  window.addEventListener('resize', () => selectYear(activeYear, true));
  $('close-dialog').addEventListener('click', () => $('book-dialog').close());
  $('book-dialog').addEventListener('click', e => { if (e.target === $('book-dialog')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); } });
  $('search').addEventListener('input', () => { activeYear = 'all'; render(); });
  if (localMode) {
  const activeBook = () => books.find(book => book.id === activeId);
  $('edit-status').addEventListener('change', () => syncFinishedDateVisibility(activeBook()));
  $('edit-finished-at').addEventListener('input', () => { finishedAtChanged = true; });
  $('finish-today').addEventListener('click', () => {
    const today = new Date();
    const year = String(today.getFullYear()).padStart(4, '0');
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    $('edit-finished-at').value = [year, month, day].join('-');
    finishedAtChanged = true;
  });
  $('clear-finished-date').addEventListener('click', () => {
    $('edit-finished-at').value = '';
    finishedAtChanged = true;
    syncFinishedDateVisibility(activeBook());
  });
  $('book-form').addEventListener('submit', async e => {
    e.preventDefault();
    const finishedAt = finishedAtChanged ? ($('edit-finished-at').value || null) : undefined;
    const next = updateBook(books, activeId, {
      status: $('edit-status').value,
      format: $('edit-format').value,
      notes: $('edit-notes').value,
      source: $('edit-source').value,
      finishedAt
    });
    books = next; $('save-book').disabled = true;
    let browserSaved = true;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { browserSaved = false; }
    try {
      await persistPublishedLibrary(next);
      $('book-dialog').close(); render(); notify('Saved to dist/library-edits.json. Commit and push to publish.');
    } catch {
      $('book-dialog').close(); render();
      notify(browserSaved ? 'Saved in this browser, but the tracked edits file could not be updated.' : 'Save failed. Keep this window open and export your library.');
    } finally { $('save-book').disabled = false; }
  });
  $('filter').addEventListener('change', render);
  $('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(books, null, 2)], { type: 'application/json' }));
    const link = element('a'); link.href = url; link.download = 'my-bookshelf.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('Library exported.');
  });
  }
  if (localMode) loadLocalLibrary(); else loadPublishedLibrary();
})();
