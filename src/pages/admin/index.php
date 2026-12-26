<?php
$currentPage = 'admin';
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Admin Panel - <?php echo settingHtml('siteName'); ?></title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>
  <!-- Leaflet (for geofence map preview) -->
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <link rel="stylesheet" href="<?php echo asset('src/pages/admin/ui/admin.css'); ?>">
</head>
<body>
<?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

<!-- ══ ADMIN GATE ══ -->
<div id="admin-gate">
  <div class="gate-card">
    <div class="icon"><i class="paw" aria-hidden="true"></i></div>
    <h2>Admin Access</h2>
    <p>Log in with your admin account</p>
    <form onsubmit="checkGate(); return false;">
      <input type="email" id="gate-email" class="form-control mb-2" required
             placeholder="Admin email" aria-label="Admin email" autocomplete="username">
      <input type="password" id="gate-password" class="form-control mb-3" required
             placeholder="Password" aria-label="Password" autocomplete="current-password">
      <div id="gate-error" class="text-danger small mb-3" role="alert" style="display:none"></div>
      <button type="submit" class="btn btn-primary w-100 fw-600" id="gate-btn">
        <i class="bi bi-unlock-fill"></i> Enter Admin Panel
      </button>
    </form>
  </div>
</div>

<!-- ══ ADMIN LAYOUT ══ -->
<div id="admin-app" style="display:none">

  <!-- Mobile tabs -->
  <div class="mobile-tabs">
    <span class="mobile-tab active" onclick="showSection('dashboard',this)">Dashboard</span>
    <span class="mobile-tab" onclick="showSection('users',this)">Users</span>
    <span class="mobile-tab" onclick="showSection('pets',this)">Pets</span>
    <span class="mobile-tab" onclick="showSection('geofences',this)">Geofences</span>
    <span class="mobile-tab" onclick="showSection('alert-logs',this)">Alert Logs</span>
    <span class="mobile-tab" onclick="showSection('activity',this)">Activity</span>
    <span class="mobile-tab" onclick="showSection('settings',this)">Settings</span>
    <span class="mobile-tab" onclick="showSection('system',this)">System</span>
  </div>

  <div class="admin-layout">
    <!-- Sidebar -->
    <aside class="admin-sidebar">
      <div class="sidebar-title">Admin Panel</div>
      <a class="sidebar-link active" id="nav-dashboard" onclick="showSection('dashboard',this)">
        <i class="bi bi-speedometer2"></i> Dashboard
      </a>
      <a class="sidebar-link" id="nav-users" onclick="showSection('users',this)">
        <i class="bi bi-people-fill"></i> Users
      </a>
      <a class="sidebar-link" id="nav-pets" onclick="showSection('pets',this)">
        <i class="bi bi-heart-fill"></i> Pets
      </a>
      <a class="sidebar-link" id="nav-geofences" onclick="showSection('geofences',this)">
        <i class="bi bi-geo-alt-fill"></i> Geofences
      </a>
      <a class="sidebar-link" id="nav-alert-logs" onclick="showSection('alert-logs',this)">
        <i class="bi bi-bell-fill"></i> Alert Logs
      </a>
      <a class="sidebar-link" id="nav-activity" onclick="showSection('activity',this)">
        <i class="bi bi-journal-text"></i> Admin Activity
      </a>
      <a class="sidebar-link" id="nav-settings" onclick="showSection('settings',this)">
        <i class="bi bi-sliders"></i> Settings
      </a>
      <a class="sidebar-link" id="nav-system" onclick="showSection('system',this)">
        <i class="bi bi-cpu-fill"></i> System
      </a>
      <div style="border-top:1px solid var(--line);margin:16px 0"></div>
      <a class="sidebar-link" onclick="adminLogout()">
        <i class="bi bi-box-arrow-left"></i> Sign Out
      </a>
    </aside>

    <!-- Main -->
    <main class="admin-main">

      <!-- ── DASHBOARD ── -->
      <div id="section-dashboard" class="admin-section active">
        <div class="admin-heading">
          <h4>Dashboard</h4>
          <p>System overview</p>
        </div>
        <div class="stat-grid" id="stat-grid">
          <?php for($i=0;$i<6;$i++): ?>
          <div class="stat-card"><div class="stat-icon purple"><i class="bi bi-hourglass-split"></i></div>
            <div><div class="stat-value">—</div><div class="stat-label">Loading…</div></div></div>
          <?php endfor; ?>
        </div>
        <div class="panel-card">
          <div class="panel-header"><h5>Quick Actions</h5></div>
          <div class="panel-body" style="padding:20px;display:flex;gap:10px;flex-wrap:wrap">
            <!-- Admin sections only: the user pages (My Pets, Live Track…) belong to whichever user is logged in -->
            <button class="btn btn-sm btn-slate" onclick="showSection('users')"><i class="bi bi-people"></i> Users</button>
            <button class="btn btn-sm btn-slate" onclick="showSection('pets')"><i class="bi bi-heart"></i> Pets</button>
            <button class="btn btn-sm btn-slate" onclick="showSection('geofences')"><i class="bi bi-geo-alt"></i> Geofences</button>
            <button class="btn btn-sm btn-slate" onclick="showSection('alert-logs')"><i class="bi bi-bell"></i> Alert Logs</button>
            <button class="btn btn-sm btn-slate" onclick="loadAll()"><i class="bi bi-arrow-clockwise"></i> Refresh</button>
          </div>
        </div>
      </div>

      <!-- ── USERS ── -->
      <div id="section-users" class="admin-section">
        <div class="admin-heading">
          <h4>Users</h4>
          <p>All registered accounts</p>
        </div>
        <div class="panel-card">
          <div class="panel-header">
            <h5>User Accounts <span id="users-count" class="badge bg-secondary ms-1">—</span></h5>
            <input type="text" class="search-box" placeholder="Search users…" oninput="filterTable('users-table',this.value)">
          </div>
          <div class="panel-body" style="overflow-x:auto">
            <table class="admin-table" id="users-table">
              <thead>
                <tr>
                  <th>ID</th><th>Name</th><th>Email</th><th>Phone</th>
                  <th>Pets</th><th>Status</th><th>Joined</th><th>Actions</th>
                </tr>
              </thead>
              <tbody id="users-tbody"><tr class="empty-row"><td colspan="8">Loading…</td></tr></tbody>
            </table>
          </div>
          <p class="text-muted px-3 pb-2 mb-0" style="font-size:.78rem">Click any row to view full user details &amp; pets</p>
        </div>
      </div>

      <!-- ── PETS ── -->
      <div id="section-pets" class="admin-section">
        <div class="admin-heading">
          <h4>Pets</h4>
          <p>All pets across all users</p>
        </div>
        <div class="panel-card">
          <div class="panel-header">
            <h5>Pet Registry <span id="pets-count" class="badge bg-secondary ms-1">—</span></h5>
            <input type="text" class="search-box" placeholder="Search pets…" oninput="filterTable('pets-table',this.value)">
          </div>
          <div class="panel-body" style="overflow-x:auto">
            <table class="admin-table" id="pets-table">
              <thead>
                <tr>
                  <th>ID</th><th>Name</th><th>Type</th><th>Breed</th>
                  <th>Tracker ID</th><th>Owner</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody id="pets-tbody"><tr class="empty-row"><td colspan="8">Loading…</td></tr></tbody>
            </table>
          </div>
          <p class="text-muted px-3 pb-2 mb-0" style="font-size:.78rem">Click any row to view full pet details</p>
        </div>
      </div>

      <!-- ── GEOFENCES ── -->
      <div id="section-geofences" class="admin-section">
        <div class="admin-heading">
          <h4>Geofences</h4>
          <p>All geofence zones across all pets &amp; users</p>
        </div>
        <div class="panel-card">
          <div class="panel-header">
            <h5>Geofence Registry <span id="geofences-count" class="badge bg-secondary ms-1">—</span></h5>
            <input type="text" class="search-box" placeholder="Search geofences…"
                   oninput="filterTable('geofences-table',this.value)">
          </div>
          <div class="panel-body" style="overflow-x:auto">
            <table class="admin-table" id="geofences-table">
              <thead>
                <tr>
                  <th>ID</th><th>Name</th><th>Shape</th><th>Pet</th>
                  <th>Owner</th><th>Alerts</th><th>Status</th><th>Created</th><th>Actions</th>
                </tr>
              </thead>
              <tbody id="geofences-tbody"><tr class="empty-row"><td colspan="9">Loading…</td></tr></tbody>
            </table>
          </div>
          <p class="text-muted px-3 pb-2 mb-0" style="font-size:.78rem">Click any row to view the zone on a map</p>
        </div>
      </div>

      <!-- ── ALERT LOGS ── -->
      <div id="section-alert-logs" class="admin-section">
        <div class="admin-heading">
          <h4>Alert Logs</h4>
          <p>Safe zone, GPS signal, vaccine and QR scan alerts across all pets &amp; users, kept even after a zone, pet or user is deleted</p>
        </div>
        <div class="panel-card">
          <div class="panel-header">
            <h5>Saved Alerts <span id="alert-logs-count" class="badge bg-secondary ms-1">—</span></h5>
            <input type="text" class="search-box" placeholder="Search alerts…"
                   oninput="filterTable('alert-logs-table',this.value)">
          </div>
          <div class="panel-body" style="overflow-x:auto">
            <table class="admin-table" id="alert-logs-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th><th>Alert</th><th>Pet</th><th>Details</th><th>Owner</th><th>Location</th>
                </tr>
              </thead>
              <tbody id="alert-logs-tbody"><tr class="empty-row"><td colspan="6">Loading…</td></tr></tbody>
            </table>
          </div>
          <p class="text-muted px-3 pb-2 mb-0 d-none" id="alert-logs-note" style="font-size:.78rem"></p>
        </div>
      </div>

      <!-- ── ADMIN ACTIVITY ── -->
      <div id="section-activity" class="admin-section">
        <div class="admin-heading">
          <h4>Admin Activity</h4>
          <p>Which admin did what, and when (newest <?php echo setting('adminActivityMax'); ?>)</p>
        </div>
        <div class="panel-card">
          <div class="panel-header">
            <h5>Activity Log</h5>
            <input type="text" class="search-box" placeholder="Search activity…"
                   oninput="filterTable('activity-table',this.value)">
          </div>
          <div class="panel-body" style="overflow-x:auto">
            <table class="admin-table" id="activity-table">
              <thead><tr><th>Date &amp; Time</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead>
              <tbody id="activity-tbody"><tr class="empty-row"><td colspan="4">Loading…</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- ── SETTINGS (built by model/settings.js from config/settings.json) ── -->
      <div id="section-settings" class="admin-section">
        <div class="admin-heading">
          <h4>Settings</h4>
          <p>Limits, times, lists and branding for the whole site. Changes are saved in Admin Activity.</p>
        </div>
        <div id="settings-groups"><p class="text-muted">Loading…</p></div>
        <div class="settings-bar d-none" id="settings-bar">
          <span id="settings-count" role="status"></span>
          <button type="button" class="btn btn-sm btn-slate" onclick="discardSettings()">Discard</button>
          <button type="button" class="btn btn-sm btn-primary" id="settings-save" onclick="saveSettings()">Save settings</button>
        </div>

        <div class="panel-card">
          <div class="panel-header"><h5>Tractive account</h5></div>
          <div class="panel-body" style="padding:20px">
            <p class="mb-1 fw-600" id="tr-current"></p>
            <p class="text-muted" style="font-size:.85rem">The account that owns the GPS tracker. A new login is tried at Tractive first and saved, encrypted, only if it works.</p>
            <p class="text-warning d-none" id="tr-key-note" style="font-size:.85rem">To save a login here, first add a SETTINGS_KEY to the .env file and restart the tracker server. See .env.example.</p>
            <form class="row g-3" style="max-width:480px" onsubmit="changeTractiveLogin('PUT'); return false;">
              <div class="col-12">
                <label class="form-label fw-600" for="tr-email" style="font-size:.85rem">Tractive email</label>
                <input type="email" id="tr-email" class="form-control form-control-sm" autocomplete="off">
              </div>
              <div class="col-12">
                <label class="form-label fw-600" for="tr-password" style="font-size:.85rem">Tractive password</label>
                <input type="password" id="tr-password" class="form-control form-control-sm" autocomplete="new-password">
              </div>
              <div class="col-12">
                <label class="form-label fw-600" for="tr-admin-password" style="font-size:.85rem">Your admin password</label>
                <input type="password" id="tr-admin-password" class="form-control form-control-sm" autocomplete="current-password">
              </div>
              <div class="col-12 d-flex gap-2 flex-wrap">
                <button type="submit" class="btn btn-primary btn-sm" id="tr-save">Test and save</button>
                <button type="button" class="btn btn-sm btn-slate d-none" id="tr-remove" onclick="changeTractiveLogin('DELETE')">Use the .env login instead</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- ── SYSTEM ── -->
      <div id="section-system" class="admin-section">
        <div class="admin-heading">
          <h4>System Info</h4>
          <p>Server and database details</p>
        </div>
        <div class="sys-grid" id="sys-grid">
          <div class="sys-item"><div class="sys-label">Status</div><div class="sys-value">Loading…</div></div>
        </div>

        <!-- Change Admin Password -->
        <div class="panel-card mt-4">
          <div class="panel-header"><h5>Change My Password</h5></div>
          <div class="panel-body" style="padding:20px">
            <div class="row g-3" style="max-width:480px">
              <div class="col-12">
                <label class="form-label fw-600" style="font-size:.85rem">Current Password</label>
                <input type="password" id="ap-current" class="form-control form-control-sm" placeholder="Your current password">
              </div>
              <div class="col-12">
                <label class="form-label fw-600" style="font-size:.85rem">New Password</label>
                <input type="password" id="ap-new" class="form-control form-control-sm" placeholder="New password (min <?php echo setting('adminPasswordMin'); ?> chars)">
              </div>
              <div class="col-12">
                <label class="form-label fw-600" style="font-size:.85rem">Confirm New Password</label>
                <input type="password" id="ap-confirm" class="form-control form-control-sm" placeholder="Repeat new password">
              </div>
              <div class="col-12">
                <button class="btn btn-primary btn-sm" onclick="changeAdminPw()">
                  <i class="bi bi-shield-lock-fill"></i> Update My Password
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

    </main>
  </div>
