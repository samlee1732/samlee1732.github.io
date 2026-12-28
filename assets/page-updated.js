const time = document.querySelector('.page-updated time');
const dayLength = 86400000;
const shenzhenDay = timestamp => Math.floor((timestamp + 8 * 3600000) / dayLength);

export function showPageUpdate(timestamp) {
  if (!time || !Number.isFinite(timestamp)) return;
  const updated = new Date(shenzhenDay(timestamp) * dayLength);
  const today = new Date(shenzhenDay(Date.now()) * dayLength);
  const days = (today - updated) / dayLength;
  const date = updated.toISOString().slice(0, 10);
  time.dateTime = date;
  time.title = date;
  time.textContent = date;
  time.parentElement.hidden = false;
  if (days < 0 || !Intl.RelativeTimeFormat) return;

  const months = 12 * (today.getUTCFullYear() - updated.getUTCFullYear())
    + today.getUTCMonth() - updated.getUTCMonth()
    - Number(today.getUTCDate() < updated.getUTCDate());
  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
  if (months >= 12) time.textContent = relative.format(-Math.floor(months / 12), 'year');
  else if (months > 0) time.textContent = relative.format(-months, 'month');
  else if (days >= 7) time.textContent = relative.format(-Math.floor(days / 7), 'week');
  else if (days > 1) time.textContent = relative.format(-days, 'day');
  else time.textContent = days === 1 ? 'yesterday' : 'today';
  time.setAttribute('aria-label', time.textContent + ' (' + date + ')');
}

if (time?.dateTime) showPageUpdate(Date.parse(time.dateTime));
