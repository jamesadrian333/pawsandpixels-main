const ADMIN_BASE = window.location.origin + '/pawsandpixels/api/admin.php';

// ── Gate ──────────────────────────────────────────────────────────────────
async function checkGate() {
  const email = document.getElementById('gate-email').value.trim();
  const pw  = document.getElementById('gate-password').value.trim();
  const err = document.getElementById('gate-error');
  const btn = document.getElementById('gate-btn');
  if (!email || !pw) return;
  err.style.display = 'none';
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Verifying...';

  try {
    const res = await fetch(ADMIN_BASE + '?action=login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pw })
    });
    const data = await res.json();
    if (data.status === 200) {
      localStorage.setItem('adminToken',   data.token);
      localStorage.setItem('adminExpires', data.expires);
      localStorage.setItem('adminName',    data.name);
      openPanel();
    } else {
      err.textContent = data.message || 'Could not log in.';
      err.style.display = 'block';
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-unlock-fill"></i> Enter Admin Panel';
    }
  } catch(e) {
    alert('Server error. Is XAMPP running?');
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-unlock-fill"></i> Enter Admin Panel';
  }
}

function getAdminToken() { return localStorage.getItem('adminToken') || ''; }

function openPanel() {
  document.getElementById('admin-gate').style.display = 'none';
  document.getElementById('admin-app').style.display  = 'flex';
  document.getElementById('admin-name').textContent = localStorage.getItem('adminName') || 'Administrator';
  loadAll();
}

// Signs out of the admin panel only (a user logged in on this browser stays logged in)
function adminLogout() {
  // End the login on the server too; keepalive lets it finish while the page changes
  fetch(ADMIN_BASE + '?action=logout', { method: 'POST', keepalive: true, headers: { 'X-Admin-Token': getAdminToken() } }).catch(() => {});
  localStorage.removeItem('adminToken');
  localStorage.removeItem('adminExpires');
  localStorage.removeItem('adminName');
  window.location.href = 'admin.php';   // back to the admin login
}

// Check stored token on load
(function() {
  const token   = localStorage.getItem('adminToken');
  const expires = localStorage.getItem('adminExpires');
  if (token && expires && new Date(expires) > new Date()) { openPanel(); }
})();

// ── Section switching ─────────────────────────────────────────────────────
function showSection(name, el) {
  document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
  document.querySelectorAll('.mobile-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('section-' + name).classList.add('active');
  if (el) el.classList.add('active');
  const sideEl = document.getElementById('nav-' + name);
  if (sideEl) sideEl.classList.add('active');
}

// ── Admin API helper ──────────────────────────────────────────────────────
async function adminFetch(action, method = 'GET', id = null, body = null) {
  let url = `${ADMIN_BASE}?action=${action}`;
  if (id) url += `&id=${id}`;
  const opts = {
    method,
    headers: { 'X-Admin-Token': getAdminToken(), 'Content-Type': 'application/json' }
  };
  if (body) opts.body = JSON.stringify(body);
  const data = await (await fetch(url, opts)).json();
  // Login expired or ended elsewhere: back to the login form (not for a wrong password, which is also a 401)
  if (data.code === 'session' && getAdminToken()) adminLogout();
  // Every change is logged on the server, so refresh the activity list
  if (method !== 'GET' && data.status === 200) loadActivity();
  return data;
}

// ── Load all data ─────────────────────────────────────────────────────────
async function loadAll() {
  loadStats();
  loadUsers();
  loadPets();
  loadGeofences();
  loadAlertLogs();
  loadActivity();
  loadSettings();   // settings.js
  loadSystem();
}

// ── Alert logs ────────────────────────────────────────────────────────
async function loadAlertLogs() {
  const tbody = document.getElementById('alert-logs-tbody');
  try {
    const r = await adminFetch('alert-logs');
    if (r.status !== 200) throw new Error(r.message);
    document.getElementById('alert-logs-count').textContent = r.total;
    const note = document.getElementById('alert-logs-note');
    note.textContent = `Showing the newest ${r.data.length} of ${r.total} alerts.`;
    note.classList.toggle('d-none', r.total <= r.data.length);
    if (!r.data.length) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="6">No alerts saved yet</td></tr>';
      return;
    }
    const types = {
      exit:     ['badge-inactive', 'Exit'],
      entry:    ['badge-active',   'Entry'],
      weak:     ['badge-warn',     'Weak signal'],
      restored: ['badge-active',   'Signal back'],
      vaccine:  ['badge-warn',     'Vaccine due'],
      qr:       ['badge-warn',     'QR scan']
    };
    tbody.innerHTML = r.data.map(a => {
      const [badge, label] = types[a.alertType] || ['badge-warn', a.alertType];
      const when = new Date(String(a.createdAt).replace(' ', 'T').slice(0, 19)).toLocaleString();
      const details = a.geofenceName || a.detail;
      return `
      <tr data-search="${esc([when, label, a.petName, details, a.ownerName].join(' ').toLowerCase())}">
        <td style="white-space:nowrap">${esc(when)}</td>
        <td style="white-space:nowrap"><span class="${badge}">${esc(label)}</span></td>
        <td>${esc(a.petName || '—')}</td>
        <td>${esc(details || '—')}</td>
        <td>${esc(a.ownerName || '—')}</td>
        <td style="white-space:nowrap;font-size:.8rem">${a.latitude === null ? '—' : `${Number(a.latitude).toFixed(5)}, ${Number(a.longitude).toFixed(5)}`}</td>
      </tr>`;
    }).join('');
  } catch (e) {
    console.error('alert logs error', e);
    tbody.innerHTML = '<tr class="empty-row"><td colspan="6">Could not load the alert logs</td></tr>';
  }
}

