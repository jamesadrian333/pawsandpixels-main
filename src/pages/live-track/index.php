<?php
$currentPage = 'track';
$petId = isset($_GET['pet']) ? (int)$_GET['pet'] : null;
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Live Track - <?php echo settingHtml('siteName'); ?></title>

  <!-- Leaflet (only needed on map view) -->
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

  <!-- Socket.IO -->
  <script src="https://cdn.socket.io/4.7.2/socket.io.min.js"></script>

  <!-- Toastify -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/live-track/ui/live-track.css'); ?>">
</head>
<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <!-- ══════════════════════════════════ PET SELECTOR ══════════════════════════════════ -->
  <div id="pet-selector">
    <div class="selector-header">
      <h1>Live tracking</h1>
      <p>Select a pet to start tracking</p>
    </div>

    <div id="pet-grid-container">
      <div class="loading-spinner">
        <div class="spinner-border text-light me-3" role="status"></div>
        <span>Loading your pets…</span>
      </div>
    </div>
  </div>

  <!-- ══════════════════════════════════ MAP VIEW ══════════════════════════════════ -->
  <div id="map-view">
    <!-- Top bar -->
    <div class="map-topbar">
      <a href="#" class="btn-back" id="btn-back"><i class="bi bi-arrow-left" aria-hidden="true"></i> Back</a>
      <div class="me-auto">
        <div class="topbar-pet-name" id="topbar-pet-name">—</div>
        <div class="topbar-pet-type"  id="topbar-pet-type">—</div>
      </div>
    </div>

    <!-- Tracker actions -->
    <div class="action-bar">
      <button class="action-btn" id="btn-sound" title="Play a sound on the tracker to find your pet">
        <span class="action-icon"><i class="bi bi-bell"></i></span>
        <span class="action-text"><span class="action-label">Sound</span><small class="action-state" id="state-sound">Find my pet</small></span>
      </button>
      <button class="action-btn" id="btn-live" title="LIVE mode: the tracker sends its position every few seconds (uses more battery)">
        <span class="action-icon"><i class="bi bi-broadcast"></i></span>
        <span class="action-text"><span class="action-label">Go Live</span><small class="action-state" id="state-live">Normal updates</small></span>
      </button>
      <a class="action-btn" id="btn-fence" href="geofence.php" title="Manage safe zones">
        <span class="action-icon"><i class="bi bi-shield-check"></i></span>
        <span class="action-text"><span class="action-label">Safe zones</span><small class="action-state">Manage geofences</small></span>
      </a>
      <button class="action-btn" id="btn-history" title="Show where your pet has been">
        <span class="action-icon"><i class="bi bi-clock-history"></i></span>
        <span class="action-text"><span class="action-label">History</span><small class="action-state" id="state-history">View past routes</small></span>
      </button>
    </div>

    <!-- Map + info panel -->
    <div class="map-wrapper">
      <div class="map-body position-relative">
        <div id="map"></div>
        
        <!-- Floating Controls over map -->
        <div class="floating-map-controls">
          <button class="btn-map-control" id="btn-center-pet" title="Center on pet" aria-label="Center on pet"><i class="paw" aria-hidden="true"></i></button>
          <button class="btn-map-control" id="btn-center-me" title="My location" aria-label="My location"><i class="bi bi-person-fill" aria-hidden="true"></i></button>
          <button class="btn-map-control" id="btn-set-location" title="Set my location: click, then tap the map where you are" aria-label="Set my location"><i class="bi bi-pin-map-fill" aria-hidden="true"></i></button>
          <button class="btn-map-control" id="btn-directions" title="Directions to pet (suggested walking route)" aria-label="Directions to pet"><i class="bi bi-signpost-split-fill" aria-hidden="true"></i></button>
        </div>
        <div class="directions-legend d-none" id="directions-legend">Suggested route, not a recorded path</div>

        <div class="info-panel">
          <!-- Live connection -->
          <div class="info-section conn-section">
            <h6>Connection</h6>
            <div class="conn-card">
              <span class="status-dot dot-offline" id="status-dot"></span>
              <span id="status-text" class="conn-text">Connecting…</span>
              <button id="connect-btn"    class="conn-btn conn-connect">Connect</button>
              <button id="disconnect-btn" class="conn-btn conn-disconnect d-none">Disconnect</button>
            </div>
          </div>

          <!-- Pet summary -->
          <div class="info-section" id="pet-summary-section">
            <h6>Pet</h6>
            <div class="info-row"><span class="info-label">Name</span><span class="info-value" id="info-name">—</span></div>
            <div class="info-row"><span class="info-label">Type</span><span class="info-value" id="info-type">—</span></div>
            <div class="info-row"><span class="info-label">Tracker</span><span class="info-value" id="info-tracker">—</span></div>
          </div>

          <!-- Location -->
          <div class="info-section">
            <h6>Location</h6>
            <div class="info-row"><span class="info-label">Latitude</span> <span class="info-value" id="latitude">—</span></div>
            <div class="info-row"><span class="info-label">Longitude</span><span class="info-value" id="longitude">—</span></div>
            <div class="info-row"><span class="info-label">Altitude</span> <span class="info-value" id="altitude">—</span></div>
            <div class="info-row"><span class="info-label">Accuracy</span> <span class="info-value" id="accuracy">—</span></div>
            <div class="info-row"><span class="info-label">Last good fix</span>
              <button type="button" class="info-value last-good-btn" id="last-good" title="Show the last position with a good GPS signal" disabled>—</button></div>
          </div>

          <!-- Hardware -->
          <div class="info-section">
            <h6>Hardware</h6>
            <div class="info-row"><span class="info-label">Battery</span><span class="info-value" id="battery">—</span></div>
            <div class="info-row"><span class="info-label">Sensor</span> <span class="info-value" id="sensor">—</span></div>
            <div class="info-row"><span class="info-label">Updated</span><span class="info-value" id="last-update">Never</span></div>
          </div>
        </div>
      </div>

      <!-- History bar (shown when HISTORY is clicked) -->
      <div class="history-bar" id="history-bar">
        <div class="hb-row">
          <div class="hb-title"><i class="bi bi-clock-history"></i><span>Route history</span></div>

          <div class="hb-seg" role="group" aria-label="Map layers">
            <button type="button" class="on" id="hb-points" title="Show / hide recorded points"><i class="bi bi-circle-fill" style="font-size:.5rem"></i><span>Points</span></button>
            <button type="button" class="on" id="hb-line" title="Show / hide the route line"><i class="bi bi-bezier2"></i><span>Route</span></button>
          </div>

          <div class="hb-range">
            <label class="hb-date" for="hb-from">
              <i class="bi bi-calendar-event"></i>
              <span><small>From</small><input type="datetime-local" id="hb-from"></span>
            </label>
            <i class="bi bi-arrow-right hb-arrow"></i>
            <label class="hb-date" for="hb-to">
              <i class="bi bi-calendar-check"></i>
              <span><small>To</small><input type="datetime-local" id="hb-to"></span>
            </label>
          </div>

          <div class="hb-spacer"></div>
          <button type="button" class="hb-btn" id="hb-download" title="Download this route (GPX file)"><i class="bi bi-download"></i><span>Download</span></button>
          <button type="button" class="hb-close-btn" id="hb-close" title="Close history" aria-label="Close"><i class="bi bi-x-lg"></i></button>
        </div>

        <div class="hb-timeline">
          <input type="range" class="hb-slider" id="hb-slider" min="0" max="0" value="0" disabled aria-label="Move along the route">
          <div class="hb-ends"><span id="hb-start-time">—</span><span id="hb-end-time">—</span></div>
          <div class="hb-info" id="hb-info">Loading…</div>
        </div>
      </div>
    </div>
  </div>

  <!-- Geofence Alerts Modal -->
  <div class="modal fade" id="alertsModal" tabindex="-1">
    <div class="modal-dialog modal-dialog-scrollable">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Geofence alerts</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body" id="alerts-container">
          <div class="text-center py-4 text-muted"><p>No alerts</p></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary btn-sm" onclick="markAllAlertsRead()">Mark all read</button>
          <button class="btn btn-primary btn-sm" data-bs-dismiss="modal">Close</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Scripts -->
  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
  <script src="<?php echo asset('src/entities/pet/lib/pet-type.js'); ?>"></script>
  <script src="<?php echo asset('src/entities/geofence/lib/zone.js'); ?>"></script>
  <script src="<?php echo asset('src/features/pet-alerts/ui/geofence-notify.js'); ?>"></script>

  <script>
    // Values only PHP knows, used by live-track.js
    const INITIAL_PET_ID = <?php echo $petId ? $petId : 'null'; ?>;
  </script>
  <script src="<?php echo asset('src/pages/live-track/model/live-track.js'); ?>"></script>
</body>
</html>
