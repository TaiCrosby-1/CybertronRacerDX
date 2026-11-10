// Admin page logic. No framework: one config object, inputs bound to it by data-path.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const k of kids) node.append(k);
  return node;
};

let config = null;
let meta = null;
let saved = '';
let previewTimer = null;
let previewSeq = 0;
let lastBlobUrl = null;

const storage = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private window: just don't remember */
    }
  },
};
let password = storage.get('dawnpatrol.password') || '';

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (password) headers.Authorization = `Bearer ${password}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

// ---- data-path binding -------------------------------------------------------
const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}
const hourName = (h) => (h === 0 || h === 24 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`);

function fillSelects() {
  for (const s of $$('select[data-hours]')) {
    const [a, b] = s.dataset.hours.split('-').map(Number);
    for (let h = a; h <= b; h++) s.append(el('option', { value: h, textContent: hourName(h) }));
  }
  for (const s of $$('select[data-range]')) {
    const [a, b] = s.dataset.range.split('-').map(Number);
    for (let v = a; v <= b; v++) s.append(el('option', { value: v, textContent: v }));
  }
  const fl = $('#frontlight');
  fl.append(el('option', { value: -1, textContent: 'leave it alone' }), el('option', { value: 0, textContent: 'off' }));
  for (let v = 2; v <= 24; v += 2) fl.append(el('option', { value: v, textContent: `level ${v}` }));
}

function readInput(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.dataset.type === 'int') return Math.round(Number(input.value));
  if (input.dataset.type === 'num') return Number(input.value);
  return input.value;
}
function writeInput(input, value) {
  if (input.type === 'checkbox') input.checked = !!value;
  else input.value = value ?? '';
}

function bindStatic() {
  for (const input of $$('[data-path]')) {
    input.addEventListener(input.tagName === 'SELECT' || input.type === 'checkbox' ? 'change' : 'input', () => {
      setPath(config, input.dataset.path, readInput(input));
      if (input.dataset.path === 'display.device') applyDevice();
      changed();
    });
  }
}
function syncStatic() {
  for (const input of $$('[data-path]')) writeInput(input, getPath(config, input.dataset.path));
  const custom = config.display.device === 'custom';
  for (const p of ['display.width', 'display.height']) $(`[data-path="${p}"]`).disabled = !custom;
}
function applyDevice() {
  const d = meta.devices[config.display.device];
  if (d) Object.assign(config.display, { width: d.width, height: d.height, pixel: d.pixel });
  syncStatic();
}

function choiceGroup(host, name, options, get, set, type = 'radio') {
  host.querySelectorAll('.choice').forEach((n) => n.remove());
  for (const [value, label] of options) {
    const input = el('input', { type, name, value });
    input.checked = get(value);
    input.addEventListener('change', () => {
      set(value, input.checked);
      changed();
    });
    host.append(el('label', { className: 'choice' }, input, el('span', { textContent: label })));
  }
}

// ---- spots ---------------------------------------------------------------------
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
const windowText = (w) => (w || []).map(([d, f]) => `${d}:${f}`).join(', ');
const parseWindow = (text) =>
  text
    .split(',')
    .map((p) => p.split(':').map((n) => Number(n.trim())))
    .filter((p) => p.length === 2 && p.every(Number.isFinite));

function field(label, input) {
  return el('label', {}, label, input);
}