// ── Admin activity ────────────────────────────────────────────────────
async function loadActivity() {
  const tbody = document.getElementById('activity-tbody');
  try {
    const r = await adminFetch('activity');
    if (r.status !== 200) throw new Error(r.message);
    const actions = {
      'login':                ['badge-active',   'Logged in'],
      'user-activated':       ['badge-active',   'Activated user'],
      'user-deactivated':     ['badge-warn',     'Deactivated user'],
      'user-deleted':         ['badge-inactive', 'Deleted user'],
      'password-reset':       ['badge-warn',     'Reset user password'],
      'pet-deleted':          ['badge-inactive', 'Deleted pet'],
      'geofence-deleted':     ['badge-inactive', 'Deleted geofence'],
      'own-password-changed': ['badge-warn',     'Changed own password'],
      'setting-changed':      ['badge-warn',     'Changed setting'],
      'tractive-login-changed': ['badge-warn',   'Changed Tractive login']
    };
    tbody.innerHTML = r.data.map(a => {
      const [badge, label] = actions[a.action] || ['badge-warn', a.action];
      const when = new Date(a.at * 1000).toLocaleString();
      return `
      <tr data-search="${esc([when, a.adminName, label, a.detail].join(' ').toLowerCase())}">
        <td style="white-space:nowrap">${esc(when)}</td>
        <td>${esc(a.adminName)}</td>
        <td style="white-space:nowrap"><span class="${badge}">${esc(label)}</span></td>
        <td>${esc(a.detail || '—')}</td>
      </tr>`;
    }).join('') || '<tr class="empty-row"><td colspan="4">No activity yet</td></tr>';
  } catch (e) {
    console.error('activity error', e);
    tbody.innerHTML = '<tr class="empty-row"><td colspan="4">Could not load the activity log</td></tr>';
  }
}

// ── Geofences ────────────────────────────────────────────────────────
async function loadGeofences() {
  try {
    const r = await adminFetch('geofences');
    if (r.status !== 200) return;
    const gfs = r.data;
    document.getElementById('geofences-count').textContent = gfs.length;
    if (!gfs.length) {
      document.getElementById('geofences-tbody').innerHTML =
        '<tr class="empty-row"><td colspan="9">No geofences found</td></tr>';
      return;
    }
    document.getElementById('geofences-tbody').innerHTML = gfs.map(g => `
      <tr class="user-row" data-gid="${g.id}"
          data-search="${esc((g.name+' '+(g.petName||'')+' '+(g.ownerName||'')).toLowerCase())}">
        <td><code>#${g.id}</code></td>
        <td><strong>${esc(g.name)}</strong></td>
        <td>
          <span class="gf-shape-${g.shape}"></span>
          ${g.shape === 'circle'
            ? `Circle &nbsp;<small class="text-muted">${g.radius ? Math.round(g.radius)+'m' : ''}</small>`
            : 'Polygon'}
        </td>
        <td>${petTypeIcon(g.petType)} ${esc(g.petName||'—')}</td>
        <td>${esc(g.ownerName||'—')}
          <small class="text-muted d-block" style="font-size:.75rem">${esc(g.email||'')}</small></td>
        <td>
          ${g.alertOnExit  ? '<span class="badge-inactive" style="font-size:.7rem">Exit</span> '  : ''}
          ${g.alertOnEntry ? '<span class="badge-active"   style="font-size:.7rem">Entry</span>' : ''}
          ${!g.alertOnExit && !g.alertOnEntry ? '—' : ''}
        </td>
        <td><span class="${g.isActive?'badge-active':'badge-inactive'}">${g.isActive?'Active':'Inactive'}</span></td>
        <td style="font-size:.8rem;color:var(--muted)">${fmtDate(g.createdAt)}</td>
        <td>
          <button class="btn btn-sm btn-outline-danger"
                  data-name="${esc(g.name)}" onclick="event.stopPropagation();deleteAdminGeofence(${g.id},this.dataset.name)">
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>`).join('');

    document.querySelectorAll('#geofences-tbody .user-row').forEach(row => {
      row.addEventListener('click', () => openGeofenceModal(parseInt(row.dataset.gid)));
    });
  } catch(e) { console.error('geofences error', e); }
}

