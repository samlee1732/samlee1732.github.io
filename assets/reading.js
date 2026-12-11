(() => {
  const status = document.querySelector('#reading-status');
  const list = document.querySelector('#reading-list');

  function textElement(tag, value, className = '') {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function readingItem(entry) {
    const item = document.createElement('li');
    const year = textElement('time', entry.year);
    year.dateTime = entry.year;

    const article = document.createElement('article');
    const heading = textElement('h2', entry.title);
    if (typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url)) {
      const link = textElement('a', entry.title);
      link.href = entry.url;
      heading.replaceChildren(link);
    }

    const source = textElement('p', entry.source, 'reading-source');
    const notes = document.createElement('div');
    notes.className = 'reading-note';
    for (const paragraph of entry.note.trim().split(/\r?\n[\t ]*\r?\n/)) {
      if (paragraph.trim()) notes.append(textElement('p', paragraph.trim()));
    }

    article.append(heading, source, notes);
    item.append(year, article);
    return item;
  }

  async function loadReading() {
    status.textContent = 'Loading reading notes…';
    status.hidden = false;
    try {
      const response = await fetch('../../data/reading.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Unable to load reading notes.');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Expected a reading list.');
      if (entries.length === 0) {
        status.textContent = 'No reading notes yet.';
        return;
      }
      list.replaceChildren(...entries.map(readingItem));
      list.hidden = false;
      status.hidden = true;
    } catch {
      status.textContent = 'Reading notes could not be loaded. Please try refreshing the page.';
    }
  }

  loadReading();
})();