function renderSpots() {
  const host = $('#spots');
  host.replaceChildren();
  config.spots.forEach((spot, i) => {
    const num = (key, props, parse = Number) => {
      const input = el('input', { type: 'number', value: spot[key], className: 'small', ...props });
      input.addEventListener('input', () => {
        const v = parse(input.value);
        if (Number.isFinite(v)) spot[key] = v;
        changed();
      });
      return input;
    };
    const name = el('input', { value: spot.name, maxLength: 24, ariaLabel: 'Spot name' });
    name.addEventListener('input', () => {
      spot.name = name.value;
      changed(false);
    });
    name.addEventListener('change', () => renderAlarmSpots());
    const btn = (text, title, fn, disabled = false) => {
      const b = el('button', { type: 'button', textContent: text, title, ariaLabel: title, disabled });
      b.addEventListener('click', fn);
      return b;
    };
    const move = (d) => () => {
      config.spots.splice(i + d, 0, config.spots.splice(i, 1)[0]);
      renderSpots();
      changed();
    };

    const facingNote = el('span', { className: 'hint', textContent: `faces ${compass(spot.facing)}` });
    const facing = num('facing', { min: 0, max: 359, step: 1 });
    facing.addEventListener('input', () => (facingNote.textContent = `faces ${compass(spot.facing)}`));

    const gainNote = el('span', { className: 'hint', textContent: `${Math.round(spot.gain * 100)}%` });
    const gain = el('input', { type: 'range', min: 0.5, max: 1.6, step: 0.05, value: spot.gain, ariaLabel: 'Size calibration' });
    gain.addEventListener('input', () => {
      spot.gain = Number(gain.value);
      gainNote.textContent = `${Math.round(spot.gain * 100)}%`;
      changed();
    });

    const tideLo = el('input', { type: 'number', className: 'small', step: 0.5, value: spot.tideBest[0] });
    const tideHi = el('input', { type: 'number', className: 'small', step: 0.5, value: spot.tideBest[1] });
    for (const [inp, idx] of [[tideLo, 0], [tideHi, 1]])
      inp.addEventListener('input', () => {
        if (Number.isFinite(Number(inp.value))) spot.tideBest[idx] = Number(inp.value);
        changed();
      });

    const text = (key, props) => {
      const input = el('input', { value: spot[key] || '', className: 'small', ...props });
      input.addEventListener('input', () => {
        spot[key] = input.value.trim();
        changed();
      });
      return input;
    };
    const win = el('input', { value: windowText(spot.window), placeholder: '200:0.6, 265:1, 300:0.5' });
    win.style.width = '100%';
    win.addEventListener('change', () => {
      spot.window = parseWindow(win.value);
      changed();
    });

    host.append(
      el(
        'div',
        { className: 'spot' },
        el('div', { className: 'head' }, i === 0 ? el('span', { className: 'badge', textContent: 'BIG PANEL' }) : '', name, btn('↑', 'Move up', move(-1), i === 0), btn('↓', 'Move down', move(1), i === config.spots.length - 1), btn('✕', 'Remove spot', () => {
          config.spots.splice(i, 1);
          renderSpots();
          renderAlarmSpots();
          changed();
        }, config.spots.length === 1)),
        el('div', { className: 'row' }, field('Size', gain), gainNote, field('Beach faces (degrees)', facing), facingNote),
        el(
          'details',
          {},
          el('summary', { textContent: 'Location, tides and swell window' }),
          el('div', { className: 'row' }, field('Latitude', num('lat', { step: 0.0001 })), field('Longitude', num('lon', { step: 0.0001 })), field('Best tide from (ft)', tideLo), field('to (ft)', tideHi)),
          el('div', { className: 'row' }, field('NOAA tide station', text('tideStation', { placeholder: '9410840', inputMode: 'numeric' })), field('NOAA buoy', text('buoy', { placeholder: '46221' }))),
          el('div', { className: 'row' }, field('Swell window (direction:strength pairs)', win)),
        ),
      ),
    );
  });
}

function renderAlarmSpots() {
  choiceGroup(
    $('#alarmSpots'),
    'alarmSpot',
    config.spots.map((s) => [s.id, s.name]),
    (id) => config.alarm.spots.includes(id),
    (id, on) => {
      config.alarm.spots = config.alarm.spots.filter((x) => x !== id);
      if (on) config.alarm.spots.push(id);
    },
    'checkbox',
  );
}

