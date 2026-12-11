const storageKey = 'sensedex.motor-purchase.presets.v1';
const fieldNames = ['massKg', 'thighCm', 'shinCm', 'structure', 'jumpCm', 'speedMps'];
const positiveFields = new Set(['massKg', 'thighCm', 'shinCm']);

function validValues(values, fields) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return false;

  return fieldNames.every(name => {
    const value = values[name];
    if (name === 'structure') return value === 'serial' || value === 'five-bar';
    if (!Number.isFinite(value) || value < 0 || (positiveFields.has(name) && value === 0)) return false;
    const { min, max } = fields[name];
    return (!min || value >= Number(min)) && (!max || value <= Number(max));
  });
}

function readPresets(fields) {
  const stored = localStorage.getItem(storageKey);
  let entries;
  try {
    entries = JSON.parse(stored);
  } catch {
    entries = null;
  }
  const presets = new Map();
  if (!Array.isArray(entries)) return presets;

  for (const entry of entries) {
    const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (name && name.length <= 60 && validValues(entry.values, fields)) {
      presets.set(name, entry.values);
    }
  }
  return presets;
}

function nextPresetName(presets) {
  let number = 1;
  while (presets.has(`方案 ${number}`)) number += 1;
  return `方案 ${number}`;
}

export function initializeMotorPresets(form, onLoad) {
  const nameInput = form.querySelector('[data-purchase-preset-name]');
  const list = form.querySelector('[data-purchase-preset-list]');
  const save = form.querySelector('[data-purchase-preset-save]');
  const status = form.querySelector('[data-purchase-preset-status]');
  const fields = Object.fromEntries(fieldNames.map(name => [name, form.elements.namedItem(name)]));
  if (!nameInput || !list || !save || !status || !fieldNames.every(name => fields[name])) return;

  const placeholder = list.querySelector('option[value=""]')?.textContent || '选择已保存的方案';

  function showPresets(presets, selected = list.value) {
    list.replaceChildren(new Option(placeholder, ''), ...Array.from(presets.keys(), name => new Option(name, name)));
    list.value = presets.has(selected) ? selected : '';
    list.disabled = presets.size === 0;
  }

  function refresh() {
    try {
      showPresets(readPresets(fields));
    } catch {
      status.textContent = '当前浏览器无法读取已保存的方案。';
    }
  }

  save.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(fieldNames.map(name => {
      const input = fields[name].value;
      return [name, name === 'structure' ? input : input === '' ? NaN : Number(input)];
    }));
    if (!validValues(values, fields)) {
      status.textContent = '请检查参数。整机重量和杆长需大于零。';
      return;
    }

    try {
      const presets = readPresets(fields);
      const name = nameInput.value.trim() || nextPresetName(presets);
      if (name.length > 60) {
        status.textContent = '方案名称最多可填写 60 个字符。';
        return;
      }
      const updated = presets.has(name);
      presets.set(name, values);
      localStorage.setItem(storageKey, JSON.stringify(Array.from(presets, ([name, values]) => ({ name, values }))));
      showPresets(presets, name);
      status.textContent = `已${updated ? '更新' : '保存'}方案「${name}」。`;
    } catch {
      status.textContent = '当前浏览器无法保存方案。';
    }
  });

  list.addEventListener('change', () => {
    const name = list.value;
    if (!name) return;
    let values;
    try {
      values = readPresets(fields).get(name);
    } catch {
      list.value = '';
      status.textContent = '当前浏览器无法读取方案。';
      return;
    }
    if (!values) {
      refresh();
      status.textContent = '这套方案已无法读取。';
      return;
    }

    for (const field of fieldNames) fields[field].value = String(values[field]);
    nameInput.value = name;
    status.textContent = `已调出方案「${name}」。`;
    onLoad();
  });

  form.addEventListener('input', event => {
    if (fields[event.target.name] === event.target) list.value = '';
  });

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) refresh();
  });
  refresh();
}
