/**
 * Navbar alert bell (all pages with src/widgets/navbar).
 *
 * - Shows the logged-in user's saved geofence alerts (server.js saves every enter/exit
 *   in geofence_alerts) with a red count of unread ones.
 * - Clicking an alert marks it read and opens Live Track on that pet's history at the
 *   time of the alert, with a pin where it happened (index.php reads ?alert=&at=&lat=&lng=).
 * - Refreshes on load, every APP_CONFIG.bellRefreshSeconds, and right away when a live alert pops up
 *   (geofence-notify.js / home.php call AlertBell.refresh()).
 * - Also lists vaccinations due soon (the owner's choice on the Account page; api/vaccinations.php?dueSoon=1), and pops each one
 *   up once. Read/shown state is kept per device in localStorage, by record id + due date, so
 *   changing a due date alerts again.
 * - Also lists QR tag scans from finders (api/qr-scan.php); read state is saved on the server.
 */
(function () {
  let lastVaccines = [];

  const token = () => localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
  const call  = (query, method = 'GET') =>
    fetch('api/geofence/alerts' + query, { method, headers: { Authorization: 'Bearer ' + token() } })
      .then(r => r.json());

  const seen = key => JSON.parse(localStorage.getItem(key) || '[]');
  const remember = (key, ids) => localStorage.setItem(key, JSON.stringify([...new Set([...seen(key), ...ids])]));
  const vaxKey = v => `${v.id}:${v.nextDue}`;
  const dueText = days => days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;

  async function dueVaccines() {
    const r = await fetch('api/vaccinations.php?dueSoon=1', { headers: { Authorization: 'Bearer ' + token() } })
      .then(res => res.json())
      .catch(() => ({}));   // a failed reminder check must not hide the geofence alerts
    return r.status === 200 ? r.data.map(v => ({ ...v, daysLeft: Number(v.daysLeft) })) : [];
  }

  async function qrScans() {
    const r = await fetch('api/qr-scan.php', { headers: { Authorization: 'Bearer ' + token() } })
      .then(res => res.json())
      .catch(() => ({}));   // a failed check must not hide the other alerts
    return r.status === 200 ? r.data.map(s => ({ ...s, isRead: Number(s.isRead) === 1 })) : [];
  }

  // A finder scanned a pet's QR tag. With a location it opens Live Track pinned there, like a geofence alert.
  function scanItem(s) {
    const hasLoc = s.latitude !== null;
    const item = document.createElement('a');
    item.className = 'alert-menu-item' + (s.isRead ? '' : ' unread');
    item.href = hasLoc
      ? 'index.php?' + new URLSearchParams({ pet: s.petId, alert: 'qr-' + s.id, type: 'qr', at: s.at, lat: s.latitude, lng: s.longitude })
      : 'index.php?pet=' + encodeURIComponent(s.petId);
    item.title = hasLoc ? 'Show where the finder was on Live Track' : 'Open Live Track';

    const icon = document.createElement('span');
    icon.className = 'alert-menu-icon qr';
    icon.innerHTML = '<i class="bi bi-qr-code-scan"></i>';

    const text  = document.createElement('span');
    text.className = 'alert-menu-text';
    const title = document.createElement('span');
    title.className = 'alert-menu-title';
    const strong = document.createElement('strong');
    strong.textContent = s.petName;
    title.append(strong, ' was found' + (s.message ? `: "${s.message.slice(0, 60)}${s.message.length > 60 ? '…' : ''}"` : ' (QR scan)'));
    const time = document.createElement('span');
    time.className = 'alert-menu-time';
    time.textContent = timeAgo(new Date(s.at * 1000)) + (s.finderPhone ? `, ${s.finderName || 'Finder'}: ${s.finderPhone}` : '');
    text.append(title, time);

    item.append(icon, text);
    item.addEventListener('click', async e => {
      e.preventDefault();
      if (!s.isRead) {
        try { await fetch('api/qr-scan.php?read=' + s.id, { method: 'PATCH', headers: { Authorization: 'Bearer ' + token() } }); } catch (_) {}
      }
      location.href = item.href;
    });
    return item;
  }

  // Pop each reminder up once (on pages that have the pop-up: Home, Live Track, Geofences)
  function popUpReminders(vaccines) {
    if (!window.GeofenceNotify) return;
    const shown = seen('vaxRemindersShown');
    const fresh = vaccines.filter(v => !shown.includes(vaxKey(v)));
    if (!fresh.length) return;
    remember('vaxRemindersShown', fresh.map(vaxKey));
    // Soonest last: the pop-up stack keeps only the newest few, so the most urgent must survive
    fresh.reverse().forEach(v => window.GeofenceNotify.show({
      type: 'vaccine', petId: v.petId, petName: v.petName,
      title: `${v.petName}'s vaccine is due ${dueText(v.daysLeft)}`,
      message: `${v.name} is due ${dueText(v.daysLeft)}. See the Vaccination Records in My Pets.`
    }));
  }

  function vaccineItem(v, isRead) {
    const item = document.createElement('a');
    item.className = 'alert-menu-item' + (isRead ? '' : ' unread');
    item.href = 'pets.php?vax=' + encodeURIComponent(v.petId);
    item.title = 'Open Vaccination Records in My Pets';

    const icon = document.createElement('span');
    icon.className = 'alert-menu-icon vaccine';
    icon.innerHTML = '<i class="bi bi-capsule"></i>';

    const text  = document.createElement('span');
    text.className = 'alert-menu-text';
    const title = document.createElement('span');
    title.className = 'alert-menu-title';
    const strong = document.createElement('strong');
    strong.textContent = v.petName;
    title.append(strong, `: ${v.name}`);
    const time = document.createElement('span');
    time.className = 'alert-menu-time';
    time.textContent = 'Due ' + dueText(v.daysLeft);
    text.append(title, time);

    item.append(icon, text);
    item.addEventListener('click', () => remember('vaxRemindersRead', [vaxKey(v)]));
    return item;
  }

  // createdAt comes as "YYYY-MM-DD HH:MM:SS(.ffffff)" in the server's local time
  const toDate = s => new Date(String(s).replace(' ', 'T').slice(0, 19));

  function timeAgo(d) {
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function render(alerts, vaccines, scans) {
    const readVax = seen('vaxRemindersRead');
    const unread = alerts.filter(a => !a.isRead).length + vaccines.filter(v => !readVax.includes(vaxKey(v))).length
                 + scans.filter(s => !s.isRead).length;
    const count  = document.getElementById('alert-bell-count');
    const list   = document.getElementById('alert-bell-list');
    if (!count || !list) return;

    count.textContent = unread > 99 ? '99+' : unread;
    count.classList.toggle('d-none', unread === 0);
    document.getElementById('alert-bell-readall').disabled = unread === 0;

    list.textContent = '';
    if (!alerts.length && !vaccines.length && !scans.length) {
      list.innerHTML = '<div class="alert-menu-empty">No alerts yet. Exits and entries will show here.</div>';
      return;
    }
    scans.filter(s => !s.isRead).forEach(s => list.appendChild(scanItem(s)));   // unread finds first: most urgent
    vaccines.forEach(v => list.appendChild(vaccineItem(v, readVax.includes(vaxKey(v)))));
    scans.filter(s => s.isRead).forEach(s => list.appendChild(scanItem(s)));
    alerts.slice(0, APP_CONFIG.bellMax).forEach(a => {
      const exit = a.alertType === 'exit';
      const when = toDate(a.createdAt);
      const params = new URLSearchParams({
        pet: a.petId, alert: a.id, type: a.alertType, zone: a.geofenceName || '',
        at: Math.floor(when.getTime() / 1000), lat: a.latitude, lng: a.longitude
      });

      const item = document.createElement('a');
      item.className = 'alert-menu-item' + (a.isRead ? '' : ' unread');
      item.href = 'index.php?' + params;
      item.title = 'Show where it happened on Live Track';

      const icon = document.createElement('span');
      icon.className = 'alert-menu-icon ' + (exit ? 'exit' : 'entry');
      icon.innerHTML = `<i class="bi bi-${exit ? 'box-arrow-right' : 'house-check'}"></i>`;

      const text  = document.createElement('span');
      text.className = 'alert-menu-text';
      const title = document.createElement('span');
      title.className = 'alert-menu-title';
      const strong = document.createElement('strong');
      strong.textContent = a.petName || 'Pet';
      title.append(strong, ` ${exit ? 'left' : 'entered'} ${a.geofenceName || 'a safe zone'}`);
      const time = document.createElement('span');
      time.className = 'alert-menu-time';
      time.textContent = timeAgo(when);
      text.append(title, time);

      item.append(icon, text);
      // Mark it read first, then follow the link
      item.addEventListener('click', async e => {
        e.preventDefault();
        if (!a.isRead) { try { await call('?read=' + a.id, 'PATCH'); } catch (_) {} }
        location.href = item.href;
      });
      list.appendChild(item);
    });
  }

  async function refresh() {
    if (!token() || !document.getElementById('alert-bell')) return;
    try {
      const [r, vaccines, scans] = await Promise.all([call(''), dueVaccines(), qrScans()]);
      lastVaccines = vaccines;
      if (r.status === 200) render(r.data || [], vaccines, scans);
      popUpReminders(vaccines);
    } catch (_) { /* offline: keep what is shown */ }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const readAll = document.getElementById('alert-bell-readall');
    if (readAll) readAll.addEventListener('click', async () => {
      remember('vaxRemindersRead', lastVaccines.map(vaxKey));
      try { await call('?read=all', 'PATCH'); } catch (_) {}
      try { await fetch('api/qr-scan.php?read=all', { method: 'PATCH', headers: { Authorization: 'Bearer ' + token() } }); } catch (_) {}
      refresh();
    });
    refresh();
    setInterval(refresh, APP_CONFIG.bellRefreshSeconds * 1000);
  });

  window.AlertBell = { refresh };
})();