</div><!-- /admin-app -->

<!-- ══ USER DETAIL MODAL ══ -->
<div class="modal fade" id="userModal" tabindex="-1" aria-labelledby="userModalLabel" aria-hidden="true">
  <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
    <div class="modal-content">
      <div class="modal-header">
        <div class="d-flex align-items-center gap-3">
          <div class="ud-avatar" id="ud-avatar"><i class="bi bi-person" aria-hidden="true"></i></div>
          <div>
            <h5 class="modal-title fw-700 mb-0" id="userModalLabel">User Profile</h5>
            <small id="ud-joined" style="opacity:.8"></small>
          </div>
        </div>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
      </div>
      <div class="modal-body" id="ud-body">
        <div class="text-center py-4"><div class="spinner-border text-primary" role="status"></div></div>
      </div>
      <div class="modal-footer" id="ud-footer" style="display:none">
        <span id="ud-toggle-wrap"></span>
        <button class="btn btn-secondary btn-sm" id="ud-reset-btn"
                onclick="showResetPwForm()">
          <i class="bi bi-key-fill"></i> Reset Password
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
      </div>
    </div>
  </div>
</div>

<!-- ══ RESET PASSWORD MODAL ══ -->
<div class="modal fade" id="resetPwModal" tabindex="-1" aria-labelledby="resetPwLabel" aria-hidden="true">
  <div class="modal-dialog modal-dialog-centered" style="max-width:420px">
    <div class="modal-content">
      <div class="modal-header" >
        <h5 class="modal-title fw-700" id="resetPwLabel">Reset Password</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body">
        <p class="text-muted mb-3" style="font-size:.87rem">
          Setting a new password for: <strong id="rp-name"></strong>
        </p>
        <div class="mb-3">
          <label class="form-label fw-600" style="font-size:.85rem">New Password</label>
          <input type="password" id="rp-new" class="form-control" placeholder="Min <?php echo setting('adminPasswordMin'); ?> characters">
        </div>
        <div class="mb-3">
          <label class="form-label fw-600" style="font-size:.85rem">Confirm Password</label>
          <input type="password" id="rp-confirm" class="form-control" placeholder="Repeat password">
        </div>
        <div id="rp-error" class="text-danger small" style="display:none"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary btn-sm" onclick="submitResetPw()">
          <i class="bi bi-check-lg"></i> Reset Password
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
      </div>
    </div>
  </div>