function renderChoices() {
  const layoutNames = { hero: 'Hero: one big spot', grid: 'Grid: all spots equal', glance: 'Glance: across the room' };
  choiceGroup($('#layoutChoices'), 'layout', meta.layouts.map((l) => [l, layoutNames[l] || l]), (v) => config.display.layout === v, (v) => (config.display.layout = v));
  choiceGroup($('#themeChoices'), 'theme', Object.entries(meta.themes).map(([k, v]) => [k, v.label]), (v) => config.display.theme === v, (v) => (config.display.theme = v));
  const modeNames = { auto: 'Auto: dark after sunset', light: 'Always light', dark: 'Always dark' };
  choiceGroup($('#modeChoices'), 'mode', meta.modes.map((m) => [m, modeNames[m]]), (v) => config.display.mode === v, (v) => (config.display.mode = v));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  choiceGroup(
    $('#alarmDays'),
    'alarmDay',
    days.map((d, i) => [i, d]),
    (i) => config.alarm.days.includes(i),
    (i, on) => {
      config.alarm.days = config.alarm.days.filter((x) => x !== i);
      if (on) config.alarm.days.push(i);
      config.alarm.days.sort();
    },
    'checkbox',
  );
  renderAlarmSpots();
}

// ---- preview, status, save -------------------------------------------------------
function changed(preview = true) {
  const dirty = JSON.stringify(config) !== saved;
  $('#dirty').hidden = !dirty;
  $('#save').disabled = !dirty;
  if (!preview) return schedulePreview(900);
  schedulePreview(350);
}
function schedulePreview(ms) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(refreshPreview, ms);
}

async function refreshPreview() {
  const seq = ++previewSeq;
  const q = new URLSearchParams();
  const scenario = $('#scenario').value;
  if (scenario) {
    q.set('demo', scenario);
    if ($('#at').value) q.set('at', new Date($('#at').value).toISOString());
  }
  try {
    const res = await api(`/api/preview.png?${q}`, { method: 'POST', body: config });
    if (seq !== previewSeq) return;
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.status);
    const url = URL.createObjectURL(await res.blob());
    $('#frame').src = url;
    if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
    lastBlobUrl = url;
    const warn = res.headers.get('X-Data-Warnings') || res.headers.get('X-Error');
    $('#previewNote').textContent = warn ? `Data note: ${warn}` : 'The preview shows your unsaved changes. The Kindle only changes when you save.';
  } catch (err) {
    $('#previewNote').textContent = `Preview failed: ${err.message}`;
  }
}

function ago(ts) {
  const min = Math.round((Date.now() - ts) / 60e3);
  if (min < 1) return 'just now';
  if (min < 90) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}

function renderStatus(state, store) {
  const dl = el('dl');
  const row = (k, v) => dl.append(el('dt', { textContent: k }), el('dd', { textContent: v }));
  const d = state?.device;
  row('Kindle', d ? `last checked in ${ago(d.seenAt)}` : 'has not checked in yet');
  if (d?.battery != null) row('Battery', `${d.battery}%`);
  if (d?.width) row('Screen', `${d.width} x ${d.height}`);
  if (state?.lastNotification) row('Last alert', ago(state.lastNotification.at));
  row('Settings saved in', store.persistent ? store.kind : `${store.kind} (temporary)`);
  $('#status').replaceChildren(dl);
  const notice = $('#notice');
  notice.hidden = store.persistent;
  if (!store.persistent)
    notice.textContent = 'Heads up: this server has nowhere permanent to keep settings, so changes are lost when it restarts. Add a free Upstash Redis database (or a GCS bucket on Cloud Run) as described in docs/HOSTING.md.';
}

