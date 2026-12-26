// ── Settings section (Admin Panel → Settings) ─────────────────────────────
// The form is built from the definitions in config/settings.json, which api/admin.php?action=settings sends
// together with the current values. A new entry in that file shows up here without changing this script.
// Uses adminFetch(), esc() and toast() from admin.js.
let settingDefs = {};   // key → its definition, with the saved `value`

async function loadSettings() {
  const box = document.getElementById('settings-groups');
  if (Object.keys(changedSettings()).length) return;   // "Refresh" must not throw away what is being typed
  try {
    const r = await adminFetch('settings');
    if (r.status !== 200) throw new Error(r.message);
    settingDefs = {};
    r.data.groups.forEach(g => g.settings.forEach(d => { settingDefs[d.key] = d; }));

    const open = [...box.querySelectorAll('details[open]')].map(d => d.id);   // keep the same groups open after a save
    box.innerHTML = r.data.groups.map(g => {
      const advanced = g.settings.filter(d => d.advanced);
      return `
      <details class="panel-card set-group" id="set-group-${esc(g.id)}">
        <summary class="panel-header"><h5>${esc(g.label)}</h5></summary>
        ${g.settings.filter(d => !d.advanced).map(settingRow).join('')}
        ${advanced.length ? `
        <details class="set-advanced" id="set-advanced-${esc(g.id)}">
          <summary>Advanced</summary>${advanced.map(settingRow).join('')}
        </details>` : ''}
      </details>`;
    }).join('');
    open.forEach(id => { const d = document.getElementById(id); if (d) d.open = true; });
    updateSettingsBar();
    showTractiveInfo(r.data.tractive);
  } catch (e) {
    console.error('settings error', e);
    box.innerHTML = '<p class="text-muted">Could not load the settings.</p>';
  }
}

// A value as it is typed in the form: lists have one item per line, pet types are "Dog, 🐶"
function settingToText(def, value) {
  if (def.type === 'list')     return value.join('\n');
  if (def.type === 'petTypes') return value.map(t => `${t.name}, ${t.icon}`).join('\n');
  return String(value);
}

// The reverse of settingToText. The server checks the result, so mistakes are sent as they are.
function textToSetting(def, text) {
  if (def.type === 'int' || def.type === 'number') return text === '' ? '' : Number(text);
  if (def.type !== 'list' && def.type !== 'petTypes') return text;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (def.type === 'list') return lines;
  return lines.map(l => {
    const comma = l.lastIndexOf(',');
    return comma < 0 ? { name: l, icon: '' } : { name: l.slice(0, comma).trim(), icon: l.slice(comma + 1).trim() };
  });
}

function settingRow(def) {
  const id    = 'set-' + esc(def.key);
  const value = esc(settingToText(def, def.value));
  const number = def.type === 'int' || def.type === 'number';
  const input =
    number               ? `<input type="number" id="${id}" class="form-control form-control-sm set-number" value="${value}" min="${def.min}" max="${def.max}" step="${def.type === 'int' ? 1 : 'any'}">`
    : def.type === 'color' ? `<input type="color" id="${id}" class="form-control form-control-color" value="${value}">`
    : (def.type === 'list' || def.type === 'petTypes')
                         ? `<textarea id="${id}" class="form-control form-control-sm" rows="${Math.min(8, def.value.length + 1)}">${value}</textarea>`
                         : `<input type="text" id="${id}" class="form-control form-control-sm" value="${value}" maxlength="${def.max}">`;
  const facts = [
    def.help,
    number ? `${def.min} to ${def.max}.` : '',
    'Default: ' + settingToText(def, def.default).replace(/\n/g, '; ')
  ].filter(Boolean).join(' ');
  return `
    <div class="set-row" data-key="${esc(def.key)}">
      <div>
        <label for="${id}">${esc(def.label)}</label>
        <div class="set-help" id="${id}-help">${esc(facts)}</div>
        <div class="set-error text-danger" role="alert"></div>
      </div>
      <div class="set-input">
        ${input}${def.unit ? `<span class="set-unit">${esc(def.unit)}</span>` : ''}
        <button type="button" class="btn btn-sm btn-slate set-reset" title="Back to the default" aria-label="Reset ${esc(def.label)} to the default">↺</button>
      </div>
    </div>`;
}