let _gfModal  = null;
let _gfMapInst = null;

async function openGeofenceModal(id) {
  document.getElementById('gf-body').innerHTML =
    '<div class="text-center py-4"><div class="spinner-border text-success" role="status"></div></div>';
  document.getElementById('gf-footer').style.display = 'none';
  if (!_gfModal) _gfModal = new bootstrap.Modal(document.getElementById('geofenceModal'));
  _gfModal.show();

  try {
    // Fetch all geofences and find this one (avoids a separate endpoint)
    const r = await adminFetch('geofences');
    if (r.status !== 200) { document.getElementById('gf-body').innerHTML = '<p class="text-danger p-3">Failed to load.</p>'; return; }
    const g = r.data.find(x => x.id === id);
    if (!g) { document.getElementById('gf-body').innerHTML = '<p class="text-danger p-3">Geofence not found.</p>'; return; }


    document.getElementById('geofenceModalLabel').textContent = g.name;
    document.getElementById('gf-subtitle').textContent =
      `${g.shape === 'circle' ? 'Circle' : 'Polygon'}, ${esc(g.petName||'')}, #${g.id}`;

    // Determine map center
    let center, zoom = 15;
    if (g.shape === 'circle') {
      center = [parseFloat(g.centerLat), parseFloat(g.centerLng)];
    } else if (g.coordinates && g.coordinates.length) {
      const lats = g.coordinates.map(c => c.lat);
      const lngs = g.coordinates.map(c => c.lng);
      center = [(Math.min(...lats)+Math.max(...lats))/2, (Math.min(...lngs)+Math.max(...lngs))/2];
    } else {
      center = [APP_CONFIG.mapLat, APP_CONFIG.mapLng];
    }

    document.getElementById('gf-body').innerHTML = `
      <div id="gf-mini-map" class="gf-mini-map"></div>
      <div class="row g-3">
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Zone Name</div><div class="ud-value">${esc(g.name)}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Shape</div>
          <div class="ud-value"><span class="gf-shape-${g.shape}"></span> ${g.shape === 'circle' ? 'Circle &mdash; '+Math.round(g.radius||0)+'m radius' : 'Polygon'}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Pet</div>
          <div class="ud-value">${petTypeIcon(g.petType)} ${esc(g.petName||'—')}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Owner</div>
          <div class="ud-value">${esc(g.ownerName||'—')}
            <small class="text-muted d-block">${esc(g.email||'')}</small></div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Status</div>
          <div class="ud-value"><span class="${g.isActive?'badge-active':'badge-inactive'}">${g.isActive?'Active':'Inactive'}</span></div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Alerts</div>
          <div class="ud-value">
            ${g.alertOnExit  ? '<span class="badge-inactive" style="font-size:.75rem">On Exit</span> '  : ''}
            ${g.alertOnEntry ? '<span class="badge-active"   style="font-size:.75rem">On Entry</span>' : ''}
            ${!g.alertOnExit && !g.alertOnEntry ? 'None' : ''}
          </div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Created</div><div class="ud-value">${fmtDate(g.createdAt)}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Zone ID</div><div class="ud-value"><code>#${g.id}</code></div></div></div>
      </div>`;

    // Render Leaflet mini-map after DOM update
    requestAnimationFrame(() => {
      if (_gfMapInst) { _gfMapInst.remove(); _gfMapInst = null; }
      const mapEl = document.getElementById('gf-mini-map');
      if (!mapEl) return;
      const m = L.map('gf-mini-map', { zoomControl:true, scrollWheelZoom:false }).setView(center, zoom);
      L.tileLayer(APP_CONFIG.mapTiles, {
        attribution: APP_CONFIG.mapCredit
      }).addTo(m);

      if (g.shape === 'circle') {
        const c = L.circle(center, { radius: g.radius||100, color:'#28a745', fillOpacity:.2 }).addTo(m);
        m.fitBounds(c.getBounds(), { padding:[20,20] });
      } else if (g.coordinates && g.coordinates.length) {
        const poly = L.polygon(g.coordinates.map(c => [c.lat, c.lng]),
                               { color:'#6f42c1', fillOpacity:.2 }).addTo(m);
        m.fitBounds(poly.getBounds(), { padding:[20,20] });
      }
      _gfMapInst = m;
      setTimeout(() => m.invalidateSize(), 100);
    });

    // Footer
    document.getElementById('gf-delete-wrap').innerHTML =
      `<button class="btn btn-sm btn-outline-danger"
               data-name="${esc(g.name)}" onclick="deleteAdminGeofence(${g.id},this.dataset.name)">
        <i class="bi bi-trash"></i> Delete
      </button>`;
    document.getElementById('gf-footer').style.display = '';
  } catch(e) {
    document.getElementById('gf-body').innerHTML = '<p class="text-danger p-3">Network error.</p>';
  }
}

