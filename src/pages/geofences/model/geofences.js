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

  Auth.checkAuth();


  // ═══════════════════════════════════════════════════════════════
  //  PET SELECTOR LOGIC (if no ?pet= in URL)
  // ═══════════════════════════════════════════════════════════════
  if (!PET_ID) {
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
            <p>Add a pet first to manage geofences.</p>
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
          <a href="geofence.php?pet=${pet.id}" class="pet-card">
            ${imgHtml}
            <div class="pet-name">${escHtml(pet.name)}</div>
            <div class="pet-type">${icon} ${escHtml(pet.type || '')}</div>
            <span class="track-badge">Manage zones</span>
          </a>`;
      });
      html += '</div>';
      container.innerHTML = html;
    }
    function escHtml(str) { return String(str||'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
    
    $(document).ready(() => loadPetSelector());
  } 
  
  // ═══════════════════════════════════════════════════════════════
  //  MAP MANAGER LOGIC (if ?pet= in URL)
  // ═══════════════════════════════════════════════════════════════
  else {
    let map, drawnItems, drawControl, activeDrawer;
    let zoneLimit = { used: 0, max: 0 };   // from GET /geofence; the server enforces it too
    let currentShape = null;
    let geofences = [];
    let activePet = null;
    
    // Tracking Support
    let socket;
    let petMarker = null;
    let userMarker = null;
    let currentPetPos = null;
    let currentUserPos = null;

    $(document).ready(async function() {
      // Fetch pet data to confirm existence & get trackerId
      try {
        const pRes = await API.get(`/pets.php?id=${PET_ID}`);
        if(pRes.status === 200) {
          activePet = pRes.data;
          renderPetBanner();
        } else {
          return showAlert('Pet not found. <a href="geofence.php">Go back</a>', 'danger');
        }
      } catch(e) {}

      initMap();
      loadGeofences();
      startUserTracking();

      if (activePet && activePet.trackerId) {
        connectWebSocket(activePet.trackerId);
      } else {
        setLiveStatus('No tracker attached', 'bad');
      }
    });

    function esc(str) { return String(str ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

    function setLiveStatus(html, state) {
      $('#map-connection-status').removeClass('ok bad').addClass(state || '').html(html);
    }

    function renderPetBanner() {
      const icon = petTypeIcon(activePet.type);
      $('#banner-name').text(`${activePet.name}'s Geofences`);
      $('#banner-avatar').html(activePet.imageUrl
        ? `<img src="${esc(activePet.imageUrl)}" class="banner-avatar" alt="">`
        : icon);
      const parts = [esc(activePet.type), esc(activePet.breed)].filter(Boolean).join(', ');
      $('#active-pet-info').html(
        `${icon} ${parts || 'Pet'}` +
        (activePet.trackerId ? `, tracker <code>${esc(activePet.trackerId)}</code>` : ', no tracker')
      );
    }

    function showAlert(message, type = 'danger') {
      const box = $('#alert-box');
      box.removeClass('d-none alert-danger alert-success alert-warning alert-info')
         .addClass('alert-' + type)
         .html(message);
      setTimeout(() => box.addClass('d-none'), APP_CONFIG.toastSeconds * 1500);
    }

    // ── MAP RENDERING ──
    function initMap() {
      map = L.map('map').setView([APP_CONFIG.mapLat, APP_CONFIG.mapLng], APP_CONFIG.mapZoom);
      L.tileLayer(APP_CONFIG.mapTiles, {
        attribution: APP_CONFIG.mapCredit
      }).addTo(map);

      drawnItems = new L.FeatureGroup();
      map.addLayer(drawnItems);

      $('#draw-circle-btn').click(() => startDrawing('circle'));
      $('#draw-polygon-btn').click(() => startDrawing('polygon'));

      $('#btn-center-pet').click(() => {
        if(currentPetPos) map.flyTo(currentPetPos, APP_CONFIG.mapCloseZoom - 2);
      });
      $('#btn-center-me').click(() => {
        if(currentUserPos) map.flyTo(currentUserPos, APP_CONFIG.mapCloseZoom - 2);
      });

      // Registered once here: one per Draw click made a leftover circle handler crash on a polygon
      map.on(L.Draw.Event.CREATED, function(e) {
        const layer = e.layer;
        const shape = e.layerType;
        currentShape = { type: shape, layer: layer };

        // Extract coordinates
        if (shape === 'circle') {
          const center = layer.getLatLng();
          const radius = layer.getRadius();
          $('#geofence-data').val(JSON.stringify({
            centerLat: center.lat,
            centerLng: center.lng,
            radius: Math.round(radius)
          }));
        } else {
          const coords = layer.getLatLngs()[0].map(ll => ({ lat: ll.lat, lng: ll.lng }));
          $('#geofence-data').val(JSON.stringify({ coordinates: coords }));
        }

        $('#geofence-shape').val(shape);
        $('#geofence-form-card').removeClass('d-none').parent().scrollTop(0);   // the panel may be scrolled past the form
        // A shape is drawn but not saved yet: warn before refresh / leaving the page
        UnsavedGuard.markDirty("You drew a safe zone but haven't saved it yet.");
        $('#form-title').text('Create Geofence');
        $('#geofence-form')[0].reset();
        $('#geofence-id').val('');

        drawnItems.addLayer(layer);
      });
    }

    const CLOSE_POLYGON_PX = 24;   // how near the first corner counts as closing the shape (finger-sized)

    function startDrawing(shape) {
      if (activeDrawer) activeDrawer.disable();   // two drawings at once would both take each click
      if (zoneLimit.max && zoneLimit.used >= zoneLimit.max) {
        return showAlert(`You can have up to ${zoneLimit.max} safe zones (across all your pets). Delete one to add another.`, 'warning');
      }

      if (shape === 'circle') {
        activeDrawer = new L.Draw.Circle(map, { shapeOptions: { color: '#3388ff' } });
      } else {
        activeDrawer = new L.Draw.Polygon(map);
        // Leaflet.draw treats a click on the first corner as a new corner on top of it, and refuses
        // with "shape edges cannot cross!". Close the shape instead.
        const addVertex = activeDrawer.addVertex;
        activeDrawer.addVertex = function (latlng) {
          const corners = this._markers;
          const near = corners.length >= 3 &&
            map.latLngToContainerPoint(corners[0].getLatLng()).distanceTo(map.latLngToContainerPoint(latlng)) <= CLOSE_POLYGON_PX;
          if (near) this._finishShape(); else addVertex.call(this, latlng);
        };
      }
      activeDrawer.enable();
    }

    // ── GEOFENCE API ──
    async function loadGeofences() {
      try {
        const result = await API.get('/geofence');
        if (result.status === 200) {
          // The limit counts all of this user's zones, on every pet
          zoneLimit = { used: result.data.length, max: result.limit };
          // Filter geofences ONLY for this pet
          geofences = result.data.filter(gf => parseInt(gf.petId) === parseInt(PET_ID));
          renderGeofenceList();
          renderGeofencesOnMap();
          updateZoneStatus();
        }
      } catch (error) {
        showAlert('Failed to load geofences', 'danger');
      }
      loadPetAlerts();
    }

    function fmtDistance(m) {
      return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
    }

    function updateZoneStatus() {
      const card = $('#zone-status').removeClass('inside outside');
      const name = activePet ? esc(activePet.name) : 'Pet';
      if (!geofences.length) {
        card.find('.status-icon').html('<i class="bi bi-map" aria-hidden="true"></i>');
        $('#zone-status-title').text('No safe zones yet');
        $('#zone-status-sub').text(`Draw a zone so you're alerted when ${activePet ? activePet.name : 'your pet'} leaves it.`);
        return;
      }
      if (!currentPetPos) return;   // keep "Waiting for location…"

      const [lat, lng] = currentPetPos;
      const inside = geofences.filter(gf => zoneContains(gf, lat, lng));
      geofences.forEach(gf => zoneLayers[gf.id]?.setStyle({ color: zoneColor(gf, currentPetPos) }));
      $('.zone-item').each(function() {
        $(this).find('.chip-here').toggleClass('d-none', !inside.some(gf => String(gf.id) === String($(this).data('id'))));
      });

      if (inside.length) {
        card.addClass('inside').find('.status-icon').html('<i class="bi bi-shield-check" aria-hidden="true"></i>');
        $('#zone-status-title').html(`${name} is inside a safe zone`);
        $('#zone-status-sub').text(inside.map(gf => gf.name).join(', '));
      } else {
        // Distance to the nearest zone edge (circles) or center (polygons)
        let nearest = null, best = Infinity;
        geofences.forEach(gf => {
          const d = gf.shape === 'circle'
            ? map.distance([lat, lng], [gf.centerLat, gf.centerLng]) - gf.radius
            : map.distance([lat, lng], L.polygon(gf.coordinates.map(c => [c.lat, c.lng])).getBounds().getCenter());
          if (d < best) { best = d; nearest = gf; }
        });
        card.addClass('outside').find('.status-icon').html('<i class="bi bi-exclamation-triangle" aria-hidden="true"></i>');
        $('#zone-status-title').html(`${name} is outside all safe zones`);
        $('#zone-status-sub').text(`About ${fmtDistance(Math.max(best, 0))} from ${nearest.name}`);
      }
    }

    function renderGeofenceList() {
      const listEl = $('#geofence-list');
      $('#zone-count').text(geofences.length);
      $('#stat-zones').text(geofences.length);
      $('#stat-exit').text(geofences.filter(g => g.alertOnExit).length);
      $('#stat-entry').text(geofences.filter(g => g.alertOnEntry).length);

      if (geofences.length === 0) {
        listEl.html(`<div class="empty-state"><div class="big"><i class="bi bi-geo-alt" aria-hidden="true"></i></div>
          No safe zones for this pet yet.<br><small>Use <strong>Draw circle</strong> or <strong>Draw polygon</strong> on the map.</small></div>`);
        return;
      }

      listEl.html(geofences.map(gf => {
        const isCircle = gf.shape === 'circle';
        const size = isCircle
          ? `${Math.round(gf.radius)} m radius`
          : `${(gf.coordinates || []).length} corners`;
        return `
          <div class="zone-item" data-id="${gf.id}" onclick="selectGeofence(${gf.id})">
            <div class="zone-icon ${isCircle ? 'circle' : 'polygon'}"><i class="bi bi-${isCircle ? 'circle' : 'pentagon'}" aria-hidden="true"></i></div>
            <div class="flex-grow-1 min-w-0">
              <div class="zone-name text-truncate">${esc(gf.name)}</div>
              <div class="zone-meta mb-1">${isCircle ? 'Circle' : 'Polygon'} with ${size}</div>
              <div>
                <span class="chip chip-here d-none">Pet here</span>
                ${gf.alertOnExit  ? '<span class="chip chip-exit">Exit alert</span>'  : ''}
                ${gf.alertOnEntry ? '<span class="chip chip-entry">Entry alert</span>' : ''}
              </div>
            </div>
            <button class="btn-zone-del" title="Delete zone" onclick="event.stopPropagation(); deleteGeofence(${gf.id})">
              <i class="bi bi-trash"></i>
            </button>
          </div>`;
      }).join(''));
    }

    const zoneLayers = {};
    function renderGeofencesOnMap() {
      drawnItems.clearLayers();
      geofences.forEach(gf => {
        let layer;
        if (gf.shape === 'circle') {
          layer = L.circle([gf.centerLat, gf.centerLng], { radius: gf.radius, color: zoneColor(gf, currentPetPos), fillOpacity: 0.2 });
        } else {
          layer = L.polygon(gf.coordinates.map(c => [c.lat, c.lng]), { color: zoneColor(gf, currentPetPos), fillOpacity: 0.2 });
        }
        layer.bindPopup(`<strong>${esc(gf.name)}</strong>`);
        layer.on('click', () => highlightZone(gf.id));
        zoneLayers[gf.id] = layer;
        drawnItems.addLayer(layer);
      });
    }

    function highlightZone(id) {
      $('.zone-item').removeClass('active');
      $(`.zone-item[data-id="${id}"]`).addClass('active');
    }

    window.selectGeofence = function(id) {
      const layer = zoneLayers[id];
      if (!layer) return;
      highlightZone(id);
      map.flyToBounds(layer.getBounds(), { padding: [40, 40], maxZoom: APP_CONFIG.mapCloseZoom });
      layer.openPopup();
    }

    // ── Recent alerts for this pet ──
    async function loadPetAlerts() {
      const el = $('#pet-alerts');
      try {
        const r = await API.get('/geofence/alerts');
        const alerts = (r.status === 200 ? r.data : []).filter(a => String(a.petId) === String(PET_ID));
        $('#alert-count').text(alerts.length);
        if (!alerts.length) {
          el.html('<div class="empty-state"><div class="big"><i class="bi bi-bell-slash" aria-hidden="true"></i></div>No alerts yet. You\'ll see exits and entries here.</div>');
          return;
        }
        el.html(alerts.slice(0, APP_CONFIG.geofenceAlertCount).map(a => `
          <div class="alert-row">
            <div class="alert-icon ${a.alertType === 'exit' ? 'exit' : 'entry'}"><i class="bi bi-${a.alertType === 'exit' ? 'box-arrow-right' : 'house-check'}" aria-hidden="true"></i></div>
            <div class="flex-grow-1">
              <div><strong>${a.alertType === 'exit' ? 'Left' : 'Entered'}</strong> ${esc(a.geofenceName || 'a zone')}</div>
              <div class="when">${new Date(a.createdAt).toLocaleString()}</div>
            </div>
          </div>`).join(''));
      } catch (e) {
        el.html('<div class="empty-state">Could not load alerts.</div>');
      }
    }

    // ── Delete: confirm pop-up, then a toast with the result ──
    let deleteZoneId = null;
    const deleteZoneModal = new bootstrap.Modal(document.getElementById('deleteZoneModal'));
    const zoneToast = (text, ok) => Toastify({
      text, duration: APP_CONFIG.toastSeconds * 1000, gravity: 'top', position: 'right',
      style: { background: ok ? 'var(--ok-solid)' : 'var(--bad-solid)' }
    }).showToast();

    window.deleteGeofence = function(id) {
      deleteZoneId = id;
      const zone = geofences.find(g => String(g.id) === String(id));
      $('#delete-zone-name').text(zone ? zone.name : 'this safe zone');
      deleteZoneModal.show();
    }

    $('#delete-zone-confirm').on('click', async function() {
      const btn  = $(this);
      const zone = geofences.find(g => String(g.id) === String(deleteZoneId));
      const name = zone ? zone.name : 'Safe zone';
      btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1"></span>Deleting…');
      try {
        const result = await API.delete(`/geofence/${deleteZoneId}`);
        if (result.status === 200) {
          deleteZoneModal.hide();
          zoneToast(`Safe zone "${name}" deleted`, true);
          loadGeofences();
        } else {
          zoneToast(result.message || 'Could not delete the safe zone', false);
        }
      } catch (error) {
        zoneToast('Network error. Please try again.', false);
      } finally {
        btn.prop('disabled', false).html('<i class="bi bi-trash"></i> Delete');
      }
    });

    $('#geofence-form').on('submit', async function(e) {
      e.preventDefault();
      const data    = JSON.parse($('#geofence-data').val());
      const user    = Auth.getUser();
      const payload = {
        name:         $('#geofence-name').val(),
        petId:        parseInt($('#pet-id-input').val()),
        userId:       user.id || 1,
        shape:        $('#geofence-shape').val(),
        alertOnExit:  $('#alert-exit').is(':checked'),
        alertOnEntry: $('#alert-entry').is(':checked'),
        ...data
      };

      try {
        const result = await API.post('/geofence', payload);
        if (result.status === 201) {
          UnsavedGuard.markSaved();   // saved: no more leave warning
          showAlert('Geofence created successfully!', 'success');
          $('#geofence-form-card').addClass('d-none');
          loadGeofences();
        } else { showAlert(result.message || 'Failed to create geofence', 'danger'); }
      } catch (error) { showAlert('Network error', 'danger'); }
    });

    $('#cancel-btn').click(function() {
      UnsavedGuard.markSaved();   // the drawing is thrown away on purpose
      $('#geofence-form-card').addClass('d-none');
      if (currentShape) {
        drawnItems.removeLayer(currentShape.layer);
        currentShape = null;
      }
    });

    // ── LIVE TRACKING INTEGRATION ──
    function startUserTracking() {
      if ("geolocation" in navigator) {
        navigator.geolocation.watchPosition(
          position => {
            currentUserPos = [position.coords.latitude, position.coords.longitude];
            updateUserMarker(currentUserPos[0], currentUserPos[1]);
            if (socket) {
              socket.emit('update-client-location', { lat: currentUserPos[0], lng: currentUserPos[1] });
            }
          },
          err => console.warn('User location error:', err),
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
        );
      }
    }

    function updateUserMarker(lat, lng) {
      if (!map) return;
      if (!userMarker) {
        const icon = L.divIcon({
          html: `<div style="background:#0d6efd;width:18px;height:18px;border-radius:50%;border:3px solid white;box-shadow:0 0 10px rgba(13,110,253,0.6);"></div>`,
          iconSize: [18,18], iconAnchor: [9,9], className: ''
        });
        userMarker = L.marker([lat, lng], { icon })
          .addTo(map)
          .bindPopup(`<strong>Your Location</strong>`);
      } else {
        userMarker.setLatLng([lat, lng]);
      }
    }

    function updateMapMarker(lat, lng) {
      if (!petMarker) {
        const icon = L.divIcon({
          html: `<div class="map-tag"><i class="paw" aria-hidden="true"></i></div>`,
          iconSize: [34,34], iconAnchor: [17,17], popupAnchor: [0,-24], className: ''
        });
        const n = activePet ? activePet.name : 'Pet';
        petMarker = L.marker([lat, lng], { icon })
          .addTo(map)
          .bindPopup(`<strong>${esc(n)}</strong>`)
          .openPopup();
          
        // Fly to pet on first load
        map.flyTo([lat, lng], APP_CONFIG.mapCloseZoom - 2, { animate: true, duration: 1.5 });
      } else {
        petMarker.setLatLng([lat, lng]);
      }
      currentPetPos = [lat, lng];
      updateZoneStatus();
    }

    function connectWebSocket(trackerId) {
      socket = openTrackerSocket();

      socket.on('connect', () => {
        setLiveStatus('● Live sync connected', 'ok');
        socket.emit('subscribe-tracker', { trackerId });
        if (currentUserPos) {
          socket.emit('update-client-location', { lat: currentUserPos[0], lng: currentUserPos[1] });
        }
      });

      socket.on('disconnect', () => {
        setLiveStatus('● Live sync disconnected', 'bad');
      });

      // Server refused the connection (not logged in) or isn't running
      socket.on('connect_error', err => {
        if (/login/i.test(err.message || '')) { socket.disconnect(); setLiveStatus('● Log in again', 'bad'); }
        else setLiveStatus('● Tracker server offline', 'bad');
      });

      socket.on('tracker-location', (data) => {
        const { location } = data;
        if (!location || !location.latlong) return;
        // Only this pet's own tracker (the server already limits it; this is a second check)
        if (String(data.trackerId).toUpperCase() !== String(trackerId).toUpperCase()) return;
        const [lat, lng] = location.latlong;
        updateMapMarker(lat, lng);
      });
      
      // Weak / restored GPS signal notice from server.js
      socket.on('signal-alert', data => GeofenceNotify.show(data));
      socket.on('qr-scan', data => GeofenceNotify.show(data));        // a finder scanned the QR tag

      socket.on('geofence-alert', (data) => {
        GeofenceNotify.show(data);
        showAlert(data.message, data.type === 'exit' ? 'danger' : 'success');
      });

      socket.on('tracker-error', err => Toastify({text: err.message, style: {background:'var(--bad-solid)'}}).showToast());
    }

    // ── Push notification toggle ──
    async function initPushToggle() {
      const btn = document.getElementById('btn-push-toggle');
      if (!btn || !('serviceWorker' in navigator)) { if(btn) btn.style.display='none'; return; }
      const state = await PushManager.getState();
      updatePushBtn(btn, state.subscribed);
    }

    function updatePushBtn(btn, subscribed) {
      btn.textContent = subscribed ? 'Alerts on' : 'Enable alerts';
      btn.className   = subscribed
        ? 'btn btn-sm btn-banner on'
        : 'btn btn-sm btn-banner';
    }

    window.togglePush = async function() {
      const btn   = document.getElementById('btn-push-toggle');
      // iPhone only allows push in an app opened from the Home Screen, not in a Safari tab
      if (!('PushManager' in window) || !('Notification' in window)) {
        const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
        Toastify({ text: iphone
            ? `On iPhone: tap Share, then Add to Home Screen, open ${APP_CONFIG.shortName} from the new icon, then tap Enable alerts there.`
            : 'This browser does not support push alerts. Try Chrome, Edge or Firefox (not an in-app browser like Messenger).',
          duration: APP_CONFIG.toastSeconds * 2500, style: { background: 'var(--warn-solid)' } }).showToast();
        return;
      }
      // Ask right away, while the tap still counts as a user action (Safari needs that for the permission prompt)
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission === 'denied') {
        Toastify({ text: 'Notifications are blocked for this site. Allow them in your browser or phone settings, then try again.',
          duration: APP_CONFIG.toastSeconds * 2500, style: { background: 'var(--bad-solid)' } }).showToast();
        return;
      }
      const state = await PushManager.getState();
      if (state.subscribed) {
        await PushManager.unsubscribe();
        updatePushBtn(btn, false);
        Toastify({ text: 'Push alerts disabled', duration: APP_CONFIG.toastSeconds * 1000,
          style: { background: 'var(--line-strong)' } }).showToast();
      } else {
        const ok = await PushManager.subscribe();
        updatePushBtn(btn, ok);
        if (ok) {
          Toastify({ text: 'Push alerts enabled. You will be notified even when this tab is closed.',
            duration: APP_CONFIG.toastSeconds * 1500, style: { background: 'var(--ok-solid)' } }).showToast();
        } else {
          Toastify({ text: 'Could not enable push alerts. Check browser permissions.',
            duration: APP_CONFIG.toastSeconds * 1500, style: { background: 'var(--bad-solid)' } }).showToast();
        }
      }
    };

    $(document).ready(() => initPushToggle());

  } // end else