// { key: value } for every setting that differs from the saved one; null = back to the default
function changedSettings() {
  const changed = {};
  Object.values(settingDefs).forEach(def => {
    const text = document.getElementById('set-' + def.key).value.trim();
    if (text === settingToText(def, def.value)) return;
    changed[def.key] = text === settingToText(def, def.default) ? null : textToSetting(def, text);
  });
  return changed;
}

function updateSettingsBar() {
  const changed = Object.keys(changedSettings());
  document.querySelectorAll('.set-row').forEach(row => row.classList.toggle('changed', changed.includes(row.dataset.key)));
  document.getElementById('settings-bar').classList.toggle('d-none', !changed.length);
  document.getElementById('settings-count').textContent = changed.length === 1 ? '1 unsaved change' : `${changed.length} unsaved changes`;
}

function showSettingErrors(errors) {
  document.querySelectorAll('.set-row').forEach(row => {
    const message = errors[row.dataset.key] || '';
    row.querySelector('.set-error').textContent = message;
    if (message) for (let d = row.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  });
  const first = [...document.querySelectorAll('.set-error')].find(e => e.textContent);
  if (first) first.scrollIntoView({ block: 'center' });
}

async function saveSettings() {
  const btn = document.getElementById('settings-save');
  btn.disabled = true;
  try {
    const r = await adminFetch('settings', 'PATCH', null, { values: changedSettings() });
    showSettingErrors(r.errors || {});
    if (r.status !== 200) { toast(r.message || 'Could not save.', 'danger'); return; }
    toast(r.message + ' Pages that are already open use them after a reload.', 'success');
    settingDefs = {};   // saved: nothing left to protect, so the form may be rebuilt
    await loadSettings();
  } catch (e) {
    toast('Network error. Nothing was saved.', 'danger');
  } finally {
    btn.disabled = false;
  }
}

function discardSettings() {
  settingDefs = {};
  loadSettings();
}

document.getElementById('settings-groups').addEventListener('input', updateSettingsBar);
document.getElementById('settings-groups').addEventListener('click', e => {
  const reset = e.target.closest('.set-reset');
  if (!reset) return;
  const def = settingDefs[reset.closest('.set-row').dataset.key];
  document.getElementById('set-' + def.key).value = settingToText(def, def.default);
  updateSettingsBar();
});

// ── Tractive account ──────────────────────────────────────────────────────
function showTractiveInfo(info) {
  const from = { panel: 'saved here', env: 'from the .env file', none: '' }[info.source];
  document.getElementById('tr-current').textContent =
    info.source === 'none' ? 'No Tractive login is set, so live tracking is off.' : `In use: ${info.email} (${from})`;
  document.getElementById('tr-key-note').classList.toggle('d-none', info.keyReady);
  document.getElementById('tr-save').disabled = !info.keyReady;
  document.getElementById('tr-remove').classList.toggle('d-none', info.source !== 'panel');
}

async function changeTractiveLogin(method) {
  const email    = document.getElementById('tr-email').value.trim();
  const password = document.getElementById('tr-password').value;
  const adminPassword = document.getElementById('tr-admin-password').value;
  if (method === 'PUT' && (!email || !password)) return toast('Enter the Tractive email and password.', 'danger');
  if (!adminPassword) return toast('Enter your own admin password too.', 'danger');

  const btn = document.getElementById(method === 'PUT' ? 'tr-save' : 'tr-remove');
  btn.disabled = true;
  try {
    const r = await adminFetch('tractive-login', method, null, { email, password, adminPassword });
    toast(r.message || 'Could not save.', r.status === 200 ? 'success' : 'danger');
    if (r.status === 200) {
      ['tr-email', 'tr-password', 'tr-admin-password'].forEach(id => { document.getElementById(id).value = ''; });
      const now = await adminFetch('settings');
      if (now.status === 200) showTractiveInfo(now.data.tractive);
    }
  } catch (e) {
    toast('Network error. Nothing was saved.', 'danger');
  } finally {
    btn.disabled = false;
  }
}