async function deleteAdminGeofence(id, name) {
  if (!confirm(`Delete geofence "${name}"? This cannot be undone.`)) return;
  try {
    const r = await adminFetch('delete-geofence', 'DELETE', id);
    if (r.status === 200) {
      toast(r.message, 'success');
      _gfModal?.hide();
      loadGeofences();
      loadStats();
    } else {
      toast(r.message || 'Error', 'danger');
    }
  } catch(e) { toast('Network error', 'danger'); }
}

// ── Stats ─────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const r = await adminFetch('stats');
    if (r.status !== 200) return;
    const d = r.data;
    document.getElementById('stat-grid').innerHTML = `
      ${statCard('purple','bi-people-fill', d.totalUsers, 'Total Users')}
      ${statCard('green', 'bi-person-check-fill', d.activeUsers, 'Active Users')}
      ${statCard('purple','bi-heart-fill', d.totalPets, 'Total Pets')}
      ${statCard('green', 'bi-patch-check-fill', d.activePets, 'Active Pets')}
      ${statCard('orange','bi-geo-alt-fill', d.totalGeofences, 'Geofences')}
      ${statCard('red',   'bi-bell-fill', d.unreadAlerts, 'Unread Alerts')}
    `;
  } catch(e) { console.error('stats error', e); }
}

function statCard(color, icon, value, label) {
  return `<div class="stat-card">
    <div class="stat-icon ${color}"><i class="bi ${icon}"></i></div>
    <div><div class="stat-value">${value ?? '—'}</div><div class="stat-label">${label}</div></div>
  </div>`;
}

// ── Users ─────────────────────────────────────────────────────────────────
async function loadUsers() {
  try {
    const r = await adminFetch('users');
    if (r.status !== 200) return;
    const users = r.data;
    document.getElementById('users-count').textContent = users.length;
    if (!users.length) {
      document.getElementById('users-tbody').innerHTML = '<tr class="empty-row"><td colspan="8">No users found</td></tr>';
      return;
    }
    document.getElementById('users-tbody').innerHTML = users.map(u => `
      <tr class="user-row" data-uid="${u.id}"
          data-search="${esc((u.firstName+' '+u.lastName+' '+u.email).toLowerCase())}">
        <td><code>#${u.id}</code></td>
        <td><strong>${esc(u.firstName)} ${esc(u.lastName)}</strong></td>
        <td>${esc(u.email)}</td>
        <td>${esc(u.phone||'—')}</td>
        <td><span class="badge bg-primary rounded-pill">${u.petCount}</span></td>
        <td><span class="${u.isActive?'badge-active':'badge-inactive'}">${u.isActive?'Active':'Inactive'}</span></td>
        <td style="font-size:.8rem;color:var(--muted)">${fmtDate(u.createdAt)}</td>
        <td>
          <button class="btn btn-sm ${u.isActive?'btn-outline-warning':'btn-outline-success'}"
                  onclick="event.stopPropagation();toggleUser(${u.id},this)" title="${u.isActive?'Deactivate':'Activate'}">
            <i class="bi ${u.isActive?'bi-person-slash':'bi-person-check'}"></i>
          </button>
          <button class="btn btn-sm btn-outline-danger ms-1"
                  onclick="event.stopPropagation();askDeleteUser(${u.id},this)" title="Delete">
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>`).join('');

    // Bind row click → detail modal
    document.querySelectorAll('.user-row').forEach(row => {
      row.addEventListener('click', () => openUserModal(row.dataset.uid));
    });
  } catch(e) { console.error('users error', e); }
}

// ── User detail modal ────────────────────────────────────────────────────────
const _userModal = new bootstrap.Modal(document.getElementById('userModal'));

