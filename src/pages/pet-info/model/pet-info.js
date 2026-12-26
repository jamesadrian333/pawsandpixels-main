(() => {
    const $ = id => document.getElementById(id);
    let loc = null;          // { lat, lng, accuracy } once shared or picked
    let map = null, pin = null;

    function setStatus(text, kind) { const s = $('loc-status'); s.textContent = text; s.className = 'loc-status ' + (kind || ''); }

    function mapsLink() { return loc ? `https://www.google.com/maps?q=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}` : ''; }

    // "Text owner" opens the finder's own SMS app with the message (and location) filled in
    function updateSmsLink() {
        const btn = $('sms-btn');
        if (!btn) return;
        const text = `Hi! I found ${PET_NAME} (${APP_CONFIG.siteName} QR tag).` + (loc ? ` I'm here: ${mapsLink()}` : '')
                   + ($('f-msg').value.trim() ? ` ${$('f-msg').value.trim()}` : '');
        btn.href = `sms:${OWNER_PHONE}?&body=${encodeURIComponent(text)}`;   // "?&" works on both iPhone and Android
    }

    function showMap() {
        $('finder-map').classList.remove('d-none');
        if (!map) {
            map = L.map('finder-map').setView(loc ? [loc.lat, loc.lng] : [APP_CONFIG.mapLat, APP_CONFIG.mapLng], loc ? APP_CONFIG.mapCloseZoom - 1 : APP_CONFIG.mapZoom - 1);
            L.tileLayer(APP_CONFIG.mapTiles, { attribution: APP_CONFIG.mapCredit }).addTo(map);
            // Tap the map to set or move the spot by hand
            map.on('click', e => setLoc(e.latlng.lat, e.latlng.lng, null, 'Spot picked on the map. Tap again to move it.'));
        }
        setTimeout(() => map.invalidateSize(), 50);
    }

    function setLoc(lat, lng, accuracy, text) {
        loc = { lat, lng, accuracy };
        showMap();
        if (pin) pin.setLatLng([lat, lng]); else pin = L.marker([lat, lng]).addTo(map);
        map.setView([lat, lng], Math.max(map.getZoom(), APP_CONFIG.mapCloseZoom - 2));
        setStatus(text, 'ok');
        updateSmsLink();
    }

    $('loc-btn').addEventListener('click', () => {
        // Phones only give a location to https pages
        if (!navigator.geolocation || !window.isSecureContext) {
            setStatus('Your browser can\'t share location on this page. Tap the map to mark where you are.', 'err');
            return showMap();
        }
        $('loc-btn').disabled = true;
        setStatus('Getting your location… allow it if your phone asks.');
        navigator.geolocation.getCurrentPosition(
            p => {
                $('loc-btn').disabled = false;
                setLoc(p.coords.latitude, p.coords.longitude, p.coords.accuracy,
                       `Location found (within about ${Math.round(p.coords.accuracy)} m). You can tap the map to correct it.`);
            },
            err => {
                $('loc-btn').disabled = false;
                setStatus(err.code === err.PERMISSION_DENIED
                    ? 'Location was not allowed. You can tap the map to mark where you are instead.'
                    : 'Couldn\'t get your location. Tap the map to mark where you are instead.', 'err');
                showMap();
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
    });

    $('pick-btn').addEventListener('click', () => { showMap(); setStatus('Tap the map where you are.'); });
    $('f-msg').addEventListener('input', updateSmsLink);
    updateSmsLink();

    $('send-btn').addEventListener('click', async () => {
        const out = $('send-result');
        const message = $('f-msg').value.trim();
        if (!loc && !message) { out.className = 'send-result err'; out.textContent = 'Share your location or write a message first.'; return; }

        $('send-btn').disabled = true;
        out.className = 'send-result'; out.textContent = 'Sending…';
        try {
            const r = await fetch('api/qr-scan.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    petId: PET_ID, message,
                    lat: loc ? loc.lat : null, lng: loc ? loc.lng : null, accuracy: loc ? loc.accuracy : null,
                    finderName: $('f-name').value.trim(), finderPhone: $('f-phone').value.trim()
                })
            }).then(res => res.json());
            if (r.status === 200) {
                out.className = 'send-result ok'; out.textContent = r.message;
            } else {
                out.className = 'send-result err'; out.textContent = r.message || 'Could not send. Please try again.';
                $('send-btn').disabled = false;
            }
        } catch (e) {
            out.className = 'send-result err'; out.textContent = 'Network error. Please check your connection and try again.';
            $('send-btn').disabled = false;
        }
    });
})();
