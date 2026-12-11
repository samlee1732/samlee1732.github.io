import { READING_CATEGORIES } from './reading-categories.js';

(() => {
  const status = document.querySelector('#reading-status');
  const list = document.querySelector('#reading-list');
  const filter = document.querySelector('#reading-filter');
  const select = document.querySelector('#reading-category');
  const categoryLabels = new Map(READING_CATEGORIES.map(category => [category.id, category.labelEn]));
  const uncategorized = 'uncategorized';

  function categoryOf(entry) {
    return categoryLabels.has(entry.category) ? entry.category : uncategorized;
  }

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
    const category = categoryLabels.get(entry.category);
    if (category) source.append(' · ', category);
    const notes = document.createElement('div');
    notes.className = 'reading-note';
    for (const paragraph of entry.note.trim().split(/\r?\n[\t ]*\r?\n/)) {
      if (paragraph.trim()) notes.append(textElement('p', paragraph.trim()));
    }

    article.append(heading, source, notes);
    item.append(year, article);
    return item;
  }

  function renderEntries(entries) {
    const shown = select.value ? entries.filter(entry => categoryOf(entry) === select.value) : entries;
    list.replaceChildren(...shown.map(readingItem));
    list.hidden = shown.length === 0;
    status.hidden = shown.length > 0;
    status.textContent = shown.length > 0 ? '' : 'No reading notes yet.';
  }

  function prepareFilter(entries) {
    const present = new Set(entries.map(categoryOf));
    if (present.size === 0 || (present.size === 1 && present.has(uncategorized))) return;
    for (const [id, title] of categoryLabels) {
      if (present.has(id)) select.add(new Option(title, id));
    }
    if (present.has(uncategorized)) select.add(new Option('Uncategorized', uncategorized));
    filter.hidden = false;
    select.addEventListener('change', () => renderEntries(entries));
  }

  async function loadReading() {
    status.textContent = 'Loading reading notes…';
    status.hidden = false;
    try {
      const response = await fetch('../../data/reading.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Unable to load reading notes.');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Expected a reading list.');
      prepareFilter(entries);
      renderEntries(entries);
    } catch {
      status.textContent = 'Reading notes could not be loaded. Please try refreshing the page.';
    }
  }

  loadReading();
})();