async function load() {
  const res = await api('/api/config');
  if (res.status === 401 || res.status === 403) {
    const msg = (await res.json().catch(() => ({}))).error;
    $('#login').hidden = false;
    $('#main').hidden = true;
    if (res.status === 403 || password) $('#loginMsg').textContent = msg || 'That password did not work.';
    return;
  }
  if (!res.ok) throw new Error(`Could not load settings (${res.status})`);
  const data = await res.json();
  config = data.config;
  meta = data.meta;
  saved = JSON.stringify(config);
  $('#login').hidden = true;
  $('#main').hidden = false;

  const fill = (sel, entries) => {
    sel.replaceChildren();
    for (const [value, label] of entries) sel.append(el('option', { value, textContent: label }));
  };
  fill($('#device'), [...Object.entries(meta.devices).map(([k, v]) => [k, v.label]), ['custom', 'Custom size']]);
  fill($('#riderLevel'), Object.entries(meta.riderLevels));
  fill($('#minLevel'), meta.ratings.filter((r) => r.level > 0).map((r) => [r.key, r.label]));
  fill($('#presetSelect'), meta.presets.map((p) => [p.id, p.name]));
  const scenario = $('#scenario');
  if (scenario.options.length === 1) for (const [k, label] of Object.entries(meta.scenarios)) scenario.append(el('option', { value: k, textContent: `Demo: ${label}` }));

  const token = meta.kindleToken ? '?token=YOUR_KINDLE_TOKEN' : '';
  $('#imageUrl').textContent = `${meta.origin}/kindle.png${token}`;
  $('#baseUrl').textContent = meta.origin;

  syncStatic();
  renderChoices();
  renderSpots();
  renderStatus(data.state, data.store);
  changed();
}

async function save() {
  const button = $('#save');
  button.disabled = true;
  button.textContent = 'Saving...';
  try {
    const res = await api('/api/config', { method: 'PUT', body: config });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.status);
    config = data.config;
    saved = JSON.stringify(config);
    syncStatic();
    renderChoices();
    renderSpots();
    const notice = $('#notice');
    if (data.errors?.length) {
      notice.hidden = false;
      notice.textContent = `Saved, with fixes: ${data.errors.join('; ')}`;
    } else if (data.persistent) notice.hidden = true;
    button.textContent = 'Saved';
    setTimeout(() => (button.textContent = 'Save to frame'), 1500);
    changed();
  } catch (err) {
    button.textContent = 'Save to frame';
    button.disabled = false;
    const notice = $('#notice');
    notice.hidden = false;
    notice.textContent = `Could not save: ${err.message}`;
  }
}

// ---- wiring ----------------------------------------------------------------------
fillSelects();
bindStatic();
$('#save').addEventListener('click', save);
$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  password = $('#password').value;
  storage.set('dawnpatrol.password', password);
  load().catch((err) => ($('#loginMsg').textContent = err.message));
});
$('#scenario').addEventListener('change', () => {
  $('#atWrap').hidden = !$('#scenario').value;
  schedulePreview(0);
});
$('#at').addEventListener('change', () => schedulePreview(0));
$('#addPreset').addEventListener('click', () => {
  const preset = meta.presets.find((p) => p.id === $('#presetSelect').value);
  if (!preset || config.spots.length >= 8) return;
  const spot = structuredClone(preset);
  while (config.spots.some((s) => s.id === spot.id)) spot.id += '-2';
  config.spots.push(spot);
  renderSpots();
  renderAlarmSpots();
  changed();
});
$('#addCustom').addEventListener('click', () => {
  if (config.spots.length >= 8) return;
  const base = config.spots[0];
  config.spots.push({ id: `spot-${Date.now().toString(36)}`, name: 'NEW SPOT', lat: base.lat, lon: base.lon, facing: base.facing, gain: 1, tideBest: [1, 4.5], window: null, tideStation: base.tideStation, buoy: base.buoy });
  renderSpots();
  renderAlarmSpots();
  changed();
});
$('#testNotify').addEventListener('click', async () => {
  const out = $('#testResult');
  out.textContent = 'Sending...';
  const res = await api('/api/notify/test', { method: 'POST', body: config });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) out.textContent = data.error || 'Failed';
  else out.textContent = data.results.map((r) => `${r.channel}: ${r.ok ? 'sent' : `failed (${r.error || r.status})`}`).join(', ');
});
window.addEventListener('beforeunload', (e) => {
  if (config && JSON.stringify(config) !== saved) e.preventDefault();
});
setInterval(() => {
  if (config && !document.hidden && !$('#scenario').value) refreshPreview();
}, 5 * 60e3);

load().catch((err) => {
  $('#login').hidden = false;
  $('#loginMsg').textContent = err.message;
});
