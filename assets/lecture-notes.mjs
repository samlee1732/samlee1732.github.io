const list = document.querySelector('#lecture-list');
const toolbar = document.querySelector('#lecture-toolbar');
const jump = document.querySelector('#lecture-jump');
const exportButton = document.querySelector('#lecture-export');
const originalLink = document.querySelector('#lecture-original');
const status = document.querySelector('#lecture-status');
const storageWarning = document.querySelector('#lecture-storage-warning');
const noteCount = document.querySelector('#lecture-note-count');

const deckUrl = new URL(originalLink.href);
const deckFolder = new URL('.', deckUrl);
const lecture = document.querySelector('.lecture-page');
const storagePrefix = 'sensedex:automatic-control:' + lecture.id + ':notes:v1:';
const notes = new Map();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function warnStorage() {
  storageWarning.textContent = 'This browser could not save the notes. Export the PPTX before leaving the page.';
  storageWarning.hidden = false;
}

function showStatus(message, error = false) {
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('is-error', error);
}

function updateCount() {
  const count = [...notes.values()].filter(text => text.trim()).length;
  noteCount.textContent = count === 1 ? '1 slide with notes' : count + ' slides with notes';
}

function slideEntry(title, number) {
  const id = 'slide-' + String(number).padStart(2, '0');
  const item = element('li', 'lecture-slide');
  item.id = id;
  item.tabIndex = -1;
  const titleText = element('span', '', title);
  titleText.lang = 'zh-CN';
  const heading = element('h3', '', 'Slide ' + number + ' · ');
  heading.append(titleText);

  const url = new URL('slides/' + id + '.webp', deckFolder);
  url.search = deckUrl.search;
  const preview = element('a', 'lecture-preview');
  preview.href = url.href;
  preview.target = '_blank';
  preview.rel = 'noopener';
  preview.setAttribute('aria-label', 'Open full-size preview of slide ' + number + ' in a new tab');
  const image = element('img');
  image.alt = title;
  image.lang = 'zh-CN';
  image.width = 1280;
  image.height = 720;
  image.loading = number === 1 ? 'eager' : 'lazy';
  image.decoding = 'async';
  image.src = url.href;
  preview.append(image);

  const field = element('div', 'lecture-note');
  const note = element('textarea');
  note.id = id + '-notes';
  note.rows = 4;
  note.placeholder = 'Add key points for this slide…';
  const label = element('label', '', 'Notes');
  label.htmlFor = note.id;
  label.append(element('span', 'visually-hidden', ' for slide ' + number));
  field.append(label, note);
  const key = storagePrefix + number;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) {
      note.value = saved;
      notes.set(number, saved);
    }
  } catch {
    warnStorage();
  }
  note.addEventListener('input', () => {
    const value = note.value;
    if (value) notes.set(number, value);
    else notes.delete(number);
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      warnStorage();
    }
    updateCount();
  });
  const grid = element('div', 'lecture-slide-grid');
  grid.append(preview, field);
  item.append(heading, grid);
  return item;
}

function selectFragment() {
  const id = location.hash.slice(1);
  if ([...jump.options].some(option => option.value === id)) jump.value = id;
}

async function loadSlides() {
  showStatus('Loading slides…');
  try {
    const manifestUrl = new URL('slides.json', deckFolder);
    manifestUrl.search = deckUrl.search;
    const response = await fetch(manifestUrl);
    if (!response.ok) throw new Error('Could not load the slide list.');
    const titles = await response.json();
    if (!Array.isArray(titles) || !titles.length || !titles.every(title => typeof title === 'string')) {
      throw new Error('The slide list is invalid.');
    }
    const slides = document.createDocumentFragment();
    const options = document.createDocumentFragment();
    titles.forEach((title, index) => {
      const number = index + 1;
      const slide = slideEntry(title, number);
      slides.append(slide);
      options.append(new Option(String(number).padStart(2, '0') + ' · ' + title, slide.id));
    });
    list.replaceChildren(slides);
    jump.replaceChildren(options);
    toolbar.hidden = false;
    showStatus('');
    updateCount();
    selectFragment();
    const target = document.getElementById(location.hash.slice(1));
    if (target?.classList.contains('lecture-slide')) target.scrollIntoView();
  } catch {
    showStatus('The slide previews could not be loaded. Refresh this page to try again.', true);
  }
}

function saveFile(blob, name) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function exportNotes() {
  const snapshot = Object.fromEntries([...notes].filter(([, text]) => text.trim()));
  if (!Object.keys(snapshot).length) {
    originalLink.click();
    return;
  }

  exportButton.disabled = true;
  exportButton.textContent = 'Exporting…';
  showStatus('Preparing your PPTX…');
  try {
    const [response, { exportLecturePptx }] = await Promise.all([
      fetch(originalLink.href),
      import('./lecture-pptx-export.mjs'),
    ]);
    if (!response.ok) throw new Error('Could not download the original PPTX.');
    const original = await response.arrayBuffer();
    const pptx = await exportLecturePptx(original, snapshot);
    saveFile(pptx, originalLink.download.replace(/\.pptx$/i, ' (with notes).pptx'));
    showStatus('PPTX prepared with your slide notes.');
  } catch {
    showStatus('Could not export the PPTX with notes. Try exporting again.', true);
  } finally {
    exportButton.disabled = false;
    exportButton.textContent = 'Export PPTX';
  }
}

jump.addEventListener('change', () => {
  const slide = document.getElementById(jump.value);
  if (!slide) return;
  if (location.hash !== '#' + slide.id) location.hash = slide.id;
  slide.scrollIntoView();
});
window.addEventListener('hashchange', selectFragment);
exportButton.addEventListener('click', exportNotes);
loadSlides();