async function openUserModal(id) {
  document.getElementById('ud-body').innerHTML =
    '<div class="text-center py-4"><div class="spinner-border text-primary" role="status"></div></div>';
  document.getElementById('ud-footer').style.display = 'none';
  _userModal.show();

  try {
    const r = await adminFetch('user-detail', 'GET', id);
    if (r.status !== 200) { document.getElementById('ud-body').innerHTML = '<p class="text-danger p-3">Failed to load user.</p>'; return; }
    const { user, pets } = r.data;

    // Header
    const initials = ((user.firstName||'')[0]||(user.lastName||'')[0]||'?').toUpperCase();
    document.getElementById('ud-avatar').textContent = initials;
    document.getElementById('userModalLabel').textContent = `${esc(user.firstName)} ${esc(user.lastName)}`;
    document.getElementById('ud-joined').textContent = `Joined ${fmtDate(user.createdAt)}`;

    // Body
    document.getElementById('ud-body').innerHTML = `
      <div class="row g-3 mb-4">
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">Full Name</div>
            <div class="ud-value">${esc(user.firstName)} ${esc(user.lastName)}</div></div>
        </div>
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">Email</div>
            <div class="ud-value">${esc(user.email)}</div></div>
        </div>
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">Phone</div>
            <div class="ud-value">${esc(user.phone||'—')}</div></div>
        </div>
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">Account Status</div>
            <div class="ud-value"><span class="${user.isActive?'badge-active':'badge-inactive'}">${user.isActive?'Active':'Inactive'}</span></div></div>
        </div>
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">Member Since</div>
            <div class="ud-value">${fmtDate(user.createdAt)}</div></div>
        </div>
        <div class="col-sm-6">
          <div class="ud-field"><div class="ud-label">User ID</div>
            <div class="ud-value"><code>#${user.id}</code></div></div>
        </div>
      </div>
      <hr>
      <h6 class="fw-700 mb-3">Pets <span class="badge bg-secondary ms-1">${pets.length}</span></h6>
      ${pets.length === 0
        ? '<div class="ud-no-pets">This user has no pets registered.</div>'
        : pets.map(p => `
          <div class="ud-pet-card mb-2">
            <div class="ud-pet-icon">${petTypeIcon(p.type)}</div>
            <div class="flex-grow-1">
              <div class="ud-pet-name">${esc(p.name)}</div>
              <div class="ud-pet-meta">${esc(p.type||'')}${p.breed?', '+esc(p.breed):''}
                ${p.trackerId?', <code>'+esc(p.trackerId)+'</code>':''}
              </div>
            </div>
            <span class="${p.isActive?'badge-active':'badge-inactive'}">${p.isActive?'Active':'Inactive'}</span>
          </div>`).join('')
      }`;

    // Footer
    document.getElementById('ud-toggle-wrap').innerHTML = `
      <button class="btn btn-sm ${user.isActive?'btn-outline-warning':'btn-outline-success'}"
              onclick="toggleUserFromModal(${user.id},this)">
        <i class="bi ${user.isActive?'bi-person-slash':'bi-person-check'}"></i>
        ${user.isActive?'Deactivate':'Activate'} User
      </button>`;
    document.getElementById('ud-footer').style.display = '';
  } catch(e) {
    document.getElementById('ud-body').innerHTML = '<p class="text-danger p-3">Network error.</p>';
  }
}

async function toggleUserFromModal(id, btn) {
  btn.disabled = true;
  try {
    const r = await adminFetch('users', 'PATCH', id);
    if (r.status === 200) { toast(r.message, 'success'); _userModal.hide(); loadUsers(); }
    else { toast(r.message||'Error','danger'); btn.disabled = false; }
  } catch(e) { toast('Network error','danger'); btn.disabled = false; }
}

async function toggleUser(id, btn) {
  btn.disabled = true;
  try {
    const r = await adminFetch('users', 'PATCH', id);
    if (r.status === 200) { toast(r.message, 'success'); loadUsers(); }
    else                  { toast(r.message||'Error', 'danger'); btn.disabled = false; }
  } catch(e) { toast('Network error','danger'); btn.disabled = false; }
}

// ── Delete user (confirm → admin password) ────────────────────────────────
const _delUserConfirmModal = new bootstrap.Modal(document.getElementById('delUserConfirmModal'));
const _delUserPwModal      = new bootstrap.Modal(document.getElementById('delUserPwModal'));
let _delUserId = null;

function askDeleteUser(id, btn) {
  _delUserId = id;
  const name = btn.closest('tr').querySelector('strong').textContent;
  document.querySelectorAll('.du-name').forEach(el => el.textContent = name);
  _delUserConfirmModal.show();
}

