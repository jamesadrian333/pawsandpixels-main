<!-- Navigation Bar Component -->
<?php
// The admin panel is separate from user accounts: it gets no user links, bell or user Sign Out,
// so nothing in its menu leads into whichever user is logged in on this browser.
$isAdmin = ($currentPage === 'admin');

// [page id, link, icon class, label]: used by the top links and the phone tab bar
$navItems = $isAdmin ? [['admin', 'admin.php', 'bi bi-shield-lock', 'Admin Panel']] : [
  ['home', 'home.php', 'bi bi-house', 'Home'],
  ['pets', 'pets.php', 'paw', 'My Pets'],
  ['track', 'index.php', 'bi bi-broadcast', 'Live Track'],
  ['geofence', 'geofence.php', 'bi bi-geo-alt', 'Geofences'],
  ['account', 'account.php', 'bi bi-person', 'Account'],
];
?>
<nav class="navbar navbar-expand-lg navbar-dark fixed-top">
  <div class="container-fluid px-3">
    <a class="navbar-brand fw-bold" href="<?php echo $isAdmin ? 'admin.php' : 'home.php'; ?>"><i class="paw" aria-hidden="true"></i> <?php echo settingHtml('shortName'); ?></a>

    <div class="collapse navbar-collapse" id="navbarNav">
      <!-- Left nav links -->
      <ul class="navbar-nav me-auto">
        <?php foreach ($navItems as $item): ?>
        <li class="nav-item">
          <a class="nav-link <?php echo ($currentPage === $item[0]) ? 'active' : ''; ?>" href="<?php echo $item[1]; ?>"><?php echo $item[3]; ?></a>
        </li>
        <?php endforeach; ?>
      </ul>
    </div>

      <!-- Right side (outside the collapse: stays in the top bar on phones) -->
      <div class="d-flex align-items-center gap-2 ms-auto">
        <?php if ($isAdmin): ?>
        <span class="text-white-50 d-none d-sm-inline" style="font-size:.8rem"><span id="admin-name">Administrator</span></span>
        <button class="btn btn-light btn-sm" onclick="adminLogout()" style="white-space:nowrap">Sign Out</button>
        <?php else: ?>
        <!-- Alert bell: saved geofence enter/exit alerts (src/features/pet-alerts/ui/alert-bell.js) -->
        <div class="dropdown" id="alert-bell">
          <button class="btn btn-sm nav-bell position-relative" type="button"
                  data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false" aria-label="Alerts">
            <i class="bi bi-bell"></i>
            <span id="alert-bell-count" class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none">0</span>
          </button>
          <div class="dropdown-menu dropdown-menu-end alert-menu">
            <div class="alert-menu-head">
              <span>Alerts</span>
              <button type="button" id="alert-bell-readall">Mark all read</button>
            </div>
            <div id="alert-bell-list"><div class="alert-menu-empty">Loading…</div></div>
          </div>
        </div>

        <span class="text-white-50 d-none d-lg-inline" style="font-size:.8rem" id="user-name"></span>
        <button class="btn btn-light btn-sm" onclick="logout()" style="white-space:nowrap">Sign Out</button>
        <?php endif; ?>
      </div>
  </div>
</nav>

<?php if (!$isAdmin): /* the admin panel has its own section tabs on phones */ ?>
<!-- Phones and small tablets: page links as a bottom tab bar -->
<nav class="bottom-nav d-lg-none" aria-label="Main">
  <?php foreach ($navItems as $item): ?>
  <a class="bottom-nav-item <?php echo ($currentPage === $item[0]) ? 'active' : ''; ?>" href="<?php echo $item[1]; ?>"<?php echo ($currentPage === $item[0]) ? ' aria-current="page"' : ''; ?>>
    <i class="bottom-nav-icon <?php echo $item[2]; ?>" aria-hidden="true"></i><?php echo $item[3]; ?>
  </a>
  <?php endforeach; ?>
</nav>
<script src="<?php echo asset('src/features/pet-alerts/ui/alert-bell.js'); ?>"></script>
<?php endif; ?>
