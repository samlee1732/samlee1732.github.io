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

  function trimmedText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function textElement(tag, value, className = '') {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function readingLink(url, label) {
    if (!/^https?:\/\//i.test(url)) return null;
    const link = textElement('a', label);
    link.href = url;
    return link.hostname ? link : null;
  }

  function validReadingImage(image) {
    return typeof image?.path === 'string' && /^assets\/reading\/[a-f0-9]{64}\.webp$/.test(image.path);
  }

  function readingFigure(image, content) {
    const figure = textElement('figure', '', 'reading-figure');
    const photo = document.createElement('img');
    const description = trimmedText(image.alt);
    photo.alt = description;
    photo.loading = 'lazy';
    photo.decoding = 'async';
    if (Number.isInteger(image.width) && Number.isInteger(image.height) && image.width > 0 && image.height > 0) {
      photo.width = image.width;
      photo.height = image.height;
      photo.style.width = `${image.width / 3}px`;
    }
    photo.src = `../../${image.path}`;
    figure.append(photo);
    if (content || description) {
      const caption = document.createElement('figcaption');
      if (content) caption.append(content);
      if (description) caption.append(textElement('p', description, 'reading-image-description'));
      figure.append(caption);
    }
    return figure;
  }

  function appendReadingContent(article, entry, content) {
    const images = Array.isArray(entry.images) ? entry.images : [entry.image];
    const [cover, ...additional] = images.filter(validReadingImage);
    article.append(cover ? readingFigure(cover, content) : content);
    if (!additional.length) return;

    const gallery = document.createElement('details');
    gallery.className = 'reading-gallery';
    const label = additional.length === 1 ? '1 more image' : `${additional.length} more images`;
    gallery.append(textElement('summary', label));
    gallery.addEventListener('toggle', function loadImages() {
      if (!gallery.open) return;
      gallery.append(...additional.map(image => readingFigure(image)));
      gallery.removeEventListener('toggle', loadImages);
    });
    article.append(gallery);
  }

  function readingItem(entry) {
    const item = document.createElement('li');
    const yearValue = typeof entry.year === 'number' ? String(entry.year) : trimmedText(entry.year);
    if (/^[1-9]\d{3}$/.test(yearValue)) {
      const year = textElement('time', yearValue);
      year.dateTime = yearValue;
      item.append(year);
    } else {
      // Reserve the year column so undated entries align with dated ones.
      const spacer = document.createElement('span');
      spacer.setAttribute('aria-hidden', 'true');
      item.append(spacer);
    }

    const article = document.createElement('article');
    const content = document.createElement('div');
    const title = trimmedText(entry.title) || 'Untitled note';
    const heading = textElement('h2', title);
    const titleLink = readingLink(trimmedText(entry.url), title);
    if (titleLink) heading.replaceChildren(titleLink);
    content.append(heading);

    const source = trimmedText(entry.source);
    const category = categoryLabels.get(entry.category);
    if (source || category) {
      const metadata = textElement('p', '', 'reading-source');
      if (source) metadata.append(readingLink(source, trimmedText(entry.sourceLabel) || 'Source Link') ?? source);
      if (category) metadata.append(source ? ' · ' : '', category);
      content.append(metadata);
    }
    const note = trimmedText(entry.note);
    if (note) {
      const notes = document.createElement('div');
      notes.className = 'reading-note';
      for (const paragraph of note.split(/\r?\n[\t ]*\r?\n/)) {
        if (paragraph.trim()) notes.append(textElement('p', paragraph.trim()));
      }
      content.append(notes);
    }

    appendReadingContent(article, entry, content);
    item.append(article);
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
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Expected a reading list.');
      const entries = data.filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry));
      prepareFilter(entries);
      renderEntries(entries);
    } catch {
      status.textContent = 'Reading notes could not be loaded. Please try refreshing the page.';
    }
  }

  loadReading();
})();
