(() => {
  const time = document.querySelector('.course-updated time');
  if (!time) return;

  // Compare calendar dates in Shenzhen, regardless of the visitor's time zone.
  const updated = new Date(time.dateTime);
  const today = new Date(Date.now() + 8 * 3600000);
  const days = Math.floor((today - updated) / 86400000);
  if (!(days >= 0)) return;

  const months = 12 * (today.getUTCFullYear() - updated.getUTCFullYear())
    + today.getUTCMonth() - updated.getUTCMonth()
    - Number(today.getUTCDate() < updated.getUTCDate());
  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
  if (months >= 12) time.textContent = relative.format(-Math.floor(months / 12), 'year');
  else if (months > 0) time.textContent = relative.format(-months, 'month');
  else if (days >= 7) time.textContent = relative.format(-Math.floor(days / 7), 'week');
  else if (days > 1) time.textContent = relative.format(-days, 'day');
  else time.textContent = days === 1 ? 'yesterday' : 'today';
  time.setAttribute('aria-label', time.textContent + ' (' + time.dateTime + ')');
})();
