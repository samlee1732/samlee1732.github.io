(() => {
  'use strict';

  const contents = document.querySelector('[data-page-contents]');
  if (!contents) return;

  const compact = window.matchMedia('(max-width: 960px)');
  const header = document.querySelector('.site-header');
  const summary = contents.querySelector(':scope > summary');
  const entries = Array.from(contents.querySelectorAll('a[href^="#"]'), (link) => ({
    link,
    target: document.getElementById(link.hash.slice(1)),
  })).filter(({ target }) => target);
  if (!entries.length) return;

  for (const { target } of entries) {
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  }

  let current;
  function updateCurrent() {
    const cutoff = (header?.getBoundingClientRect().bottom ?? 0) + 28 + stickyHeight;
    const remaining = document.documentElement.scrollHeight - innerHeight - scrollY;
    let entry = entries.findLast(({ target }) => target.getBoundingClientRect().top <= cutoff) ?? entries[0];
    if (remaining <= 2) {
      const fragment = entries.find(({ link }) => link.hash === location.hash);
      if (fragment && fragment.target.getBoundingClientRect().top < innerHeight
        && fragment.target.getBoundingClientRect().bottom > cutoff) {
        entry = fragment;
      } else if (scrollY > 0) {
        entry = entries.at(-1);
      }
    }
    if (current === entry) return;
    current?.link.removeAttribute('aria-current');
    current = entry;
    current.link.setAttribute('aria-current', 'location');
  }

  let stickyHeight = 0;
  function updateOffset() {
    stickyHeight = compact.matches && getComputedStyle(contents.parentElement).position === 'sticky'
      ? summary.offsetHeight : 0;
    updateCurrent();
  }

  function updateWidth() {
    contents.open = !compact.matches;
    updateOffset();
  }

  contents.addEventListener('click', (event) => {
    if (compact.matches && event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      contents.open = false;
    }
  });
  compact.addEventListener('change', updateWidth);
  window.addEventListener('scroll', updateCurrent, { passive: true });
  window.addEventListener('resize', updateOffset);
  window.addEventListener('hashchange', updateCurrent);
  updateWidth();
})();
