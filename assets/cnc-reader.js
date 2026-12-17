(() => {
  'use strict';

  const reader = document.querySelector('.cnc-reader');
  if (!reader) return;
  const contents = document.querySelector('[data-page-contents]');
  contents.lang = reader.lang;
  for (const link of contents.querySelectorAll('a')) {
    const [page, topic] = link.textContent.split('　');
    if (!topic) continue;
    const number = document.createElement('span');
    number.className = 'folio';
    number.textContent = page;
    link.replaceChildren(number, ' ' + topic);
  }

  // Follow the current sheet within the directory without scrolling the document.
  const list = contents.querySelector(':scope > ul');
  function revealCurrent() {
    if (!contents.open) return;
    const current = list.querySelector('a[aria-current="location"]');
    if (!current) return;
    const group = current.closest('.contents-group');
    if (group) group.open = true;
    const bounds = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      const heading = group?.getBoundingClientRect().top ?? item.top;
      list.scrollTop += Math.max(heading - bounds.top, item.bottom - bounds.bottom);
    }
  }
  new MutationObserver(revealCurrent).observe(list, {
    attributes: true, subtree: true, attributeFilter: ['aria-current'],
  });
  contents.addEventListener('toggle', revealCurrent);
  revealCurrent();

  // Keep the current page in view when switching from the printed layout to larger text.
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'reader-mode';
  toggle.textContent = '大字阅读';
  toggle.setAttribute('aria-controls', reader.id);
  contents.before(toggle);
  toggle.addEventListener('click', () => {
    const top = contents.querySelector('summary').getBoundingClientRect().bottom + 16;
    const slide = Array.from(reader.querySelectorAll('.slide')).find(el => el.getBoundingClientRect().bottom > top);
    const above = slide && slide.getBoundingClientRect().top < top;
    const large = reader.classList.toggle('large-text');
    toggle.textContent = large ? '原版排版' : '大字阅读';
    if (above) window.scrollBy(0, slide.getBoundingClientRect().top - top);
  });

  const dialog = document.getElementById('cnc-zoom');
  if (!dialog.showModal) return;
  const view = dialog.querySelector('.zoom-view');
  const zoom = dialog.querySelector('button[type="button"]');
  function setZoom(enlarged) {
    view.classList.toggle('enlarged', enlarged);
    zoom.setAttribute('aria-pressed', String(enlarged));
    zoom.textContent = enlarged ? '适应屏幕' : '放大';
  }
  reader.addEventListener('click', event => {
    const link = event.target.closest('.figure');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const img = new Image();
    img.src = link.href;
    img.alt = link.querySelector('img').alt;
    view.replaceChildren(img);
    setZoom(false);
    dialog.showModal();
  });
  zoom.addEventListener('click', () => setZoom(!view.classList.contains('enlarged')));
  view.addEventListener('click', event => {
    if (event.target.tagName !== 'IMG') return;
    const rect = event.target.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    zoom.click();
    view.scrollTo(view.scrollWidth * x - view.clientWidth / 2, view.scrollHeight * y - view.clientHeight / 2);
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => view.replaceChildren());
  window.addEventListener('beforeprint', () => {
    for (const image of reader.querySelectorAll('img[loading="lazy"]')) image.loading = 'eager';
  });
})();