function confirmDeleteUser() {
  _delUserConfirmModal.hide();
  document.getElementById('du-password').value = '';
  document.getElementById('du-error').style.display = 'none';
  document.getElementById('du-submit').disabled = false;
  _delUserPwModal.show();
}
document.getElementById('delUserPwModal').addEventListener('shown.bs.modal', () => {
  document.getElementById('du-password').focus();
});

async function submitDeleteUser() {
  const pw    = document.getElementById('du-password').value.trim();
  const errEl = document.getElementById('du-error');
  const btn   = document.getElementById('du-submit');

  if (!pw) { errEl.textContent = 'Enter your password.'; errEl.style.display = ''; return; }
  errEl.style.display = 'none';
  btn.disabled = true;

  try {
    const r = await adminFetch('delete-user', 'DELETE', _delUserId, { password: pw });
    if (r.status === 200) {
      toast(r.message, 'success');
      _delUserPwModal.hide();
      loadUsers(); loadStats(); loadPets(); loadGeofences();
    } else {
      errEl.textContent = r.message || 'Error deleting user.';
      errEl.style.display = '';
      btn.disabled = false;
    }
  } catch(e) { errEl.textContent = 'Network error.'; errEl.style.display = ''; btn.disabled = false; }
}

// ── Pets ──────────────────────────────────────────────────────────────────
async function loadPets() {
  try {
    const r = await adminFetch('pets');
    if (r.status !== 200) return;
    const pets = r.data;
    document.getElementById('pets-count').textContent = pets.length;
    if (!pets.length) {
      document.getElementById('pets-tbody').innerHTML = '<tr class="empty-row"><td colspan="8">No pets found</td></tr>';
      return;
    }
    document.getElementById('pets-tbody').innerHTML = pets.map(p => `
      <tr class="user-row" data-pid="${p.id}"
          data-search="${esc((p.name+' '+p.type+' '+(p.ownerName||'')).toLowerCase())}">
        <td><code>#${p.id}</code></td>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${petTypeIcon(p.type)} ${esc(p.type||'')}</td>
        <td>${esc(p.breed||'—')}</td>
        <td><code style="font-size:.78rem">${esc(p.trackerId||'—')}</code></td>
        <td>${esc(p.ownerName||'Unknown')} <small class="text-muted">${esc(p.email||'')}</small></td>
        <td><span class="${p.isActive?'badge-active':'badge-inactive'}">${p.isActive?'Active':'Inactive'}</span></td>
        <td>
          <button class="btn btn-sm btn-outline-danger"
                  data-name="${esc(p.name)}" onclick="event.stopPropagation();deletePet(${p.id},this.dataset.name)" title="Delete permanently">
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>`).join('');

    // Bind row click → pet detail modal
    document.querySelectorAll('#pets-tbody .user-row').forEach(row => {
      row.addEventListener('click', () => openPetModal(row.dataset.pid));
    });
  } catch(e) { console.error('pets error', e); }
}

async function deletePet(id, name) {
  if (!confirm(`Permanently delete "${name}"? This cannot be undone.`)) return;
  try {
    const r = await adminFetch('pets', 'DELETE', id);
    if (r.status === 200) { toast(r.message,'success'); _petModal?.hide(); loadPets(); loadStats(); loadGeofences(); }
    else                  { toast(r.message||'Error','danger'); }
  } catch(e) { toast('Network error','danger'); }
}

// ── Pet detail modal ────────────────────────────────────────────────────────
let _petModal = null;

