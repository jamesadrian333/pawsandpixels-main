<?php $currentPage = 'home'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Overview - <?php echo settingHtml('siteName'); ?></title>

  <!-- Leaflet (mini map) + Socket.IO (live GPS), same libraries as Live Track -->
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://cdn.socket.io/4.7.2/socket.io.min.js"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/home/ui/home.css'); ?>">
</head>

<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <div class="page-content overview">
    <div class="container">

      <!-- Greeting + GPS status -->
      <div class="ov-header">
        <div>
          <h1 id="user-greeting">Welcome back!</h1>
          <p>Here's how your pets are doing right now.</p>
        </div>
        <span class="gps-pill" id="gps-pill"><span class="dot"></span><span id="gps-text">GPS: Connecting…</span></span>
      </div>

      <!-- Stat cards -->
      <div class="row g-0 mb-3 stat-strip">
        <div class="col-6 col-lg-3">
          <a href="pets.php" class="ov-card stat">
            <div class="stat-icon"><i class="paw" aria-hidden="true"></i></div>
            <div class="stat-text">
              <div class="stat-label">Active pets</div>
              <div class="stat-value" id="pet-count">–</div>
              <div class="stat-sub" id="pet-names">Loading…</div>
            </div>
          </a>
        </div>
        <div class="col-6 col-lg-3">
          <a href="geofence.php" class="ov-card stat">
            <div class="stat-icon"><i class="bi bi-geo-alt" aria-hidden="true"></i></div>
            <div class="stat-text">
              <div class="stat-label">Active geofences</div>
              <div class="stat-value" id="geofence-count">–</div>
              <div class="stat-sub" id="geofence-names">Loading…</div>
            </div>
          </a>
        </div>
        <div class="col-6 col-lg-3">
          <a href="index.php" class="ov-card stat">
            <div class="stat-icon"><i class="bi bi-battery-half" aria-hidden="true"></i></div>
            <div class="stat-text">
              <div class="stat-label">GPS battery</div>
              <div class="stat-value" id="battery-value">–</div>
              <div class="stat-sub" id="battery-sub">Waiting for tracker…</div>
            </div>
          </a>
        </div>
        <div class="col-6 col-lg-3">
          <a href="index.php" class="ov-card stat">
            <div class="stat-icon"><i class="bi bi-bell" aria-hidden="true"></i></div>
            <div class="stat-text">
              <div class="stat-label">Unread alerts</div>
              <div class="stat-value" id="alert-count">–</div>
              <div class="stat-sub" id="alert-sub">Loading…</div>
            </div>
          </a>
        </div>
      </div>

      <!-- Mini map + Alert log -->
      <div class="row g-3">
        <div class="col-lg-8">
          <div class="ov-card">
            <div class="card-head flex-wrap gap-2">
              <span>Current position</span>
              <label class="focus-pet">Pet
                <select id="focus-pet" class="form-select form-select-sm" aria-label="Pet shown on the map" disabled>
                  <option>Loading…</option>
                </select>
              </label>
              <a href="index.php" id="open-live">Open Live Track</a>
            </div>
            <div id="mini-map"></div>
          </div>
        </div>
        <div class="col-lg-4">
          <div class="ov-card">
            <div class="card-head">
              <span>Alert log</span>
              <a href="geofence.php">Safe zones</a>
            </div>
            <div class="alert-log" id="alert-log">
              <div class="log-empty">Loading…</div>
            </div>
          </div>
        </div>
      </div>

    </div>
  </div>

  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
  <script src="<?php echo asset('src/entities/geofence/lib/zone.js'); ?>"></script>
  <script src="<?php echo asset('src/features/pet-alerts/ui/geofence-notify.js'); ?>"></script>

  <script src="<?php echo asset('src/pages/home/model/home.js'); ?>"></script>
</body>
</html>