</div>

<!-- ══ DELETE USER: STEP 1 (CONFIRM) ══ -->
<div class="modal fade" id="delUserConfirmModal" tabindex="-1" aria-labelledby="delUserConfirmLabel" aria-hidden="true">
  <div class="modal-dialog modal-dialog-centered" style="max-width:420px">
    <div class="modal-content">
      <div class="modal-header" >
        <h5 class="modal-title fw-700" id="delUserConfirmLabel">Delete User</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body text-center">
        <p class="fw-600 mb-2">Delete this user? This cannot be undone.</p>
        <p class="text-muted mb-0" style="font-size:.85rem">
          <strong class="du-name"></strong> and all of their pets, geofences and history will be removed.
        </p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-danger btn-sm" onclick="confirmDeleteUser()">
          <i class="bi bi-check-lg"></i> Confirm
        </button>
      </div>
    </div>
  </div>
</div>

<!-- ══ DELETE USER: STEP 2 (ADMIN PASSWORD) ══ -->
<div class="modal fade" id="delUserPwModal" tabindex="-1" aria-labelledby="delUserPwLabel" aria-hidden="true">
  <div class="modal-dialog modal-dialog-centered" style="max-width:420px">
    <div class="modal-content">
      <div class="modal-header" >
        <h5 class="modal-title fw-700" id="delUserPwLabel">Your Password Required</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body">
        <p class="text-muted mb-3" style="font-size:.87rem">
          Enter your admin password to permanently delete: <strong class="du-name"></strong>
        </p>
        <input type="password" id="du-password" class="form-control" placeholder="Your password"
               onkeydown="if(event.key==='Enter')submitDeleteUser()">
        <div id="du-error" class="text-danger small mt-2" style="display:none"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-danger btn-sm" id="du-submit" onclick="submitDeleteUser()">
          <i class="bi bi-trash"></i> Delete Permanently
        </button>
      </div>
    </div>
  </div>
