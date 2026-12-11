import { READING_CATEGORIES } from './reading-categories.js?v=20261211-reading-categories';

(() => {
  const status = document.querySelector('#reading-status');
  const list = document.querySelector('#reading-list');
  const detail = document.querySelector('#reading-detail');
  const filter = document.querySelector('#reading-filter');
  const select = document.querySelector('#reading-category');
  const categoryLabels = new Map(READING_CATEGORIES.map(category => [category.id, category.labelEn]));
  const uncategorized = 'uncategorized';
  const noteIdPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
  const inlineImagePattern = /【图片:([a-f0-9]{16})】/g;

  function categoryOf(entry) {
    return categoryLabels.has(entry.category) ? entry.category : uncategorized;
  }

  function trimmedText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function sourcePublication(source) {
    const text = trimmedText(source).normalize('NFKC').replace(/ +/g, ' ');
    const parenthetical = text.match(/\(([^()]*)\)$/);
    const citation = (parenthetical?.[1].trim() ?? text).match(/^(.+?) +([1-9]\d{3})$/);
    if (!citation) return null;
    const [, venue, year] = citation;
    // Infer only from a citation with an abbreviation, not an ordinary title ending in a year.
    return venue === venue.toUpperCase()
      && venue.split(/ +/).every(part => /[A-Z].*[A-Z]/.test(part) || ['&', '+', '/'].includes(part))
      ? { venue, year } : null;
  }

  function publishedTitle(entry) {
    const title = trimmedText(entry.title) || 'Untitled note';
    let venue = trimmedText(entry.venue).normalize('NFKC').replace(/ +/g, ' ');
    let year = typeof entry.publicationYear === 'number'
      ? String(entry.publicationYear) : trimmedText(entry.publicationYear).normalize('NFKC');
    if (!venue || !year) {
      const citation = sourcePublication(entry.source);
      if (citation && (!venue || venue.toLowerCase() === citation.venue.toLowerCase()) && (!year || year === citation.year)) {
        venue ||= citation.venue;
        year ||= citation.year;
      }
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 .&+/-]{0,39}$/.test(venue) || !/[A-Za-z]/.test(venue) || !/^[1-9]\d{3}$/.test(year)) return title;

    const citation = `${venue} ${year}`;
    const existingTag = title.match(/[（(]([^()（）]*)[）)]$/);
    const existingCitation = trimmedText(existingTag?.[1]).normalize('NFKC').replace(/ +/g, ' ');
    const baseTitle = existingCitation.toLowerCase() === citation.toLowerCase()
      ? title.slice(0, existingTag.index).trimEnd() : title;
    return `${baseTitle} (${citation})`.trimStart();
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

  function readingImages(entry) {
    const images = Array.isArray(entry.images) ? entry.images : [entry.image];
    return images.filter(validReadingImage);
  }

  function readingPhoto(image) {
    const photo = document.createElement('img');
    photo.alt = trimmedText(image.alt);
    photo.loading = 'lazy';
    photo.decoding = 'async';
    if (Number.isInteger(image.width) && Number.isInteger(image.height) && image.width > 0 && image.height > 0) {
      photo.width = image.width;
      photo.height = image.height;
    }
    photo.src = new URL(`../${image.path}`, import.meta.url).href;
    return photo;
  }

  function readingFigure(image) {
    const figure = textElement('figure', '', 'reading-figure');
    const photo = readingPhoto(image);
    const enlarge = textElement('a', '', 'reading-image-link');
    enlarge.href = photo.src;
    enlarge.target = '_blank';
    enlarge.rel = 'noopener';
    enlarge.title = 'View larger image';
    enlarge.setAttribute('aria-label', photo.alt ? `View larger image: ${photo.alt}` : 'View larger image');
    enlarge.append(photo);
    figure.append(enlarge);
    if (photo.alt) figure.append(textElement('figcaption', photo.alt, 'reading-image-description'));
    return figure;
  }

  function readingGallery(images) {
    const gallery = document.createElement('details');
    gallery.className = 'reading-gallery';
    const label = images.length === 1 ? '1 more image' : `${images.length} more images`;
    gallery.append(textElement('summary', label));
    gallery.addEventListener('toggle', function loadImages() {
      if (!gallery.open) return;
      gallery.append(...images.map(readingFigure));
      gallery.removeEventListener('toggle', loadImages);
    });
    return gallery;
  }

  function readingYear(entry) {
    const yearValue = typeof entry.year === 'number' ? String(entry.year) : trimmedText(entry.year);
    if (!/^[1-9]\d{3}$/.test(yearValue)) return null;
    const year = textElement('time', yearValue);
    year.dateTime = yearValue;
    return year;
  }

  function readingMetadata(entry, full = false) {
    const source = trimmedText(entry.source);
    const sourceLink = readingLink(source, trimmedText(entry.sourceLabel) || 'Source Link');
    const category = categoryLabels.get(entry.category);
    const year = full ? readingYear(entry) : null;
    const original = full ? readingLink(trimmedText(entry.url), 'Original article') : null;
    const parts = [sourceLink || source, category];
    if (year) {
      const read = textElement('span', 'Read in ');
      read.append(year);
      parts.push(read);
    }
    if (original && original.href !== sourceLink?.href) parts.push(original);
    const values = parts.filter(Boolean);
    if (!values.length) return null;
    const metadata = textElement('p', '', 'reading-source');
    values.forEach((value, index) => metadata.append(index ? ' · ' : '', value));
    return metadata;
  }

  function noteUrl(entry, index) {
    const query = typeof entry.id === 'string' && noteIdPattern.test(entry.id)
      ? new URLSearchParams({ id: entry.id }) : new URLSearchParams({ index });
    return `./note/?${query}`;
  }

  function readingItem(entry, index) {
    const item = document.createElement('li');
    item.append(readingYear(entry) || document.createElement('span'));

    const article = textElement('article', '', 'reading-card');
    const content = textElement('div', '', 'reading-summary');
    const href = noteUrl(entry, index);
    const [cover] = readingImages(entry);
    if (cover) {
      const thumbnail = textElement('a', '', 'reading-cover');
      thumbnail.href = href;
      thumbnail.tabIndex = -1;
      thumbnail.setAttribute('aria-hidden', 'true');
      const photo = readingPhoto(cover);
      photo.alt = '';
      if (photo.width) thumbnail.style.width = `${photo.width / 3}px`;
      thumbnail.append(photo);
      article.append(thumbnail);
    }

    const title = publishedTitle(entry);
    const heading = document.createElement('h2');
    const titleLink = textElement('a', title);
    titleLink.href = href;
    heading.append(titleLink);
    content.append(heading);
    const metadata = readingMetadata(entry);
    if (metadata) content.append(metadata);

    const note = trimmedText(entry.note).replace(inlineImagePattern, ' ').replace(/\s+/gu, ' ').trim();
    if (note) {
      const characters = Array.from(note);
      const limit = cover ? 160 : 220;
      const excerpt = characters.length > limit ? `${characters.slice(0, limit).join('').trimEnd()}…` : note;
      content.append(textElement('p', excerpt, 'reading-excerpt'));
    }
    const more = textElement('a', 'Read more', 'reading-more');
    more.href = href;
    more.setAttribute('aria-label', `Read more about ${title}`);
    content.append(more);
    article.append(content);
    item.append(article);
    return item;
  }

  function renderEntries(entries) {
    const shown = [];
    for (const [index, entry] of entries.entries()) {
      if (!select.value || categoryOf(entry) === select.value) shown.push(readingItem(entry, index));
    }
    list.replaceChildren(...shown);
    list.hidden = shown.length === 0;
    status.hidden = shown.length > 0;
    status.textContent = shown.length > 0 ? '' : 'No reading notes yet.';
  }

  function readingNote(note, images) {
    const content = textElement('div', '', 'reading-note');
    const placed = new Set();
    const imagesByCode = new Map(images.map(image => [image.path.split('/').at(-1).slice(0, 16), image]));
    const segments = note.split(inlineImagePattern);
    for (let index = 0; index < segments.length; index += 2) {
      for (const paragraph of segments[index].split(/\r?\n[\t ]*\r?\n/)) {
        if (paragraph.trim()) content.append(textElement('p', paragraph.trim()));
      }
      const image = imagesByCode.get(segments[index + 1]);
      if (image) {
        content.append(readingFigure(image));
        placed.add(image.path);
      }
    }
    return { content, placed };
  }

  function renderDetail(entries) {
    const query = new URLSearchParams(location.search);
    const id = query.get('id');
    const index = query.get('index');
    const entry = id ? entries.find(item => item.id === id) : /^\d+$/.test(index) ? entries[Number(index)] : null;
    if (!entry) {
      status.textContent = 'This reading note could not be found.';
      return;
    }
    const title = publishedTitle(entry);
    document.querySelector('#reading-note-title').textContent = title;
    document.title = `${title} | SenseDex Lab`;
    const metadata = readingMetadata(entry, true);
    if (metadata) detail.append(metadata);
    const images = readingImages(entry);
    const { content, placed } = readingNote(trimmedText(entry.note), images);
    const [cover, ...additional] = images;
    if (cover && !placed.has(cover.path)) detail.append(readingFigure(cover));
    if (content.hasChildNodes()) detail.append(content);
    const gallery = additional.filter(image => !placed.has(image.path));
    if (gallery.length) detail.append(readingGallery(gallery));
    detail.hidden = false;
    status.hidden = true;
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
      const url = new URL('../data/reading.json', import.meta.url);
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error('Unable to load reading notes.');
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Expected a reading list.');
      const entries = data.filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry));
      if (detail) renderDetail(entries);
      else {
        prepareFilter(entries);
        renderEntries(entries);
      }
    } catch {
      status.textContent = 'Reading notes could not be loaded. Please try refreshing the page.';
    }
  }

  loadReading();
})();
