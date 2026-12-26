/**
 * Geofence pop-up notifications (Windows-style).
 *
 *   GeofenceNotify.show({ type: 'exit'|'entry', petName, geofenceName, message, petId })
 *
 * - Always shows a dark, Windows-style card in the bottom-right of the page.
 * - If the tab is in the background and notifications are allowed, it also
 *   sends a real Windows/phone notification through the browser.
 */
(function () {
  // ── Styles ────────────────────────────────────────────────────
  const css = `
  .gn-stack {
    position: fixed; right: 16px; bottom: 16px; z-index: 20000;
    display: flex; flex-direction: column-reverse; gap: 10px;
    width: 364px; max-width: calc(100vw - 32px);
    font-family: var(--font);
  }
  .gn-card {
    background: var(--surface); color: var(--text);
    border: 1px solid var(--line-strong); border-radius: var(--r-panel);
    box-shadow: var(--overlay-shadow);
    padding: 12px 16px 16px;
    animation: gn-in .28s cubic-bezier(.2,.8,.2,1);
  }
  .gn-card.gn-out { animation: gn-out .22s ease-in forwards; }
  @keyframes gn-in  { from { opacity: 0; transform: translateX(40px); } to { opacity: 1; transform: none; } }
  @keyframes gn-out { to   { opacity: 0; transform: translateX(40px); } }

  .gn-head { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--muted); margin-bottom: 14px; }
  .gn-head .gn-app { flex: 1; }
  .gn-icon { width: 18px; height: 18px; flex-shrink: 0; }
  .gn-head button {
    background: none; border: none; color: var(--muted); cursor: pointer;
    width: 28px; height: 28px; border-radius: 4px; font-size: 16px; line-height: 1;
    display: flex; align-items: center; justify-content: center; padding: 0;
  }
  .gn-head button:hover { background: var(--raised); color: var(--text); }

  .gn-sub   { font-size: 13px; font-weight: 600; margin-bottom: 14px; }
  .gn-title { font-size: 14px; font-weight: 600; margin-bottom: 2px; display: flex; align-items: center; gap: 6px; }
  .gn-title .gn-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
  .gn-body  { font-size: 13.5px; color: var(--text); line-height: 1.4; }
  .gn-time  { font-size: 12px; color: var(--muted); margin-top: 4px; }

  .gn-actions { display: flex; gap: 8px; margin-top: 16px; }
  .gn-btn {
    flex: 1; background: var(--raised); color: var(--text);
    border: 1px solid var(--line-strong); border-radius: var(--r-control);
    padding: 7px 10px; font-size: 13.5px; cursor: pointer; text-align: center; text-decoration: none;
  }
  .gn-btn:hover { background: var(--line); color: var(--text); }
  .gn-btn.gn-primary { background: var(--action); border-color: var(--action); color: #fff; }
  .gn-btn.gn-primary:hover { background: var(--action-hover); color: #fff; }`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const PAW = '<i class="paw gn-icon" aria-hidden="true"></i>';

  let stack = null;
  function getStack() {
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'gn-stack';
      stack.setAttribute('role', 'region');
      stack.setAttribute('aria-label', 'Notifications');
      document.body.appendChild(stack);
    }
    return stack;
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function texts(data) {
    const pet  = data.petName || 'Your pet';
    const zone = data.geofenceName || 'the safe zone';
    // A finder scanned the pet's QR tag (server.js 'qr-scan'); stays until dismissed, like an exit alert
    if (data.type === 'qr') {
      return { exit: true, sub: 'QR tag scanned', color: 'var(--accent)', title: `Someone found ${pet}`, body: data.message };
    }
    // Vaccination reminder from alert-bell.js
    if (data.type === 'vaccine') {
      return { exit: false, sub: 'Vaccination reminder', color: 'var(--warn)', title: data.title, body: data.message };
    }
    // Signal notices from server.js 'signal-alert': type 'weak' | 'restored'
    if (data.type === 'weak' || data.type === 'restored') {
      const weak = data.type === 'weak';
      return {
        exit: weak,   // weak stays on screen until dismissed, like an exit alert
        sub: 'Signal alert',
        color: weak ? 'var(--warn)' : 'var(--ok)',
        title: weak ? `${pet}'s tracker has a weak GPS signal` : `${pet}'s GPS signal is back`,
        body:  weak ? `Accuracy is about ±${data.accuracy} m, so the map position may be off. It is usually indoors or covered.` +
                      (data.lastGood ? ` Last known good position: ${new Date(data.lastGood.time * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} (±${data.lastGood.accuracy} m), shown on the map.` : '')
                    : `Accuracy is about ±${data.accuracy} m again.`
      };
    }
    const exit = data.type === 'exit';
    return {
      exit,
      sub: 'Geofence alert',
      color: exit ? 'var(--bad)' : 'var(--ok)',
      title: exit ? `${pet} left the safe zone` : `${pet} entered the safe zone`,
      body:  exit ? `${pet} has left "${zone}". Check the live map to see where they are.`
                  : `${pet} is back inside "${zone}".`
    };
  }

  function dismiss(card) {
    if (!card || card.classList.contains('gn-out')) return;
    card.classList.add('gn-out');
    setTimeout(() => card.remove(), 230);
  }

  function showCard(data) {
    const t = texts(data);
    const card = document.createElement('div');
    card.className = 'gn-card';
    card.setAttribute('role', t.exit ? 'alert' : 'status');
    // data.link: QR scans open Live Track pinned where the finder was
    const mapUrl = data.link || (data.petId ? `index.php?pet=${encodeURIComponent(data.petId)}` : 'index.php');
    card.innerHTML = `
      <div class="gn-head">
        ${PAW}<span class="gn-app">${esc(APP_CONFIG.siteName)}</span>
        <button type="button" class="gn-x" title="Dismiss" aria-label="Dismiss">✕</button>
      </div>
      <div class="gn-sub">${esc(t.sub)}</div>
      <div class="gn-title"><span class="gn-dot" style="background:${t.color}"></span>${esc(t.title)}</div>
      <div class="gn-body">${esc(t.body)}</div>
      <div class="gn-time">${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
      <div class="gn-actions">
        ${t.exit ? `<a class="gn-btn gn-primary" href="${esc(mapUrl)}">View on map</a>` : ''}
        <button type="button" class="gn-btn gn-dismiss">Dismiss</button>
      </div>`;
    card.querySelector('.gn-x').onclick = () => dismiss(card);
    card.querySelector('.gn-dismiss').onclick = () => dismiss(card);

    const s = getStack();
    s.appendChild(card);
    while (s.children.length > APP_CONFIG.popupMax) s.firstElementChild.remove();
    if (!t.exit) setTimeout(() => dismiss(card), APP_CONFIG.popupSeconds * 1000);
  }

  // Real OS notification (looks exactly like the Windows one) when the tab isn't visible
  function showSystemNotification(data) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
    const t = texts(data);
    try {
      const n = new Notification(t.title, {
        body: t.body,
        tag: `geofence-${data.petId || ''}-${data.type}`,
        requireInteraction: t.exit
      });
      n.onclick = () => { window.focus(); n.close(); };
    } catch (_) { /* some mobile browsers only allow notifications from a service worker */ }
  }

  function beep(exit) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25].slice(0, exit ? 2 : 1).forEach(offset => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = exit ? 880 : 660; osc.type = 'sine';
        gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + offset + 0.35);
        osc.start(ctx.currentTime + offset); osc.stop(ctx.currentTime + offset + 0.35);
      });
    } catch (_) {}
  }

  // Ask once for permission to show system notifications, on the first click
  // (browsers only allow the request after a user action).
  function askPermissionOnFirstClick() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    const ask = () => {
      document.removeEventListener('click', ask, true);
      try { Notification.requestPermission(); } catch (_) {}
    };
    document.addEventListener('click', ask, true);
  }
  askPermissionOnFirstClick();

  window.GeofenceNotify = {
    show(data) {
      if (!data) return;
      showCard(data);
      showSystemNotification(data);
      beep(data.type === 'exit');
      // The server already saved this alert: update the navbar bell (alert-bell.js)
      if (window.AlertBell) window.AlertBell.refresh();
    }
  };
})();
