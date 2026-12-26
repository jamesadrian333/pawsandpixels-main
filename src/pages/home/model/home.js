  let pets = [], fences = [];
  let map, fenceLayer;
  const markers = {};        // pet id -> Leaflet marker (created on the first GPS fix for that pet)
  let lastFixTime = 0;       // newest GPS fix time (unix seconds) from the tracker
  let focusPetId = null;     // pet chosen in "Focus Pet"; only its marker and zones are drawn
  let centredOnFocus = false;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  $(document).ready(async function() {
    Auth.checkAuth();
    const user = Auth.getUser();
    if (user && user.firstName) $('#user-greeting').text(`Welcome back, ${user.firstName}`);

    initMap();
    await loadPetsAndFences();
    loadAlerts();
    connectGps();
    setInterval(refreshGpsPill, 30000);   // "Online" turns to "Last fix …" if the tracker goes quiet
  });

  // ── Mini map ──
  function initMap() {
    map = L.map('mini-map', { zoomControl: true, attributionControl: true }).setView([APP_CONFIG.mapLat, APP_CONFIG.mapLng], APP_CONFIG.mapZoom);
    L.tileLayer(APP_CONFIG.mapTiles, {
      attribution: APP_CONFIG.mapCredit
    }).addTo(map);
    fenceLayer = L.featureGroup().addTo(map);
  }

  // ── Pets + geofences (stat cards and zones on the map) ──
  async function loadPetsAndFences() {
    try {
      const r = await API.get('/pets.php');           // only the logged-in user's pets
      pets = r.status === 200 ? r.data : [];
    } catch (e) { pets = []; }
    $('#pet-count').text(pets.length);
    $('#pet-names').text(pets.length ? pets.map(p => p.name).join(', ') : 'No pets yet');

    // Focus Pet dropdown (remembered per browser)
    const sel = $('#focus-pet');
    if (!pets.length) {
      sel.html('<option>No pets yet</option>');
    } else {
      sel.html(pets.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')).prop('disabled', pets.length < 2);
      let saved = null;
      try { saved = localStorage.getItem('homeFocusPet'); } catch (e) {}
      focusPetId = pets.some(p => String(p.id) === saved) ? saved : String(pets[0].id);
      sel.val(focusPetId);
      sel.on('change', () => {
        focusPetId = sel.val();
        try { localStorage.setItem('homeFocusPet', focusPetId); } catch (e) {}
        centredOnFocus = false;
        renderFocus();
      });
    }

    try {
      const user = Auth.getUser() || {};
      const myPetIds = pets.map(p => String(p.id));
      const r = await API.get('/geofence');
      fences = (r.status === 200 ? r.data : []).filter(g => g.isActive &&
        (String(g.userId) === String(user.id) || myPetIds.includes(String(g.petId))));
    } catch (e) { fences = []; }
    $('#geofence-count').text(fences.length);
    $('#geofence-names').text(fences.length ? fences.map(g => g.name).join(', ') : 'No safe zones yet');

    renderFocus();
  }

  // Green = the focused pet is inside the zone, red = outside (zoneColor in src/entities/geofence/lib/zone.js)
  function colorFences() {
    const at = markers[String(focusPetId)]?.getLatLng();
    fenceLayer.eachLayer(l => l.setStyle({ color: zoneColor(l.zone, at && [at.lat, at.lng]) }));
  }

  // Draw only the focused pet: its safe zones and its live marker, then centre on it
  function renderFocus() {
    const pet = pets.find(p => String(p.id) === String(focusPetId));
    $('#open-live').attr('href', pet ? `index.php?pet=${pet.id}` : 'index.php');

    fenceLayer.clearLayers();
    fences.filter(g => String(g.petId) === String(focusPetId)).forEach(g => {
      const layer = g.shape === 'circle'
        ? L.circle([g.centerLat, g.centerLng], { radius: g.radius, fillOpacity: .15 })
        : L.polygon((g.coordinates || []).map(c => [c.lat, c.lng]), { fillOpacity: .15 });
      layer.zone = g;
      fenceLayer.addLayer(layer.bindTooltip(esc(g.name)));
    });
    colorFences();

    Object.entries(markers).forEach(([petId, m]) => {
      if (petId === String(focusPetId)) m.addTo(map); else m.remove();
    });

    const marker = markers[String(focusPetId)];
    if (marker) {
      map.setView(marker.getLatLng(), APP_CONFIG.mapCloseZoom - 1);
      centredOnFocus = true;
    } else if (fenceLayer.getLayers().length) {
      map.fitBounds(fenceLayer.getBounds(), { padding: [40, 40], maxZoom: APP_CONFIG.mapCloseZoom - 1 });
    }

    // Tell the user why the map is empty, instead of showing a blank Manila view
    $('#map-note').remove();
    const note = !pet ? '' : !pet.trackerId ? `${pet.name} has no tracker linked`
               : !marker ? `Waiting for ${pet.name}'s GPS position…` : '';
    if (note) $('#mini-map').append(`<div class="map-note" id="map-note">${esc(note)}</div>`);
  }

  // ── Alert log + unread count ──
  async function loadAlerts() {
    let alerts = [];
    try {
      const r = await API.get('/geofence/alerts');    // only the logged-in user's alerts
      alerts = r.status === 200 ? r.data : [];
    } catch (e) {
      $('#alert-log').html('<div class="log-empty">Could not load alerts.</div>');
    }
    const unread = alerts.filter(a => !a.isRead).length;
    $('#alert-count').text(unread);
    $('#alert-sub').text(unread ? 'Open Live Track to review' : 'All caught up');

    if (!alerts.length) {
      $('#alert-log').html('<div class="log-empty"><div class="big"><i class="bi bi-bell-slash" aria-hidden="true"></i></div>No alerts yet. Exits and entries will show here.</div>');
      return;
    }
    $('#alert-log').html(alerts.slice(0, APP_CONFIG.homeAlertCount).map(a => {
      const exit = a.alertType === 'exit';
      const when = new Date(String(a.createdAt).replace(' ', 'T').slice(0, 19));
      // Same link as the navbar bell: Live Track shows the pet's history here, with a pin at the spot
      const params = new URLSearchParams({
        pet: a.petId, alert: a.id, type: a.alertType, zone: a.geofenceName || '',
        at: Math.floor(when.getTime() / 1000), lat: a.latitude, lng: a.longitude
      });
      return `
        <a class="log-row ${a.isRead ? '' : 'unread'}" href="index.php?${esc(params.toString())}"
           data-alert-id="${a.isRead ? '' : Number(a.id)}" title="Show where it happened on Live Track">
          <div class="log-icon ${exit ? 'exit' : 'entry'}"><i class="bi bi-${exit ? 'box-arrow-right' : 'house-check'}" aria-hidden="true"></i></div>
          <div>
            <div><strong>${esc(a.petName || 'Pet')}</strong> ${exit ? 'left' : 'entered'} ${esc(a.geofenceName || 'a zone')}</div>
            <div class="log-time">${when.toLocaleString()}</div>
          </div>
        </a>`;
    }).join(''));
  }

  // Mark an unread alert read first, then follow its link
  $('#alert-log').on('click', '.log-row', async function (e) {
    e.preventDefault();
    const id = this.dataset.alertId;
    if (id) { try { await API.patch(`/geofence/alerts?read=${id}`); } catch (_) {} }
    location.href = this.href;
  });

  // ── Live GPS from the tracker server (same connection rules as Live Track) ──
  function openTrackerSocket() {
    // http:// (any address: localhost, IP, PC name): talk to Node on port 3002 directly, no Apache setup needed.
    // https:// (phones): browsers block mixed http, so go through Apache's /pawsandpixels/socket.io proxy (httpd.conf).
    const direct = location.protocol === 'http:';
    return direct
      ? io(`http://${location.hostname}:3002`, { transports: ['websocket'], auth: { token: Auth.getToken() } })
      : io(location.origin, { path: '/pawsandpixels/socket.io', transports: ['websocket'], auth: { token: Auth.getToken() } });
  }

  function setGps(state, text) {
    $('#gps-pill').removeClass('online stale offline').addClass(state);
    $('#gps-text').text(text);
  }

  // Online = a fix in the last 10 minutes; otherwise show when the last one came in
  function refreshGpsPill() {
    if (!lastFixTime) return;
    const ageMin = (Date.now() / 1000 - lastFixTime) / 60;
    if (ageMin <= 10) setGps('online', 'GPS: Online');
    else setGps('stale', `GPS: Last fix ${new Date(lastFixTime * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  }

  function batteryLabel(pct) {
    return pct >= 80 ? 'Full' : pct >= 40 ? 'Good' : pct >= 20 ? 'Low' : 'Charge soon';
  }

  function connectGps() {
    const tracked = pets.filter(p => p.trackerId);
    if (!tracked.length) { setGps('offline', 'GPS: No tracker linked'); $('#battery-sub').text('No tracker linked'); return; }

    const socket = openTrackerSocket();
    socket.on('connect', () => {
      if (!lastFixTime) setGps('', 'GPS: Waiting for fix…');
      tracked.forEach(p => socket.emit('subscribe-tracker', { trackerId: p.trackerId }));
    });
    socket.on('connect_error', err => {
      if (/login/i.test(err.message || '')) { socket.disconnect(); setGps('offline', 'GPS: Log in again'); }
      else setGps('offline', 'GPS: Server offline');
    });
    socket.on('disconnect',    () => setGps('offline', 'GPS: Offline'));

    socket.on('tracker-location', ({ trackerId, location, hardware }) => {
      // Every pet wearing this tracker gets the position (normally just one)
      const owners = tracked.filter(p => p.trackerId.toUpperCase() === String(trackerId).toUpperCase());
      if (!owners.length || !location?.latlong) return;
      const [lat, lng] = location.latlong;
      const pet = owners[0];

      owners.forEach(p => {
        const id = String(p.id);
        if (!markers[id]) {
          const icon = L.divIcon({
            html: `<div class="map-tag"><i class="paw" aria-hidden="true"></i></div>`,
            iconSize: [34, 34], iconAnchor: [17, 17], className: ''
          });
          markers[id] = L.marker([lat, lng], { icon }).bindTooltip(esc(p.name), { permanent: true, direction: 'top', offset: [0, -26] });
        } else {
          markers[id].setLatLng([lat, lng]);
        }
      });
      // First fix for the focused pet: show its marker and centre on it (later fixes just move the marker)
      if (owners.some(p => String(p.id) === String(focusPetId)) && !centredOnFocus) renderFocus();
      colorFences();

      lastFixTime = Math.max(lastFixTime, location.time || 0);
      refreshGpsPill();

      const pct = parseInt(hardware?.battery_level);
      if (!isNaN(pct)) {
        $('#battery-value').text(pct + '%');
        $('#battery-sub').text(`${batteryLabel(pct)}, ${pet.name}'s tracker`);
      }
    });

    // A pet crossed a safe-zone edge: refresh the log and the unread count
    socket.on('geofence-alert', () => { loadAlerts(); if (window.AlertBell) AlertBell.refresh(); });
    socket.on('signal-alert', data => GeofenceNotify.show(data));   // weak / restored GPS signal
    socket.on('qr-scan', data => GeofenceNotify.show(data));        // a finder scanned the QR tag
  }
