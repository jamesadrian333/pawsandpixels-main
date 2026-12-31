  // Live map connection: on http://localhost talk to Node directly; anywhere else
  // (phone, https://192.168.x.x) go through Apache, which forwards to port 3002.
  function openTrackerSocket() {
    // http:// (any address: localhost, IP, PC name): talk to Node on port 3002 directly, no Apache setup needed.
    // https:// (phones): browsers block mixed http, so go through Apache's /pawsandpixels/socket.io proxy (httpd.conf).
    const direct = location.protocol === 'http:';
    return direct
      ? io(`http://${location.hostname}:3002`, { transports: ['websocket'], auth: { token: Auth.getToken() } })
      : io(location.origin, { path: '/pawsandpixels/socket.io', transports: ['websocket'], auth: { token: Auth.getToken() } });
  }

  // ── Auth check ──
  Auth.checkAuth();

  // ── Globals ──
  let map, marker, socket;
  let userMarker = null;
  let activePet = null;
  let currentPetPos = null;
  let petZones = [];   // this pet's safe zones, for the color of the LIVE marker
  let currentUserPos = null;
  let connectionLine = null;
  let lastRoutedUserPos = null;
  let lastRoutedPetPos = null;
  let isRouting = false;
  // Walking-route line (you → pet) is off unless the user turns on 🧭; remembered per browser
  let showDirections = false;
  try { showDirections = localStorage.getItem('showDirections') === '1'; } catch (e) {}
  // Set when opened from the navbar alert bell: index.php?pet=&alert=&type=&zone=&at=&lat=&lng=
  const alertSpot = (() => {
    const q = new URLSearchParams(location.search);
    const at = parseInt(q.get('at')), lat = parseFloat(q.get('lat')), lng = parseFloat(q.get('lng'));
    return q.get('alert') && at && isFinite(lat) && isFinite(lng)
      ? { at, lat, lng, type: q.get('type'), zone: q.get('zone') } : null;
  })();

  // ═══════════════════════════════════════════════════════════════
  //  PET SELECTOR
  // ═══════════════════════════════════════════════════════════════
  async function loadPetSelector() {
    try {
      const result = await API.get('/pets.php');
      const pets   = (result.status === 200) ? result.data : [];
      renderPetGrid(pets);
    } catch (e) {
      document.getElementById('pet-grid-container').innerHTML =
        `<div class="no-pets"><div class="icon"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i></div><p>Could not load pets. Make sure the server is running.</p></div>`;
    }
  }

  function renderPetGrid(pets) {
    const container = document.getElementById('pet-grid-container');

    if (!pets || pets.length === 0) {
      container.innerHTML = `
        <div class="no-pets">
          <div class="icon"><i class="paw" aria-hidden="true"></i></div>
          <h4>No pets yet</h4>
          <p>Add a pet first to start live tracking.</p>
          <a href="add-pet.php" class="btn btn-primary mt-3">Add a Pet</a>
        </div>`;
      return;
    }


    let html = '<div class="pet-grid">';
    pets.forEach(pet => {
      const icon = petTypeIcon(pet.type);
      const imgHtml = pet.imageUrl
        ? `<img src="${escHtml(pet.imageUrl)}" class="pet-avatar" alt="${escHtml(pet.name)}">`
        : `<div class="pet-avatar-icon">${icon}</div>`;

      html += `
        <a href="#" class="pet-card" onclick="selectPet(${pet.id}); return false;" id="pet-card-${pet.id}">
          ${imgHtml}
          <div class="pet-name">${escHtml(pet.name)}</div>
          <div class="pet-type">${icon} ${escHtml(pet.type || '')}</div>
          <div class="pet-tracker">${escHtml(pet.trackerId || '')}</div>
          <span class="track-badge">Track now</span>
        </a>`;
    });
    html += '</div>';
    container.innerHTML = html;
  }

  // ═══════════════════════════════════════════════════════════════
  //  SWITCH TO MAP VIEW
  // ═══════════════════════════════════════════════════════════════
  async function selectPet(petId) {
    // Fetch pet details
    const result = await API.get(`/pets.php?id=${petId}`);
    if (!result || result.status !== 200) { showToast('Could not load pet details', 'danger'); return; }

    activePet = result.data;

    // Update URL without reload
    history.pushState({ petId }, '', `index.php?pet=${petId}`);

    showMapView(activePet);
  }

  function showMapView(pet) {
    document.getElementById('pet-selector').style.display = 'none';
    const mv = document.getElementById('map-view');
    mv.classList.add('active');

    // Fill topbar & info panel
    const icon = petTypeIcon(pet.type);

    document.getElementById('topbar-pet-name').textContent = pet.name;
    document.getElementById('topbar-pet-type').textContent = `${icon} ${pet.type || ''}`;
    document.getElementById('info-name').textContent    = pet.name;
    document.getElementById('info-type').textContent    = pet.type || '—';
    document.getElementById('info-tracker').textContent = pet.trackerId || '—';

    // Init map & socket
    if (!map) initMap();
    
    // Explicitly invalidate size after display is un-hidden
    setTimeout(() => { if (map) map.invalidateSize(); }, 200);

    connectWebSocket(pet.trackerId);
    loadPetZones(pet.id);
    loadAlerts();
    startUserTracking();
  }

  function showSelector() {
    if (socket) socket.disconnect();
    document.getElementById('map-view').classList.remove('active');
    document.getElementById('pet-selector').style.display = 'block';
    history.pushState({}, '', 'index.php');
    // Reset status
    document.getElementById('status-dot').className  = 'status-dot dot-offline';
    document.getElementById('status-text').textContent = 'Connecting...';
    document.getElementById('connect-btn').classList.remove('d-none');
    document.getElementById('disconnect-btn').classList.add('d-none');
    resetInfoPanel();
    resetTrackerActions();
  }

  function resetInfoPanel() {
    ['latitude','longitude','altitude','accuracy','battery','sensor'].forEach(id => {
      document.getElementById(id).textContent = '—';
    });
    document.getElementById('last-update').textContent = 'Never';
    showLastGood(null, null);
    currentPetPos = null;
    lastRoutedUserPos = null;
    lastRoutedPetPos = null;
    if (connectionLine && map) {
      map.removeLayer(connectionLine);
      connectionLine = null;
    }
  }

  // Back button
  document.getElementById('btn-back').addEventListener('click', function(e) {
    e.preventDefault();
    showSelector();
  });

  // Browser back/forward
  window.addEventListener('popstate', function(e) {
    if (e.state && e.state.petId) {
      selectPet(e.state.petId);
    } else {
      showSelector();
    }
  });

  // Center buttons
  document.getElementById('btn-center-pet').addEventListener('click', () => {
    if (currentPetPos && map) {
      map.flyTo(currentPetPos, APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
    } else {
      showToast('Waiting for pet location...', 'info');
    }
  });

  document.getElementById('btn-center-me').addEventListener('click', () => {
    if (currentUserPos && map) {
      map.flyTo(currentUserPos, APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
    } else {
      showToast(window.isSecureContext
        ? 'Getting your location... make sure location permission is allowed.'
        : 'Your location only works on https:// or http://localhost. Open the site as http://localhost/pawsandpixels on this computer.', 'warning');
    }
  });

  // ── Directions to pet toggle ──
  function applyDirectionsButton() {
    document.getElementById('btn-directions').classList.toggle('active', showDirections);
    document.getElementById('directions-legend').classList.toggle('d-none', !showDirections);
  }
  applyDirectionsButton();

  document.getElementById('btn-directions').addEventListener('click', () => {
    showDirections = !showDirections;
    try { localStorage.setItem('showDirections', showDirections ? '1' : '0'); } catch (e) {}
    applyDirectionsButton();

    if (showDirections) {
      lastRoutedUserPos = null;
      lastRoutedPetPos = null;
      if (!currentUserPos) showToast('Set your location first (person or pin button on the map) to see directions.', 'warning');
      else if (!currentPetPos) showToast('Waiting for pet location...', 'info');
      updateConnectionLine();
    } else if (connectionLine && map) {
      map.removeLayer(connectionLine);
      connectionLine = null;
    }
  });

  // ═══════════════════════════════════════════════════════════════
  //  MAP
  // ═══════════════════════════════════════════════════════════════
  function initMap() {
    map = L.map('map').setView([APP_CONFIG.mapLat, APP_CONFIG.mapLng], APP_CONFIG.mapZoom);
    L.tileLayer(APP_CONFIG.mapTiles, {
      attribution: APP_CONFIG.mapCredit
    }).addTo(map);
    setTimeout(() => map.invalidateSize(), 300);

    map.on('click', e => {
      if (!pickingLocation) return;
      stopPickingLocation();
      setManualLocation(e.latlng.lat, e.latlng.lng);
      showToast('Your location is saved. Drag the blue dot to adjust it.', 'success');
    });
  }

  let userAccuracy = null;        // metres, from the browser
  let userAccuracyCircle = null;
  let warnedLowAccuracy = false;
  let userWatchId = null;

  // ── Manually pinned location (for PCs without GPS/Wi-Fi) ──────────
  const MANUAL_LOC_KEY = 'pp_manual_location';
  let manualLocation = null;     // [lat, lng] or null
  let pickingLocation = false;
  try {
    const saved = JSON.parse(localStorage.getItem(MANUAL_LOC_KEY) || 'null');
    if (saved && isFinite(saved.lat) && isFinite(saved.lng)) manualLocation = [saved.lat, saved.lng];
  } catch (_) {}

  function setManualLocation(lat, lng) {
    manualLocation = [lat, lng];
    try { localStorage.setItem(MANUAL_LOC_KEY, JSON.stringify({ lat, lng })); } catch (_) {}
    userAccuracy = null;
    if (userAccuracyCircle) { map.removeLayer(userAccuracyCircle); userAccuracyCircle = null; }
    currentUserPos = [lat, lng];
    updateUserMarker(lat, lng);
    document.getElementById('btn-set-location').classList.add('active');
  }

  function clearManualLocation() {
    manualLocation = null;
    try { localStorage.removeItem(MANUAL_LOC_KEY); } catch (_) {}
    document.getElementById('btn-set-location').classList.remove('active');
    if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
    currentUserPos = null;
    userAccuracy = null;
    warnedLowAccuracy = true;   // they already know the automatic one is rough
    if (userWatchId !== null) { navigator.geolocation.clearWatch(userWatchId); userWatchId = null; }
    startUserTracking();
    showToast('Using automatic location again', 'info');
  }

  function startPickingLocation() {
    pickingLocation = true;
    document.getElementById('map').classList.add('picking-location');
    document.getElementById('btn-set-location').classList.add('active');
    showToast('Click on the map where you are (Esc to cancel)', 'info');
  }

  function stopPickingLocation() {
    pickingLocation = false;
    document.getElementById('map').classList.remove('picking-location');
    if (!manualLocation) document.getElementById('btn-set-location').classList.remove('active');
  }

  document.getElementById('btn-set-location').addEventListener('click', () => {
    pickingLocation ? stopPickingLocation() : startPickingLocation();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pickingLocation) stopPickingLocation(); });

  function startUserTracking() {
    if (manualLocation && map) {
      if (!userMarker) setManualLocation(manualLocation[0], manualLocation[1]);
      return;
    }
    if (!("geolocation" in navigator)) return;
    if (!window.isSecureContext) {
      // Browsers only give location on https:// or http://localhost
      console.warn('Location needs HTTPS or localhost; current page is', location.origin);
      return;
    }
    if (userWatchId !== null) return;   // already watching
    userWatchId = navigator.geolocation.watchPosition(
      position => {
        if (manualLocation) return;   // user pinned their location by hand
        const acc = Math.round(position.coords.accuracy);
        // Ignore a reading much worse than the one we already have (e.g. a Wi-Fi/IP guess after a GPS fix)
        if (userAccuracy !== null && acc > userAccuracy * 3 && acc > 100) return;
        userAccuracy = acc;
        currentUserPos = [position.coords.latitude, position.coords.longitude];
        updateUserMarker(currentUserPos[0], currentUserPos[1]);
        if (acc > 500 && !warnedLowAccuracy) {
          warnedLowAccuracy = true;
          showToast(`Your location is only approximate (±${acc >= 1000 ? (acc/1000).toFixed(1) + ' km' : acc + ' m'}). Computers without GPS guess from Wi-Fi/internet. Tap 📍 on the map to set your location by hand.`, 'warning');
        }
      },
      err => console.warn('User location error:', err.message),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }

  function updateUserMarker(lat, lng) {
    if (!map) return;
    if (!userMarker) {
      const icon = L.divIcon({
        html: `<div style="background:#0d6efd;width:18px;height:18px;border-radius:50%;border:3px solid white;box-shadow:0 0 10px rgba(13,110,253,0.6);"></div>`,
        iconSize: [18,18], iconAnchor: [9,9], className: ''
      });
      userMarker = L.marker([lat, lng], { icon, draggable: !!manualLocation }).addTo(map);
      userMarker.on('dragend', () => {
        const p = userMarker.getLatLng();
        setManualLocation(p.lat, p.lng);
      });
        
      userMarker.on('click', () => {
        map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
      });
    } else {
      userMarker.setLatLng([lat, lng]);
      userMarker.off('click').on('click', () => {
        map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
      });
    }
    // Shaded circle = how far off your real position might be
    if (userAccuracy) {
      if (!userAccuracyCircle) {
        userAccuracyCircle = L.circle([lat, lng], { radius: userAccuracy, color: '#0d6efd', weight: 1, fillOpacity: .1, interactive: false }).addTo(map);
      } else {
        userAccuracyCircle.setLatLng([lat, lng]).setRadius(userAccuracy);
      }
    }
    const accText = userAccuracy ? (userAccuracy >= 1000 ? `±${(userAccuracy/1000).toFixed(1)} km` : `±${userAccuracy} m`) : '';
    if (manualLocation) {
      if (userMarker.dragging) userMarker.dragging.enable();
      userMarker.bindPopup(`<strong>Your Location</strong><br><small>Set by you. Drag the dot to adjust.</small><br>
        <a href="#" onclick="clearManualLocation(); return false;">Use automatic location</a>`);
    } else {
      if (userMarker.dragging) userMarker.dragging.disable();
      userMarker.bindPopup(`<strong>Your Location</strong>${accText ? `<br><small>Accurate to ${accText}</small>` : ''}`);
    }
    updateConnectionLine();
  }

  // ── Last known good position ──
  // While the newest fix is weak (worse than APP_CONFIG.weakSignalMeters), also pin the last fix that had a good signal,
  // so the owner knows where the pet reliably was. The server sends it as data.lastGood.
  let lastGoodMarker = null;
  let lastGoodPos = null;

  function showLastGood(good, loc) {
    const btn  = document.getElementById('last-good');
    const acc  = document.getElementById('accuracy');
    const weak = !!loc && (loc.pos_uncertainty || 0) > APP_CONFIG.weakSignalMeters;
    if (acc) acc.classList.toggle('weak', weak);

    lastGoodPos = good;
    if (btn) {
      btn.textContent = good
        ? `${new Date(good.time * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} (±${good.accuracy} m)`
        : '—';
      btn.disabled = !good;
    }

    // Only pin it when the current fix is weak and the good one is a different, older fix
    if (!map || !weak || !good || good.time === loc.time) {
      if (lastGoodMarker) { map.removeLayer(lastGoodMarker); lastGoodMarker = null; }
      return;
    }
    const label = `<strong>Last known good position</strong><br>
      <small>${new Date(good.time * 1000).toLocaleString()}, ±${good.accuracy} m<br>
      The current signal is weak (±${Math.round(loc.pos_uncertainty)} m).</small>`;
    if (!lastGoodMarker) {
      lastGoodMarker = L.marker([good.lat, good.lng], {
        icon: L.divIcon({
          html: `<div style="background:#16a34a;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.35)">✔</div>`,
          iconSize: [28, 28], iconAnchor: [14, 14], className: ''
        }),
        zIndexOffset: 500
      }).addTo(map).bindPopup(label);
    } else {
      lastGoodMarker.setLatLng([good.lat, good.lng]).setPopupContent(label);
    }
  }

  document.getElementById('last-good').addEventListener('click', () => {
    if (!lastGoodPos || !map) return;
    map.flyTo([lastGoodPos.lat, lastGoodPos.lng], APP_CONFIG.mapCloseZoom, { duration: 1 });
    if (lastGoodMarker) lastGoodMarker.openPopup();
  });

  async function loadPetZones(petId) {
    petZones = [];
    paintLiveMarker();
    try {
      const r = await API.get('/geofence');
      if (activePet?.id !== petId) return;   // another pet was opened meanwhile
      petZones = (r.data || []).filter(z => String(z.petId) === String(petId) && z.isActive);
    } catch (_) {}   // the marker keeps the brand color
    paintLiveMarker();
  }

  // Green = inside at least one safe zone, red = outside all of them, brand color = no zones or no position yet
  function liveColor() {
    if (!petZones.length || !currentPetPos) return APP_CONFIG.colorPrimary;
    return zoneColor(petZones.find(z => zoneContains(z, ...currentPetPos)) || petZones[0], currentPetPos);
  }

  function paintLiveMarker() {
    marker?.getElement()?.querySelector('.pet-marker').style.setProperty('--live-color', liveColor());
  }

  // Pet marker; while LIVE is running its circle, pulsing ring and "LIVE" tag are in liveColor()
  function petMarkerIcon() {
    const live = liveState === 'active';
    return L.divIcon({
      html: `<div class="pet-marker" style="--live-color:${liveColor()}">${live ? '<span class="live-ring"></span><span class="live-tag">LIVE</span>' : ''}
               <div class="map-tag"><i class="paw" aria-hidden="true"></i></div></div>`,
      iconSize: [34,34], iconAnchor: [17,17], popupAnchor: [0,-24], className: ''
    });
  }

  // Glide the marker to its new spot instead of jumping, so movement is easy to follow
  let markerAnim = null;
  function glideMarker(to) {
    const from = marker.getLatLng();
    clearTimeout(markerAnim);
    // Far jump, or page in the background: place it directly
    if (document.hidden || map.distance(from, to) > 2000) { marker.setLatLng(to); return; }
    // A timer (not requestAnimationFrame, which some browsers pause) and elapsed time, so it always finishes
    const start = Date.now(), ms = 1000;
    const step = () => {
      const k = Math.min(1, (Date.now() - start) / ms);
      marker.setLatLng([from.lat + (to[0] - from.lat) * k, from.lng + (to[1] - from.lng) * k]);
      if (k < 1) markerAnim = setTimeout(step, 30);
    };
    step();
  }

  function updateMapMarker(lat, lng, petName) {
    if (!marker) {
      const icon = petMarkerIcon();
      marker = L.marker([lat, lng], { icon, zIndexOffset: 600 })
        .addTo(map)
        .bindPopup(`<strong>${escHtml(petName)}</strong>`)
        .openPopup();
        
      marker.on('click', () => {
        map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
      });
        
      // Fly to pet on first load (not when we opened from an alert: then the alert spot stays in view)
      if (!alertSpot) map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom - 2, { animate: true, duration: 1.5 });
    } else {
      glideMarker([lat, lng]);
      marker.off('click').on('click', () => {
        map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom, { animate: true, duration: 1.0 });
      });
    }
    currentPetPos = [lat, lng];
    paintLiveMarker();
    updateConnectionLine();
  }

  async function updateConnectionLine() {
    // Off by default: nothing is drawn or sent to the routing service unless 🧭 is on
    if (!showDirections || !currentUserPos || !currentPetPos || !map || isRouting) return;
    
    // Only fetch new walking route if they moved more than 10 meters to avoid spamming the API
    if (lastRoutedUserPos && lastRoutedPetPos) {
       const userDist = map.distance(currentUserPos, lastRoutedUserPos);
       const petDist = map.distance(currentPetPos, lastRoutedPetPos);
       if (userDist < 10 && petDist < 10) return;
    }
    
    lastRoutedUserPos = [...currentUserPos];
    lastRoutedPetPos = [...currentPetPos];
    isRouting = true;

    try {
      // OSRM coordinates are formatted as {longitude},{latitude}
      const uLng = currentUserPos[1], uLat = currentUserPos[0];
      const pLng = currentPetPos[1],  pLat = currentPetPos[0];
      const url = `${APP_CONFIG.directionsUrl}/${uLng},${uLat};${pLng},${pLat}?overview=full&geometries=geojson`;
      
      const res = await fetch(url);
      const data = await res.json();
      
      // Turned off while the route was loading → don't draw it
      if (!showDirections) return;

      if (data.routes && data.routes.length > 0) {
        // GeoJSON returns [lng, lat], Leaflet needs [lat, lng]
        const coords = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
        drawConnectionLine(coords,
          `Suggested walking route to ${activePet?.name || 'pet'}, ${fmtMeters(data.routes[0].distance)}`);
      }
    } catch (e) {
      console.warn("Walking route failed, fallback to straight line", e);
      if (showDirections) {
        drawConnectionLine([currentUserPos, currentPetPos],
          `Straight-line distance (route unavailable), ${fmtMeters(map.distance(currentUserPos, currentPetPos))}`);
      }
    } finally {
      isRouting = false;
    }
  }

  function drawConnectionLine(coords, label) {
    if (connectionLine) {
      connectionLine.setLatLngs(coords);
    } else {
      connectionLine = L.polyline(coords, {
        color: '#0d6efd',
        weight: 5,
        dashArray: '10, 10',
        opacity: 0.8
      }).addTo(map);
    }
    connectionLine.unbindTooltip().bindTooltip(label, { sticky: true });
  }

  function fmtMeters(m) {
    return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
  }

  // ═══════════════════════════════════════════════════════════════
  //  SOCKET
  // ═══════════════════════════════════════════════════════════════
  function setStatus(text, online) {
    document.getElementById('status-dot').className = 'status-dot ' + (online ? 'dot-online' : 'dot-offline');
    document.getElementById('status-text').textContent = text;
  }

  function connectWebSocket(trackerId) {
    if (socket) { socket.disconnect(); socket = null; }

    socket = openTrackerSocket();

    socket.on('connect', () => {
      // Only our own server is reached here; 'tracker-status' says whether the tracker itself is real
      setStatus('Checking tracker…', false);
      document.getElementById('connect-btn').classList.add('d-none');
      document.getElementById('disconnect-btn').classList.remove('d-none');
      // Tell the server which tracker we want
      socket.emit('subscribe-tracker', { trackerId });
      // Send location if we already have it
      if (currentUserPos) {
        socket.emit('update-client-location', { lat: currentUserPos[0], lng: currentUserPos[1] });
      }
    });

    socket.on('disconnect', () => {
      showToast('Disconnected from tracker', 'warning');
      document.getElementById('status-dot').className  = 'status-dot dot-offline';
      document.getElementById('status-text').textContent = 'Disconnected';
      document.getElementById('connect-btn').classList.remove('d-none');
      document.getElementById('disconnect-btn').classList.add('d-none');
    });

    // Server refused the connection (not logged in) or isn't running
    socket.on('connect_error', err => {
      const login = /login/i.test(err.message || '');
      document.getElementById('status-dot').className  = 'status-dot dot-offline';
      document.getElementById('status-text').textContent = login ? 'Log in again' : 'Server offline';
      document.getElementById('connect-btn').classList.remove('d-none');
      document.getElementById('disconnect-btn').classList.add('d-none');
      if (login) { socket.disconnect(); showToast('Your login has expired. Please log in again.', 'warning'); }
    });

    // Server's answer: 'found' | 'not-found' (no such tracker on the Tractive account) | 'unavailable' (not logged in to Tractive)
    socket.on('tracker-status', ({ state }) => {
      if (state === 'found') {
        setStatus('Connected', true);
        showToast('Connected to tracker', 'success');
      } else if (state === 'not-found') {
        setStatus('Tracker not found', false);
        showToast(`No tracker found with ID "${trackerId}". Check the Tracker ID in Edit Pet.`, 'warning');
      } else {
        setStatus('Tracker unavailable', false);
        showToast('The tracker service is not available right now.', 'warning');
      }
    });

    socket.on('tracker-location', (data) => {
      const { location, hardware } = data;
      if (!location || !location.latlong) return;
      // Only this pet's own tracker (the server already limits it; this is a second check)
      if (String(data.trackerId).toUpperCase() !== String(trackerId).toUpperCase()) return;
      setStatus('Connected', true);   // a position proves it, even after 'unavailable'

      const [lat, lng] = location.latlong;
      document.getElementById('latitude').textContent  = lat.toFixed(5);
      document.getElementById('longitude').textContent = lng.toFixed(5);
      document.getElementById('altitude').textContent  = (location.altitude ?? '—') + ' m';
      document.getElementById('accuracy').textContent  = '±' + location.pos_uncertainty + ' m';
      document.getElementById('battery').textContent   = (hardware?.battery_level ?? '—') + '%';
      document.getElementById('sensor').textContent    = location.sensor_used ?? '—';

      const t = new Date(location.time * 1000);
      document.getElementById('last-update').textContent = t.toLocaleTimeString();

      updateMapMarker(lat, lng, activePet?.name || 'Pet');
      showLastGood(data.lastGood, location);
      addToLiveTrail(lat, lng, location.time);
    });

    // LIVE mode state from the server: 'off' | 'pending' (waiting for the tracker to wake) | 'active'
    socket.on('live-status', data => {
      if (String(data.trackerId).toUpperCase() !== String(trackerId).toUpperCase()) return;
      applyLiveState(data.state);
    });

    socket.on('tracker-error', err => showToast(err.message || 'Tracker error', 'danger'));

    // Weak / restored GPS signal notice from server.js
    socket.on('signal-alert', data => GeofenceNotify.show(data));
    socket.on('qr-scan', data => GeofenceNotify.show(data));        // a finder scanned the QR tag

    socket.on('geofence-alert', data => {
      // data = { type: 'exit'|'entry', petId, petName, geofenceName, message }
      GeofenceNotify.show(data);
      loadAlerts();
    });

    document.getElementById('connect-btn').onclick    = () => connectWebSocket(trackerId);
    document.getElementById('disconnect-btn').onclick = () => { if (socket) socket.disconnect(); };
  }

  // ═══════════════════════════════════════════════════════════════
  //  TRACKER ACTIONS: LIGHT / SOUND / FENCE / HISTORY
  // ═══════════════════════════════════════════════════════════════
  // Requests go through Apache (api/tracker.php), which forwards them to the
  // Node server on port 3002. Works from this PC and from phones on the LAN.
  const TRACKER_PROXY = 'api/tracker.php';
  const actionState = { sound: false, live: false };
  // History state
  const hist = { points: [], layers: null, from: 0, to: 0, showPoints: true, showLine: true };

  // Returns the pet's tracker ID if it looks like a real Tractive ID, else warns and returns null.
  function validTrackerId() {
    const id = (activePet?.trackerId || '').trim();
    if (!id) { showToast('This pet has no tracker linked. Edit the pet and add its Tracker ID.', 'warning'); return null; }
    if (!/^[A-Za-z0-9]+$/.test(id)) {
      showToast(`"${id}" is not a valid Tractive tracker ID (letters and numbers only, e.g. ABCD1234). Edit the pet to fix it.`, 'danger');
      return null;
    }
    return id.toUpperCase();
  }

  async function trackerCall(path) {
    const [p, qs] = path.split('?');
    // The proxy checks the login and that this tracker belongs to one of your pets
    const res  = await fetch(`${TRACKER_PROXY}?path=${encodeURIComponent(p)}${qs ? '&' + qs : ''}`,
                             { headers: { 'Authorization': 'Bearer ' + (Auth.getToken() || '') } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || data.message || `Server error ${res.status}`);
    return data;
  }

  async function toggleTrackerFeature(feature) {
    const trackerId = validTrackerId();
    if (!trackerId) return;
    const btn  = document.getElementById(`btn-${feature}`);
    const turnOn = !actionState[feature];
    btn.disabled = true;
    try {
      const data = await trackerCall(`/tracker/${trackerId}/${feature}/${turnOn ? 'on' : 'off'}`);
      if (feature === 'live') {
        // The server keeps LIVE on (no time limit) until you switch it off; it also tells us when it is really running
        applyLiveState(data.liveState || (turnOn ? 'pending' : 'off'));
        showToast(turnOn
          ? 'LIVE requested. The tracker starts sending its position every few seconds the next time it checks in (this can take a few minutes; the button shows "● LIVE" when it starts). It stays on until you press Go Live again.'
          : 'LIVE mode off: back to normal updates.', 'success');
      } else {
        actionState[feature] = turnOn;
        btn.classList.toggle('active', turnOn);
        setActionState(feature, turnOn);
        const label = 'Sound';
        showToast(`${label} ${turnOn ? 'turned on' : 'turned off'}. The tracker must be online to respond.`, 'success');
      }
    } catch (e) {
      showToast(`Could not change ${feature}: ${e.message}`, 'danger');
    } finally {
      btn.disabled = false;
    }
  }

  const ACTION_STATE_TEXT = {
    sound:   ['Find my pet', 'Playing…'],
    live:    ['Normal updates', 'Every few seconds'],
    history: ['View past routes', 'Showing route']
  };

  // ── LIVE mode: button state, LIVE badge and trail ──
  let liveState = 'off';
  let liveTrail = [], liveTrailLine = null, liveTrailLastTime = 0;
  const LIVE_STATE_TEXT = { off: 'Normal updates', pending: 'Waking tracker…', active: '● LIVE' };

  function applyLiveState(state) {
    const was = liveState;
    liveState = state;
    actionState.live = state !== 'off';
    document.getElementById('btn-live').classList.toggle('active', state !== 'off');
    const el = document.getElementById('state-live');
    if (el) el.textContent = LIVE_STATE_TEXT[state] || LIVE_STATE_TEXT.off;
    if (marker) marker.setIcon(petMarkerIcon());
    if (state === 'active' && was === 'pending') showToast('LIVE is running: positions now update every few seconds.', 'success');
    if (state === 'off') clearLiveTrail();
  }

  // Red line through every position received while LIVE is on
  function addToLiveTrail(lat, lng, time) {
    if (liveState === 'off' || !map || time === liveTrailLastTime) return;
    liveTrailLastTime = time;
    liveTrail.push([lat, lng]);
    if (liveTrail.length > APP_CONFIG.liveTrailPoints) liveTrail.shift();
    if (!liveTrailLine) {
      liveTrailLine = L.polyline(liveTrail, { color: '#ef4444', weight: 4, opacity: .85, lineJoin: 'round' }).addTo(map);
    } else {
      liveTrailLine.setLatLngs(liveTrail);
    }
  }

  function clearLiveTrail() {
    if (liveTrailLine && map) map.removeLayer(liveTrailLine);
    liveTrailLine = null; liveTrail = []; liveTrailLastTime = 0;
  }

  function setActionState(feature, on) {
    const el = document.getElementById(`state-${feature}`);
    if (el) el.textContent = ACTION_STATE_TEXT[feature][on ? 1 : 0];
  }

  function resetTrackerActions() {
    setActionState('sound', false);
    actionState.sound = false;
    document.getElementById('btn-sound').classList.remove('active');
    applyLiveState('off');   // the server sends the real LIVE state for the newly selected pet
    closeHistory();
  }

  // ── HISTORY ─────────────────────────────────────────────────────
  const pad = n => String(n).padStart(2, '0');
  // Date -> value for <input type="datetime-local"> (local time)
  const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtTime = t => new Date(t * 1000).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });

  // from/to are optional Dates (used when opening from an alert); default is today so far
  function openHistory(from, to) {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    document.getElementById('hb-from').value = toLocalInput(from || midnight);
    document.getElementById('hb-to').value   = toLocalInput(to || now);
    document.getElementById('history-bar').classList.add('show');
    document.getElementById('btn-history').classList.add('active');
    setActionState('history', true);
    setTimeout(() => map && map.invalidateSize(), 50);
    return reloadHistory();
  }

  function closeHistory() {
    clearHistoryLayers();
    hist.points = [];
    document.getElementById('history-bar').classList.remove('show');
    document.getElementById('btn-history').classList.remove('active');
    setActionState('history', false);
    setTimeout(() => map && map.invalidateSize(), 50);
  }

  function clearHistoryLayers() {
    if (hist.layers && map) Object.values(hist.layers).forEach(l => map.removeLayer(l));
    hist.layers = null;
  }

  function reloadHistory() {
    const fromVal = document.getElementById('hb-from').value;
    const toVal   = document.getElementById('hb-to').value;
    if (!fromVal || !toVal) return;
    const from = Math.floor(new Date(fromVal).getTime() / 1000);
    const to   = Math.floor(new Date(toVal).getTime() / 1000);
    // Stop the pickers from offering an impossible range
    document.getElementById('hb-to').min   = fromVal;
    document.getElementById('hb-from').max = toVal;
    if (from >= to) {
      clearHistoryLayers();
      hist.points = [];
      document.getElementById('hb-slider').disabled = true;
      document.getElementById('hb-info').textContent = '"From" must be earlier than "To". Pick a later "To" date.';
      return;
    }
    return loadHistory(from, to);
  }

  async function loadHistory(from, to) {
    const trackerId = validTrackerId();
    if (!trackerId) return;
    const info   = document.getElementById('hb-info');
    const slider = document.getElementById('hb-slider');
    info.textContent = 'Loading…';
    slider.disabled = true;
    try {
      const data = await trackerCall(`/tracker/${trackerId}/history?from=${from}&to=${to}`);
      clearHistoryLayers();
      hist.points = data.points || [];
      hist.from = from; hist.to = to;
      if (!hist.points.length) {
        slider.max = 0; slider.value = 0;
        slider.style.setProperty('--pct', '0%');
        document.getElementById('hb-start-time').textContent = '—';
        document.getElementById('hb-end-time').textContent = '—';
        info.textContent = 'No positions recorded in this time range.';
        return;
      }
      drawHistory();
    } catch (e) {
      info.textContent = 'Could not load history.';
      showToast(`History failed: ${e.message}`, 'danger');
    }
  }

  function drawHistory() {
    const pts = hist.points;
    const latlngs = pts.map(p => [p.lat, p.lng]);
    const renderer = L.canvas({ padding: 0.5 });

    const fullLine = L.polyline(latlngs, { color: '#a3a6c4', weight: 3, opacity: .6, dashArray: '6 6' });
    const progress = L.polyline(latlngs, { color: APP_CONFIG.colorSecondary, weight: 5, opacity: .95 });
    const points = L.layerGroup(pts.map(p =>
      L.circleMarker([p.lat, p.lng], { renderer, radius: 4, color: 'white', weight: 1, fillColor: APP_CONFIG.colorPrimary, fillOpacity: 1 })
        .bindPopup(`${fmtTime(p.time)}${p.speed != null ? `<br>${Math.round(p.speed)} km/h` : ''}`)
    ));
    const startDot = L.circleMarker(latlngs[0], { radius: 7, color: 'white', weight: 2, fillColor: '#28a745', fillOpacity: 1 })
      .bindPopup(`Start<br>${fmtTime(pts[0].time)}`);
    const cursor = L.marker(latlngs[latlngs.length - 1], {
      zIndexOffset: 1000,
      icon: L.divIcon({
        className: '', iconSize: [26, 26], iconAnchor: [13, 13],
        html: '<div class="map-tag" style="width:26px;height:26px;font-size:11px"><i class="paw" aria-hidden="true"></i></div>'
      })
    });

    hist.layers = { fullLine, progress, points, startDot, cursor };
    applyHistoryVisibility();
    startDot.addTo(map); cursor.addTo(map);
    map.fitBounds(fullLine.getBounds(), { padding: [40, 40] });

    const slider = document.getElementById('hb-slider');
    slider.max = pts.length - 1;
    slider.value = pts.length - 1;
    slider.disabled = pts.length < 2;
    document.getElementById('hb-start-time').textContent = fmtTime(pts[0].time);
    document.getElementById('hb-end-time').textContent   = fmtTime(pts[pts.length - 1].time);
    scrubTo(pts.length - 1);
  }

  function applyHistoryVisibility() {
    if (!hist.layers) return;
    const { fullLine, progress, points } = hist.layers;
    [fullLine, progress].forEach(l => hist.showLine ? l.addTo(map) : map.removeLayer(l));
    hist.showPoints ? points.addTo(map) : map.removeLayer(points);
  }

  // Move the paw cursor to point #idx and draw the path up to it
  function scrubTo(idx) {
    const pts = hist.points;
    if (!pts.length || !hist.layers) return;
    idx = Math.max(0, Math.min(idx, pts.length - 1));
    const latlngs = pts.slice(0, idx + 1).map(p => [p.lat, p.lng]);
    hist.layers.progress.setLatLngs(latlngs);
    hist.layers.cursor.setLatLng([pts[idx].lat, pts[idx].lng]);

    let meters = 0;
    for (let i = 1; i < latlngs.length; i++) meters += map.distance(latlngs[i - 1], latlngs[i]);
    const dist = meters >= 1000 ? (meters / 1000).toFixed(2) + ' km' : Math.round(meters) + ' m';
    const slider = document.getElementById('hb-slider');
    slider.style.setProperty('--pct', pts.length > 1 ? (idx / (pts.length - 1) * 100) + '%' : '100%');
    document.getElementById('hb-info').innerHTML =
      `<span class="hb-chip"><i class="bi bi-clock"></i>${escHtml(fmtTime(pts[idx].time))}</span>` +
      `<span class="hb-chip"><i class="bi bi-geo-alt"></i>Point ${idx + 1} of ${pts.length}</span>` +
      `<span class="hb-chip"><i class="bi bi-signpost-2"></i>${dist} travelled</span>`;
  }

  function downloadHistoryGpx() {
    if (!hist.points.length) { showToast('No history to download', 'warning'); return; }
    const name = (activePet?.name || 'pet').replace(/[^\w-]+/g, '_');
    const trkpts = hist.points.map(p =>
      `      <trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.time * 1000).toISOString()}</time></trkpt>`
    ).join('\n');
    const gpx = `<${'?'}xml version="1.0" encoding="UTF-8"${'?'}>
<gpx version="1.1" creator="${escHtml(APP_CONFIG.siteName)}" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escHtml(activePet?.name || 'Pet')} history</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
    const day = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
    a.download = `${name}_history_${day(hist.from)}_to_${day(hist.to)}.gpx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  document.getElementById('btn-sound').onclick = () => toggleTrackerFeature('sound');
  document.getElementById('btn-live').onclick  = () => toggleTrackerFeature('live');
  document.getElementById('btn-fence').onclick = (e) => {
    e.preventDefault();
    window.location.href = activePet ? `geofence.php?pet=${activePet.id}` : 'geofence.php';
  };
  document.getElementById('btn-history').onclick = () => {
    document.getElementById('history-bar').classList.contains('show') ? closeHistory() : openHistory();
  };
  document.getElementById('hb-close').onclick = closeHistory;
  document.getElementById('hb-from').onchange = reloadHistory;
  document.getElementById('hb-to').onchange   = reloadHistory;
  // Clicking the blue calendar icon (or the date text) opens the date/time picker
  document.querySelectorAll('.hb-date').forEach(label => {
    label.addEventListener('click', e => {
      const input = label.querySelector('input');
      e.preventDefault();
      try { input.showPicker(); } catch (_) { input.focus(); }
    });
  });
  document.getElementById('hb-slider').oninput = e => scrubTo(parseInt(e.target.value));
  document.getElementById('hb-points').onclick = e => {
    hist.showPoints = !hist.showPoints;
    e.currentTarget.classList.toggle('on', hist.showPoints);
    applyHistoryVisibility();
  };
  document.getElementById('hb-line').onclick = e => {
    hist.showLine = !hist.showLine;
    e.currentTarget.classList.toggle('on', hist.showLine);
    applyHistoryVisibility();
  };
  document.getElementById('hb-download').onclick = downloadHistoryGpx;

  // ═══════════════════════════════════════════════════════════════
  //  TOASTS
  // ═══════════════════════════════════════════════════════════════
  function showToast(message, type = 'info') {
    const icons   = { success:'✓', danger:'✕', warning:'⚠', info:'ℹ' };
    const colors  = {
      success: 'var(--ok-solid)',
      danger:  'var(--bad-solid)',
      warning: 'var(--warn-solid)',
      info:    'var(--line-strong)'
    };
    Toastify({
      text: `${icons[type]} ${message}`,
      duration: APP_CONFIG.toastSeconds * (type === 'success' ? 1000 : 1500),   // problems stay longer
      gravity: 'top', position: 'right', stopOnFocus: true,
      style: { background: colors[type] }
    }).showToast();
  }

  // ═══════════════════════════════════════════════════════════════
  //  GEOFENCE ALERTS
  // ═══════════════════════════════════════════════════════════════
  async function loadAlerts() {
    try {
      const result = await API.get('/geofence/alerts');
      if (result.status !== 200) return;
      const unread = result.data.filter(a => !a.isRead).length;
      const badge  = document.getElementById('alert-badge');
      if (badge) { unread > 0 ? (badge.classList.remove('d-none'), badge.textContent = unread) : badge.classList.add('d-none'); }
      renderAlerts(result.data);
    } catch(e) { console.error('loadAlerts:', e); }
  }

  function renderAlerts(alerts) {
    const el = document.getElementById('alerts-container');
    if (!alerts.length) { el.innerHTML = '<div class="text-center py-4 text-muted"><p>No alerts</p></div>'; return; }
    el.innerHTML = alerts.map(a => {
      const date  = new Date(a.createdAt).toLocaleString();
      const icon  = `<i class="bi bi-${a.alertType === 'exit' ? 'box-arrow-right' : 'house-check'}"></i>`;
      const color = a.alertType === 'exit' ? 'danger' : 'success';
      return `<div class="alert alert-${color} ${a.isRead?'opacity-50':''} mb-2">
        <div class="d-flex justify-content-between align-items-start">
          <div><strong>${icon} ${a.alertType === 'exit' ? 'Exited' : 'Entered'} Geofence</strong>
          <p class="mb-1">${escHtml(a.message)}</p><small class="text-muted">${date}</small></div>
          ${!a.isRead ? `<button class="btn btn-sm btn-outline-secondary" onclick="markAlertRead(${a.id})">✓</button>` : ''}
        </div></div>`;
    }).join('');
  }

  function showAlerts() { new bootstrap.Modal(document.getElementById('alertsModal')).show(); }

  async function markAlertRead(id)  { await markRead(id); }
  async function markAllAlertsRead(){ if (await markRead('all')) showToast('All alerts marked as read','success'); }
  async function markRead(which) {
    try {
      const r = await API.patch(`/geofence/alerts?read=${which}`);
      if (r.status !== 200) throw new Error(r.message || 'Server error');
      loadAlerts();
      if (window.AlertBell) AlertBell.refresh();   // keep the navbar bell in step
      return true;
    } catch (e) { showToast('Could not mark alert as read: ' + e.message, 'danger'); return false; }
  }

  function playAlertSound() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 800; osc.type = 'sine';
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.5);
  }

  // ═══════════════════════════════════════════════════════════════
  //  UTILS
  // ═══════════════════════════════════════════════════════════════
  function escHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ═══════════════════════════════════════════════════════════════
  //  BOOT
  // ═══════════════════════════════════════════════════════════════
  loadPetSelector();

  // If URL already has ?pet=id, go straight to map
  if (INITIAL_PET_ID) {
    if (alertSpot) {
      // Opened from the navbar alert bell: show the pet's route around the alert and pin the spot
      selectPet(INITIAL_PET_ID).then(showAlertSpot);
    } else {
      selectPet(INITIAL_PET_ID);
    }
  }

  // History from 30 min before to 30 min after the alert, plus a pin where it was triggered
  async function showAlertSpot() {
    if (!map || !activePet) return;
    const at   = alertSpot.at * 1000;
    const from = new Date(at - 30 * 60 * 1000);
    const to   = new Date(Math.min(Date.now(), at + 30 * 60 * 1000));
    await openHistory(from, to);

    const exit = alertSpot.type === 'exit';
    const qr   = alertSpot.type === 'qr';   // a finder's QR scan: the pin is where the finder was
    const pin = L.marker([alertSpot.lat, alertSpot.lng], {
      icon: L.divIcon({
        html: `<div style="background:${qr ? 'var(--action)' : exit ? 'var(--bad-solid)' : 'var(--ok-solid)'};width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;color:#fff;border:3px solid white;box-shadow:0 2px 10px rgba(0,0,0,.4)"><i class="bi bi-${qr ? 'qr-code-scan' : exit ? 'box-arrow-right' : 'house-check'}"></i></div>`,
        iconSize: [30, 30], iconAnchor: [15, 15], className: ''
      }),
      zIndexOffset: 1000
    }).addTo(map);
    const what = qr ? 'was found here (QR tag scan)'
                    : `${exit ? 'left' : 'entered'} ${escHtml(alertSpot.zone || 'a safe zone')}`;
    pin.bindPopup(`<strong>${escHtml(activePet.name)} ${what}</strong><br>
      <small>${new Date(at).toLocaleString()}</small>
      ${qr ? `<br><a href="https://www.google.com/maps/dir/?api=1&destination=${alertSpot.lat},${alertSpot.lng}" target="_blank" rel="noopener">Directions in Google Maps</a>` : ''}`).openPopup();
    map.setView([alertSpot.lat, alertSpot.lng], APP_CONFIG.mapCloseZoom - 1);
  }
