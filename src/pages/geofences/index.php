<?php 
$currentPage = 'geofence'; 
$petId = isset($_GET['pet']) ? (int)$_GET['pet'] : null;
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Geofence Manager - <?php echo settingHtml('siteName'); ?></title>

  <!-- Leaflet -->
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

  <!-- Leaflet Draw -->
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet.draw/1.0.4/leaflet.draw.css"/>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet.draw/1.0.4/leaflet.draw.js"></script>

  <!-- Socket.IO -->
  <script src="https://cdn.socket.io/4.7.2/socket.io.min.js"></script>

  <!-- Toastify -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>

  <!-- Push Notification Manager -->
  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/features/push-notifications/model/push.js'); ?>"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/geofences/ui/geofences.css'); ?>">
</head>

<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <?php if (!$petId): ?>
  <!-- ══════════════════════════════════ PET SELECTOR ══════════════════════════════════ -->
  <div id="pet-selector">
    <div class="selector-header">
      <h1>Geofence Setup</h1>
      <p>Select a pet profile to configure safe zones and alert thresholds.</p>
    </div>

    <div id="pet-grid-container">
      <div class="text-center text-white py-5">
        <div class="spinner-border" role="status"></div>
        <div class="mt-2">Loading your pets…</div>
      </div>
    </div>
  </div>
  <?php else: ?>
  <!-- ══════════════════════════════════ MAP VIEW ══════════════════════════════════ -->
  <div class="page-content">
  <div class="container-fluid px-3 px-md-4 pb-4">

    <!-- Pet banner -->
    <div class="pet-banner">
      <div class="who">
        <a href="geofence.php" class="back" title="Back to pet list"><i class="bi bi-arrow-left"></i></a>
        <div class="banner-avatar" id="banner-avatar"><i class="paw" aria-hidden="true"></i></div>
        <div>
          <h4 id="banner-name">Geofences</h4>
          <div class="meta" id="active-pet-info">Loading pet data…</div>
        </div>
      </div>
      <div class="actions">
         <button class="btn btn-sm btn-banner" id="btn-center-pet" title="Center on Pet"><i class="paw" aria-hidden="true"></i> Center pet</button>
         <button class="btn btn-sm btn-banner" id="btn-center-me" title="My Location"><i class="bi bi-person" aria-hidden="true"></i> Me</button>
         <button class="btn btn-sm btn-banner" id="btn-push-toggle" onclick="togglePush()" title="Push Notifications">
           Enable alerts
         </button>
      </div>
    </div>

    <!-- Alert box -->
    <div id="alert-box" class="alert d-none mb-3" role="alert"></div>

    <div class="row g-3">
      <!-- Map Column -->
      <div class="col-lg-8">
        <div class="gf-card">
          <div class="gf-card-header map-toolbar flex-wrap gap-2">
            <span class="live-pill" id="map-connection-status">Connecting…</span>
            <div class="d-flex gap-2">
              <button type="button" class="btn-draw" id="draw-circle-btn"><i class="bi bi-circle" aria-hidden="true"></i> Draw circle</button>
              <button type="button" class="btn-draw" id="draw-polygon-btn"><i class="bi bi-pentagon" aria-hidden="true"></i> Draw polygon</button>
            </div>
          </div>
          <div id="map"></div>
        </div>

        <!-- PC: how-to as a strip under the map (the side column has no room to spare) -->
        <div class="gf-card d-none d-lg-block">
          <ul class="howto howto-row">
            <li><span class="step">1</span> <span>Click <strong>Draw circle</strong> or <strong>Draw polygon</strong> above the map.</span></li>
            <li><span class="step">2</span> <span>Draw the area on the map (click and drag for a circle, click each corner for a polygon).</span></li>
            <li><span class="step">3</span> <span>Name the zone, choose exit/entry alerts, then <strong>Save</strong>.</span></li>
          </ul>
        </div>
      </div>

      <!-- Side Column -->
      <div class="col-lg-4 d-flex flex-column gap-3">

        <!-- Create/Edit Form (Hidden initially) -->
        <div class="gf-card d-none" id="geofence-form-card">
          <div class="gf-card-header">
            <span id="form-title">Create geofence</span>
          </div>
          <div class="card-body p-3">
            <form id="geofence-form">
              <input type="hidden" id="geofence-id">
              <input type="hidden" id="geofence-shape">
              <input type="hidden" id="geofence-data">

              <div class="mb-3">
                <label for="geofence-name" class="form-label">Name</label>
                <input type="text" class="form-control" id="geofence-name" required placeholder="e.g., Home Safe Zone">
              </div>

              <!-- Pet ID is locked to the page's current pet -->
              <input type="hidden" id="pet-id-input" value="<?php echo $petId; ?>">

              <div class="form-check mb-2">
                <input class="form-check-input" type="checkbox" id="alert-exit" checked>
                <label class="form-check-label" for="alert-exit">Alert when pet exits</label>
              </div>

              <div class="form-check mb-3">
                <input class="form-check-input" type="checkbox" id="alert-entry" checked>
                <label class="form-check-label" for="alert-entry">Alert when pet enters</label>
              </div>

              <div class="d-grid gap-2">
                <button type="submit" class="btn btn-primary">Save geofence</button>
                <button type="button" class="btn btn-secondary" id="cancel-btn">Cancel</button>
              </div>
            </form>
          </div>
        </div>

        <!-- Live zone status -->
        <div class="gf-card status-card" id="zone-status">
          <div class="status-icon"><i class="bi bi-broadcast" aria-hidden="true"></i></div>
          <div>
            <div class="status-title" id="zone-status-title">Waiting for location…</div>
            <div class="status-sub" id="zone-status-sub">The pet's position will appear once the tracker reports in.</div>
          </div>
        </div>

        <!-- Mini stats -->
        <div class="mini-stats">
          <div class="mini-stat"><div class="num" id="stat-zones">0</div><div class="lbl">Zones</div></div>
          <div class="mini-stat"><div class="num" id="stat-exit">0</div><div class="lbl">Exit alerts</div></div>
          <div class="mini-stat"><div class="num" id="stat-entry">0</div><div class="lbl">Entry alerts</div></div>
        </div>

        <!-- Zone list -->
        <div class="gf-card">
          <div class="gf-card-header">
            <span>Safe zones</span>
            <span class="count" id="zone-count">0</span>
          </div>
          <div id="geofence-list">
            <div class="empty-state">
              <div class="spinner-border spinner-border-sm" role="status"></div> Loading…
            </div>
          </div>
        </div>

        <!-- Recent alerts -->
        <div class="gf-card" id="alerts-card">
          <div class="gf-card-header">
            <span>Recent alerts</span>
            <span class="count" id="alert-count">0</span>
          </div>
          <div id="pet-alerts">
            <div class="empty-state">Loading…</div>
          </div>
        </div>

        <!-- How to (phones; PC has it under the map) -->
        <div class="gf-card d-lg-none">
          <div class="gf-card-header"><span>How to add a zone</span></div>
          <ul class="howto">
            <li><span class="step">1</span> <span>Click <strong>Draw circle</strong> or <strong>Draw polygon</strong> above the map.</span></li>
            <li><span class="step">2</span> <span>Draw the area on the map (click and drag for a circle, click each corner for a polygon).</span></li>
            <li><span class="step">3</span> <span>Name the zone, choose exit/entry alerts, then <strong>Save</strong>.</span></li>
          </ul>
        </div>
      </div>
    </div><!-- /row -->
  </div><!-- /container -->
  </div><!-- /page-content -->

  <!-- Delete safe zone: confirm pop-up -->
  <div class="modal fade" id="deleteZoneModal" tabindex="-1" aria-labelledby="deleteZoneLabel" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" style="max-width:420px">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title fw-bold" id="deleteZoneLabel">Delete safe zone</h5>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body">
          <p class="mb-2">Are you sure you want to delete <strong id="delete-zone-name"></strong>?</p>
          <p class="mb-0" style="color:var(--muted);font-size:.9rem">This cannot be undone. Its alert history will also be removed.</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button>
          <button type="button" class="btn btn-sm btn-danger" id="delete-zone-confirm"><i class="bi bi-trash"></i> Delete</button>
        </div>
      </div>
    </div>
  </div>
  <?php endif; ?>

  <!-- Auth & API Modules -->
  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
  <script src="<?php echo asset('src/entities/pet/lib/pet-type.js'); ?>"></script>
  <script src="<?php echo asset('src/entities/geofence/lib/zone.js'); ?>"></script>
  <script src="<?php echo asset('src/features/pet-alerts/ui/geofence-notify.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/ui/unsaved-guard.js'); ?>"></script>

  <script>
    // Values only PHP knows, used by geofences.js
    const PET_ID = <?php echo $petId ? $petId : 'null'; ?>;
  </script>
  <script src="<?php echo asset('src/pages/geofences/model/geofences.js'); ?>"></script>
</body>
</html>