async function openPetModal(id) {
  document.getElementById('pd-body').innerHTML =
    '<div class="text-center py-4"><div class="spinner-border text-primary" role="status"></div></div>';
  document.getElementById('pd-footer').style.display = 'none';
  document.getElementById('pd-avatar').innerHTML = '<i class="paw" aria-hidden="true"></i>';
  document.getElementById('petModalLabel').textContent = 'Pet Profile';
  document.getElementById('pd-subtitle').textContent = '';
  document.getElementById('pd-status-badge').innerHTML = '';

  if (!_petModal) _petModal = new bootstrap.Modal(document.getElementById('petModal'));
  _petModal.show();

  try {
    const r = await adminFetch('pet-detail', 'GET', id);
    if (r.status !== 200) {
      document.getElementById('pd-body').innerHTML = '<p class="text-danger">Failed to load pet.</p>';
      return;
    }
    const p = r.data;
    const icon = petTypeIcon(p.type);

    // Header
    document.getElementById('pd-avatar').textContent = icon;
    document.getElementById('petModalLabel').textContent = esc(p.name);
    document.getElementById('pd-subtitle').textContent =
      `${esc(p.type||'')}${p.breed ? ', ' + esc(p.breed) : ''}, #${p.id}`;
    document.getElementById('pd-status-badge').innerHTML =
      `<span class="${p.isActive?'badge-active':'badge-inactive'}">${p.isActive?'Active':'Inactive'}</span>`;

    // Calculate age from DOB
    let ageStr = '—';
    if (p.dateOfBirth) {
      const dob  = new Date(p.dateOfBirth);
      const diff = Date.now() - dob.getTime();
      const yrs  = Math.floor(diff / (365.25 * 24 * 3600 * 1000));
      ageStr = yrs === 0 ? '< 1 year' : yrs + (yrs === 1 ? ' year' : ' years');
    }

    // Body
    document.getElementById('pd-body').innerHTML = `
      ${p.imageUrl ? `<div class="text-center mb-4">
        <img src="${esc(p.imageUrl)}" alt="${esc(p.name)}"
             style="max-height:200px;border-radius:var(--r-panel);object-fit:cover">
      </div>` : ''}

      <h6 class="fw-700 mb-3" style="color:var(--accent)">Basic Info</h6>
      <div class="row g-3 mb-4">
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Name</div><div class="ud-value">${esc(p.name)}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Type</div><div class="ud-value">${icon} ${esc(p.type||'—')}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Breed</div><div class="ud-value">${esc(p.breed||'—')}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Gender</div><div class="ud-value">${esc(p.gender||'—')}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Date of Birth</div>
          <div class="ud-value">${p.dateOfBirth ? fmtDate(p.dateOfBirth) + ' (' + ageStr + ')' : '—'}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Color</div><div class="ud-value">${esc(p.color||'—')}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Weight</div>
          <div class="ud-value">${p.weight ? p.weight + ' kg' : '—'}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Status</div>
          <div class="ud-value"><span class="${p.isActive?'badge-active':'badge-inactive'}">${p.isActive?'Active':'Inactive'}</span></div></div></div>
      </div>

      <hr>
      <h6 class="fw-700 mb-3" style="color:var(--accent)">Tracking</h6>
      <div class="row g-3 mb-4">
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Tracker ID</div>
          <div class="ud-value"><code>${esc(p.trackerId||'—')}</code></div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Microchipped</div>
          <div class="ud-value">${p.isMicrochipped ? 'Yes' : 'No'}</div></div></div>
        ${p.isMicrochipped && p.microchipNumber ? `
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Microchip Number</div>
          <div class="ud-value"><code>${esc(p.microchipNumber)}</code></div></div></div>` : ''}
      </div>

      ${p.medicalNotes ? `
      <hr>
      <h6 class="fw-700 mb-3" style="color:var(--accent)">Medical Notes</h6>
      <div class="p-3 rounded" style="background:var(--sunken);border:1px solid var(--line);font-size:.88rem;white-space:pre-wrap">${esc(p.medicalNotes)}</div>
      ` : ''}

      <hr>
      <h6 class="fw-700 mb-3" style="color:var(--accent)">Owner</h6>
      <div class="ud-pet-card" style="cursor:pointer" onclick="_petModal.hide();openUserModal(${p.owner.id})">
        <div class="ud-pet-icon"><i class="bi bi-person" aria-hidden="true"></i></div>
        <div class="flex-grow-1">
          <div class="ud-pet-name">${esc(p.owner.firstName)} ${esc(p.owner.lastName)}</div>
          <div class="ud-pet-meta">${esc(p.owner.email||'')}${p.owner.phone?', '+esc(p.owner.phone):''}</div>
        </div>
        <i class="bi bi-chevron-right text-muted"></i>
      </div>

      <div class="row g-2 mt-2">
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Registered</div><div class="ud-value">${fmtDate(p.createdAt)}</div></div></div>
        <div class="col-sm-6"><div class="ud-field">
          <div class="ud-label">Last Updated</div><div class="ud-value">${fmtDate(p.updatedAt)}</div></div></div>
      </div>`;

    // Footer
    document.getElementById('pd-delete-wrap').innerHTML =
      `<button class="btn btn-sm btn-outline-danger"
               data-name="${esc(p.name)}" onclick="deletePet(${p.id},this.dataset.name)">
        <i class="bi bi-trash"></i> Delete Pet
      </button>`;
    document.getElementById('pd-footer').style.display = '';
  } catch(e) {
    document.getElementById('pd-body').innerHTML = '<p class="text-danger">Network error.</p>';
  }
}

