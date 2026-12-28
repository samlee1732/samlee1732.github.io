import { showPageUpdate } from './page-updated.js?v=20261228';
import { READING_CATEGORIES } from './reading-categories.js?v=20261211-reading-categories';

(() => {
  const status = document.querySelector('#reading-status');
  const list = document.querySelector('#reading-list');
  const detail = document.querySelector('#reading-detail');
  const contents = document.querySelector('#reading-contents');
  const filter = document.querySelector('#reading-filter');
  const select = document.querySelector('#reading-category');
  const sort = document.querySelector('#reading-sort');
  const categoryLabels = new Map(READING_CATEGORIES.map(category => [category.id, category.labelEn]));
  const uncategorized = 'uncategorized';
  const noteIdPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
  const inlineImagePattern = /【图片:([a-f0-9]{16})】/g;
  const addedDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
  const tagOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  const sortOptions = [
    { mode: 'published', label: 'Published', description: 'publication year' },
    { mode: 'added', label: 'Date added', description: 'date added' },
    { mode: 'tag', label: 'Tag', description: 'tag' },
  ];
  let sortIndex = 0;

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

  function fourDigitYear(value) {
    const year = typeof value === 'number' ? String(value) : trimmedText(value).normalize('NFKC');
    return /^[1-9]\d{3}$/.test(year) ? year : '';
  }

  function publicationOf(entry) {
    let venue = trimmedText(entry.venue).normalize('NFKC').replace(/ +/g, ' ');
    let year = fourDigitYear(entry.publicationYear);
    if (!venue || !year) {
      const citation = sourcePublication(entry.source);
      if (citation && (!venue || venue.toLowerCase() === citation.venue.toLowerCase()) && (!year || year === citation.year)) {
        venue ||= citation.venue;
        year ||= citation.year;
      }
    }
    return { venue, year };
  }

  function publishedTitle(entry, { venue, year } = publicationOf(entry)) {
    const title = trimmedText(entry.title) || 'Untitled note';
    if (!/^[A-Za-z0-9][A-Za-z0-9 .&+/-]{0,39}$/.test(venue) || !/[A-Za-z]/.test(venue) || !year) return title;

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

  function yearElement(value) {
    const time = textElement('time', value);
    time.dateTime = value;
    return time;
  }

  function readingMetadata(entry, full = false) {
    const source = trimmedText(entry.source);
    const sourceLink = readingLink(source, trimmedText(entry.sourceLabel) || 'Source Link');
    const category = categoryLabels.get(entry.category);
    const year = full ? fourDigitYear(entry.year) : '';
    const original = full ? readingLink(trimmedText(entry.url), 'Original article') : null;
    const parts = [sourceLink || source, category];
    const tag = trimmedText(entry.tag);
    if (tag) parts.push(textElement('bdi', tag, 'reading-tag'));
    if (year) {
      const read = textElement('span', 'Read in ');
      read.append(yearElement(year));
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

  function readingItem({ entry, index, publication, added }, sortByAdded) {
    const item = document.createElement('li');
    if (sortByAdded && added) {
      const date = textElement('time', addedDate.format(added));
      date.dateTime = new Date(added).toISOString();
      item.append(date);
    } else if (!sortByAdded && publication.year) {
      item.append(yearElement(publication.year));
    }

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
      if (photo.width) photo.style.maxWidth = `${photo.width / 3}px`;
      thumbnail.append(photo);
      article.append(thumbnail);
    }

    const title = publishedTitle(entry, publication);
    const heading = document.createElement('h3');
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

  function byPublication(first, second) {
    return Number(second.publication.year) - Number(first.publication.year) || first.index - second.index;
  }

  function groupEntries(entries) {
    const groups = new Map(READING_CATEGORIES.map(({ id, labelEn, labelZh }) => (
      [id, { id, label: labelEn, labelZh, items: [] }]
    )));
    groups.set(uncategorized, { id: uncategorized, label: 'Uncategorized', labelZh: '未分类', items: [] });
    for (const [index, entry] of entries.entries()) {
      groups.get(categoryOf(entry)).items.push({
        entry, index, publication: publicationOf(entry), added: Date.parse(entry.createdAt) || 0,
      });
    }
    const populated = Array.from(groups.values()).filter(group => group.items.length);
    for (const { items } of populated) {
      items.sort(byPublication);
    }
    return populated;
  }

  function groupByTag(items) {
    const tags = new Map();
    for (const item of items) {
      const tag = trimmedText(item.entry.tag);
      if (!tags.has(tag)) tags.set(tag, []);
      tags.get(tag).push(item);
    }
    const sortedTags = [...tags.keys()].filter(Boolean).sort(tagOrder.compare);
    if (tags.has('')) sortedTags.push('');
    return sortedTags.map((tag, index) => ({
      id: `tag-${index + 1}`,
      label: tag || 'Untagged',
      labelZh: tag ? '' : '未标记',
      items: tags.get(tag).sort(byPublication),
    }));
  }

  function readingGroupsForSort(visible, mode) {
    if (mode === 'published' || !visible.length) return visible;

    const items = visible.flatMap(group => group.items);
    if (mode === 'tag') return groupByTag(items);

    return [{
      id: select.value || 'recently-added',
      label: select.value ? visible[0].label : 'Recently Added',
      labelZh: select.value ? visible[0].labelZh : '最近新增',
      items: items.sort((first, second) => second.added - first.added || first.index - second.index),
    }];
  }

  function renderEntries(groups) {
    const visible = groups.filter(group => !select.value || group.id === select.value);
    const { mode } = sortOptions[sortIndex];
    const sortByAdded = mode === 'added';
    const display = readingGroupsForSort(visible, mode);
    const shown = display.map(({ id, label, labelZh, items }) => {
      const section = textElement('section', '', 'reading-group');
      const heading = textElement('h2', label, 'reading-group-title');
      if (labelZh) {
        const translation = textElement('span', labelZh, 'reading-group-translation');
        translation.lang = 'zh-CN';
        heading.append(' ', translation);
      }
      heading.id = `reading-group-${id}`;
      heading.tabIndex = -1;
      section.setAttribute('aria-labelledby', heading.id);
      const notes = textElement('ol', '', 'reading-list');
      notes.setAttribute('role', 'list');
      notes.append(...items.map(item => readingItem(item, sortByAdded)));
      section.append(heading, notes);
      return section;
    });
    list.classList.toggle('reading-by-added-date', sortByAdded);
    list.replaceChildren(...shown);
    list.hidden = shown.length === 0;
    status.hidden = shown.length > 0;
    status.textContent = shown.length > 0 ? '' : 'No reading notes yet.';
  }

  function readingHeading(text) {
    const markdown = text.match(/^(#{1,3})[ \t]+(\S.*)$/u);
    if (markdown) return { level: markdown[1].length + 1, title: markdown[2] };

    // Infer only short numbered labels with an ending colon, not numbered prose.
    const numbered = text.match(/^(\d+(?:\.\d+){0,2})(?:[.．、][ \t]*|[ \t]+)[^。；：:？！!?]{1,64}[：:]$/u);
    return numbered ? { level: numbered[1].split('.').length + 1, title: text } : null;
  }

  function readingNote(note, images) {
    const content = textElement('div', '', 'reading-note');
    const placed = new Set();
    const sections = [];
    const lines = [];
    const imagesByCode = new Map(images.map(image => [image.path.split('/').at(-1).slice(0, 16), image]));
    const segments = note.split(inlineImagePattern);

    function appendParagraph() {
      if (!lines.length) return;
      content.append(textElement('p', lines.join('\n').trim()));
      lines.length = 0;
    }

    for (let index = 0; index < segments.length; index += 2) {
      for (const line of segments[index].split(/\r?\n/)) {
        const text = line.trim();
        const section = readingHeading(text);
        if (section) {
          appendParagraph();
          const heading = textElement(`h${section.level}`, section.title);
          heading.id = `reading-section-${sections.length + 1}`;
          heading.tabIndex = -1;
          content.append(heading);
          sections.push({ ...section, id: heading.id });
        } else if (text) {
          lines.push(line);
        } else {
          appendParagraph();
        }
      }
      appendParagraph();
      const image = imagesByCode.get(segments[index + 1]);
      if (image) {
        content.append(readingFigure(image));
        placed.add(image.path);
      }
    }
    return { content, placed, sections };
  }

  function renderReadingOutline(sections) {
    const outline = document.querySelector('#reading-outline');
    if (!outline || !sections.length) return;

    const outlineList = outline.querySelector('#reading-outline-list');
    const details = outline.querySelector('details');
    const ancestors = [];
    for (const { id, level, title } of sections) {
      while (ancestors.length && ancestors.at(-1).level >= level) ancestors.pop();
      const parent = ancestors.at(-1);
      if (parent && !parent.children) {
        parent.children = document.createElement('ul');
        parent.item.append(parent.children);
      }

      const item = document.createElement('li');
      const link = textElement('a', title);
      link.href = `#${id}`;
      item.append(link);
      (parent?.children ?? outlineList).append(item);
      ancestors.push({ item, level });
    }

    const desktop = window.matchMedia('(min-width: 961px)');
    details.open = desktop.matches;
    details.addEventListener('click', event => {
      if (!desktop.matches && event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        details.open = false;
      }
    });
    outline.hidden = false;
  }

  function readingPdf(entry, title) {
    const original = readingLink(trimmedText(entry.url), '在新标签页打开');
    if (!original) return null;

    const pdf = new URL(original.href);
    if (pdf.username || pdf.password) return null;
    if (pdf.origin === 'https://arxiv.org' && /^\/(?:abs|pdf)\/\d{4}\.\d{4,5}(?:v\d+)?(?:\.pdf)?$/.test(pdf.pathname)) {
      pdf.pathname = pdf.pathname.replace(/^\/abs\//, '/pdf/').replace(/\.pdf$/, '');
      pdf.search = '';
      pdf.hash = '';
    } else if (pdf.origin !== location.origin || !/\.pdf$/i.test(pdf.pathname)) {
      return null;
    }

    const viewer = new URL('./pdfjs/web/viewer.html', import.meta.url);
    viewer.searchParams.set('file', pdf.href);
    const pageMode = matchMedia('(min-width: 961px)').matches ? 'bookmarks' : 'none';
    viewer.hash = `zoom=auto&pagemode=${pageMode}`;
    original.href = pdf.href;
    original.target = '_blank';
    original.rel = 'noopener noreferrer';

    const section = textElement('section', '', 'paper-section reading-pdf');
    section.id = 'reading-pdf';
    section.tabIndex = -1;
    section.setAttribute('aria-labelledby', 'reading-pdf-heading');
    const heading = textElement('h2', '原文 PDF');
    heading.id = 'reading-pdf-heading';
    const header = textElement('div', '', 'paper-section-heading');
    header.lang = 'zh-CN';
    const links = textElement('div', '', 'reading-pdf-links');
    links.append(original);
    const translated = readingLink(trimmedText(entry.pdf_link), 'pdf_link');
    if (translated) {
      translated.title = '在 GitHub 查看汉化 PDF';
      translated.target = '_blank';
      translated.rel = 'noopener noreferrer';
      links.append(translated);
    }
    header.append(heading, links);

    const frame = textElement('iframe', '', 'paper-pdf-viewer');
    frame.title = `PDF: ${title}`;
    frame.loading = 'lazy';
    frame.src = viewer.href;
    section.append(header, frame);
    return section;
  }

  function lastEdit(entry) {
    return Date.parse(entry.updatedAt) || Date.parse(entry.createdAt);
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
    const { content, placed, sections } = readingNote(trimmedText(entry.note), images);
    const [cover, ...additional] = images;
    if (cover && !placed.has(cover.path)) detail.append(readingFigure(cover));
    if (content.hasChildNodes()) detail.append(content);
    const gallery = additional.filter(image => !placed.has(image.path));
    if (gallery.length) detail.append(readingGallery(gallery));
    const pdf = readingPdf(entry, title);
    if (pdf) {
      detail.append(pdf);
      sections.push({ id: pdf.id, title: '原文 PDF', level: 2 });
    }
    detail.hidden = false;
    status.hidden = true;
    renderReadingOutline(sections);
    showPageUpdate(lastEdit(entry));
    const section = sections.find(({ id }) => location.hash === `#${id}`);
    if (section) document.getElementById(section.id).scrollIntoView();
  }

  function prepareGroupNavigation(groups) {
    if (!groups.length || (groups.length === 1 && groups[0].id === uncategorized)) return;
    const desktop = window.matchMedia('(min-width: 961px)');
    const directory = contents.querySelector('details');
    const links = contents.querySelector('ul');
    for (const { id, label } of groups) {
      select.add(new Option(label, id));
      const item = document.createElement('li');
      const link = textElement('a', label);
      link.href = `#reading-group-${id}`;
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (!desktop.matches) directory.open = false;
        if (sortOptions[sortIndex].mode !== 'published') {
          event.preventDefault();
          select.value = id;
          renderEntries(groups);
          list.querySelector('.reading-group-title')?.focus();
        } else if (select.value && select.value !== id) {
          select.value = '';
          renderEntries(groups);
        }
      });
      item.append(link);
      links.append(item);
    }
    directory.open = desktop.matches;
    desktop.addEventListener('change', () => { directory.open = desktop.matches; });
    contents.hidden = false;
    select.closest('#reading-category-filter')?.removeAttribute('hidden');
    filter.hidden = false;
    select.addEventListener('change', () => renderEntries(groups));
  }

  function prepareSort(groups) {
    if (!sort) return;
    filter.hidden = groups.length === 0;
    sort.addEventListener('click', () => {
      sortIndex = (sortIndex + 1) % sortOptions.length;
      const label = `Sort: ${sortOptions[sortIndex].label}`;
      const next = sortOptions[(sortIndex + 1) % sortOptions.length].description;
      sort.textContent = label;
      sort.setAttribute('aria-label', `${label}. Switch to ${next}`);
      renderEntries(groups);
    });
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
        const groups = groupEntries(entries);
        showPageUpdate(Math.max(...entries.map(lastEdit).filter(Number.isFinite)));
        prepareGroupNavigation(groups);
        prepareSort(groups);
        renderEntries(groups);
        const target = document.getElementById(location.hash.slice(1));
        if (target?.classList.contains('reading-group-title')) target.scrollIntoView();
      }
    } catch {
      status.textContent = 'Reading notes could not be loaded. Please try refreshing the page.';
    }
  }

  loadReading();
})();