</div>

<!-- ══ PET DETAIL MODAL ══ -->
<div class="modal fade" id="petModal" tabindex="-1" aria-labelledby="petModalLabel" aria-hidden="true">
  <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
    <div class="modal-content">
      <div class="modal-header" id="pet-modal-header"
           style="padding:20px 24px">
        <div class="d-flex align-items-center gap-3 w-100">
          <div id="pd-avatar" style="width:64px;height:64px;border-radius:14px;background:var(--raised);
               display:flex;align-items:center;justify-content:center;font-size:2rem;flex-shrink:0"><i class="paw" aria-hidden="true"></i></div>
          <div class="flex-grow-1">
            <h5 class="modal-title fw-700 mb-0" id="petModalLabel">Pet Profile</h5>
            <small id="pd-subtitle" style="opacity:.8"></small>
          </div>
          <span id="pd-status-badge"></span>
        </div>
        <button type="button" class="btn-close ms-2" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body" id="pd-body" style="padding:24px">
        <div class="text-center py-4"><div class="spinner-border text-primary" role="status"></div></div>
      </div>
      <div class="modal-footer" id="pd-footer" style="display:none">
        <span id="pd-delete-wrap"></span>
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
      </div>
    </div>
  </div>
</div>

<!-- ══ GEOFENCE DETAIL MODAL ══ -->
<div class="modal fade" id="geofenceModal" tabindex="-1" aria-labelledby="geofenceModalLabel" aria-hidden="true">
  <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
    <div class="modal-content">
      <div class="modal-header"
           style="padding:18px 24px">
        <div class="d-flex align-items-center gap-3">
          <div>
            <h5 class="modal-title fw-700 mb-0" id="geofenceModalLabel">Geofence Zone</h5>
            <small id="gf-subtitle" style="opacity:.8"></small>
          </div>
        </div>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body" id="gf-body" style="padding:20px">
        <div class="text-center py-4"><div class="spinner-border text-success" role="status"></div></div>
      </div>
      <div class="modal-footer" id="gf-footer" style="display:none">
        <span id="gf-delete-wrap"></span>
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
      </div>
    </div>
  </div>
</div>

<script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
<script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
<script src="<?php echo asset('src/entities/pet/lib/pet-type.js'); ?>"></script>
<script src="<?php echo asset('src/pages/admin/model/settings.js'); ?>"></script>
<script src="<?php echo asset('src/pages/admin/model/admin.js'); ?>"></script>
</body>
</html>