// ── System ────────────────────────────────────────────────────────────────
async function loadSystem() {
  try {
    const r = await adminFetch('system');
    if (r.status !== 200) return;
    const d = r.data;
    document.getElementById('sys-grid').innerHTML = [
      ['PHP Version',   d.phpVersion],
      ['Server Time',   d.serverTime],
      ['Timezone',      d.timezone],
      ['Database',      d.dbConnected ? 'Connected (MySQL '+d.dbVersion+')' : 'Disconnected'],
      ['Server',        d.serverSoft],
      ['Memory Usage',  d.memoryUsage],
      ['Memory Peak',   d.memoryPeak],
    ].map(([label, value]) => `
      <div class="sys-item">
        <div class="sys-label">${label}</div>
        <div class="sys-value">${esc(String(value))}</div>
      </div>`).join('');
  } catch(e) { console.error('system error', e); }
}

// ── Reset user password ───────────────────────────────────────────────────
let _resetPwModal = null;
let _resetUserId  = null;
let _resetUserName = '';

function showResetPwForm() {
  // Get user name from the modal header
  _resetUserName = document.getElementById('userModalLabel').textContent;
  _resetUserId   = null; // will be set below

  // Extract id from the toggle button
  const toggleBtn = document.querySelector('#ud-toggle-wrap button');
  if (toggleBtn) {
    const match = toggleBtn.getAttribute('onclick').match(/\d+/);
    if (match) _resetUserId = parseInt(match[0]);
  }

  document.getElementById('rp-name').textContent = _resetUserName;
  document.getElementById('rp-new').value     = '';
  document.getElementById('rp-confirm').value = '';
  document.getElementById('rp-error').style.display = 'none';

  if (!_resetPwModal) _resetPwModal = new bootstrap.Modal(document.getElementById('resetPwModal'));
  _resetPwModal.show();
}

async function submitResetPw() {
  const newPw  = document.getElementById('rp-new').value.trim();
  const conf   = document.getElementById('rp-confirm').value.trim();
  const errEl  = document.getElementById('rp-error');

  if (newPw.length < APP_CONFIG.adminPasswordMin) { errEl.textContent = `Password must be at least ${APP_CONFIG.adminPasswordMin} characters.`; errEl.style.display = ''; return; }
  if (newPw !== conf)   { errEl.textContent = 'Passwords do not match.';                  errEl.style.display = ''; return; }
  errEl.style.display = 'none';

  try {
    const r = await adminFetch('reset-password', 'POST', _resetUserId, { newPassword: newPw });
    if (r.status === 200) {
      toast(r.message, 'success');
      _resetPwModal.hide();
    } else {
      errEl.textContent = r.message || 'Error resetting password.';
      errEl.style.display = '';
    }
  } catch(e) { errEl.textContent = 'Network error.'; errEl.style.display = ''; }
}

// ── Change admin password ─────────────────────────────────────────────────
async function changeAdminPw() {
  const current = document.getElementById('ap-current').value.trim();
  const newPw   = document.getElementById('ap-new').value.trim();
  const conf    = document.getElementById('ap-confirm').value.trim();

  if (!current)         { toast('Enter your current password.', 'danger'); return; }
  if (newPw.length < APP_CONFIG.adminPasswordMin) { toast(`New password must be at least ${APP_CONFIG.adminPasswordMin} characters.`, 'danger'); return; }
  if (newPw !== conf)   { toast('New passwords do not match.', 'danger'); return; }

  try {
    const r = await adminFetch('change-admin-password', 'POST', null, {
      currentPassword: current,
      newPassword: newPw
    });
    if (r.status === 200) {
      toast(r.message, 'success');
      // Clear fields and force re-login
      document.getElementById('ap-current').value = '';
      document.getElementById('ap-new').value     = '';
      document.getElementById('ap-confirm').value = '';
      setTimeout(() => adminLogout(), 1800);
    } else {
      toast(r.message || 'Error.', 'danger');
    }
  } catch(e) { toast('Network error.', 'danger'); }
}

// ── Table search ──────────────────────────────────────────────────────────

function filterTable(tableId, q) {
  const rows = document.querySelectorAll('#' + tableId + ' tbody tr[data-search]');
  const term = q.toLowerCase().trim();
  rows.forEach(r => {
    r.style.display = (!term || r.dataset.search.includes(term)) ? '' : 'none';
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────
// Safe for HTML text and "double-quoted" attributes only. Never put a name inside onclick code:
// use data-name="${esc(name)}" and read this.dataset.name.
function esc(s) {
  if (!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString();
}
function toast(msg, type='info') {
  const colors = {
    success:'var(--ok-solid)',
    danger: 'var(--bad-solid)',
    info:   'var(--line-strong)'
  };
  Toastify({ text: msg, duration: APP_CONFIG.toastSeconds * 1000, gravity:'top', position:'right',
    style:{ background: colors[type]||colors.info, borderRadius:'8px', fontWeight:'500' }
  }).showToast();
}
