(() => {
  const dialog = document.getElementById('news-preview');
  if (!dialog?.showModal) return;

  for (const thumbnail of document.querySelectorAll('.news-entry .publication-media img')) {
    const media = thumbnail.closest('picture') || thumbnail;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', 'Enlarge image: ' + thumbnail.alt);
    media.before(button);
    button.append(media);

    button.addEventListener('click', () => {
      const preview = new Image();
      preview.alt = thumbnail.alt;
      preview.src = thumbnail.currentSrc || thumbnail.src;
      const figure = document.createElement('figure');
      figure.append(preview);
      if (thumbnail.dataset.caption) {
        const caption = document.createElement('figcaption');
        caption.textContent = thumbnail.dataset.caption;
        figure.append(caption);
      }
      dialog.append(figure);
      dialog.showModal();

      // Keep the thumbnail visible until the optional full-size file is ready.
      if (thumbnail.dataset.fullSrc) {
        const full = new Image();
        full.alt = thumbnail.alt;
        full.onload = () => preview.replaceWith(full);
        full.src = thumbnail.dataset.fullSrc;
      }
    });
  }

  // Clicking the photo, the backdrop or the close button dismisses the preview.
  dialog.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.querySelector('figure')?.remove());
})();
