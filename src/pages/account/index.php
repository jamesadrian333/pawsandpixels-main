<?php $currentPage = 'account'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <base href="/pawsandpixels/"> <!-- must come first so the CSS/JS paths below resolve from the site root -->
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>Manage Account - <?php echo settingHtml('siteName'); ?></title>

  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0/src/toastify.min.css">
  <script src="https://cdn.jsdelivr.net/npm/toastify-js@1.12.0"></script>

  <link rel="stylesheet" href="<?php echo asset('src/pages/account/ui/account.css'); ?>">
</head>
<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <div class="page-content">
    <div class="account-wrap">
      <div class="page-title">
        <h1>Manage account</h1>
        <p>Update your details and password.</p>
      </div>

      <!-- Your details -->
      <div class="acc-card">
        <h2>Your details</h2>
        <p class="hint">Your phone number shows on your pets' QR pages only if you turn that on for a pet in My Pets.</p>
        <form id="profile-form" novalidate>
          <div class="row g-3">
            <div class="col-sm-6">
              <label class="form-label" for="firstName">First name</label>
              <input class="form-control" id="firstName" required maxlength="100" autocomplete="given-name">
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="lastName">Last name</label>
              <input class="form-control" id="lastName" required maxlength="100" autocomplete="family-name">
            </div>
            <div class="col-12">
              <label class="form-label" for="email">Email</label>
              <input class="form-control" id="email" type="email" disabled>
              <div class="form-text">Your email is used to log in and can't be changed here.</div>
            </div>
            <div class="col-12">
              <label class="form-label" for="phone">Phone</label>
              <input class="form-control" id="phone" type="tel" required maxlength="30" autocomplete="tel" placeholder="+63 912 345 6789">
            </div>
          </div>
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
            <span class="member-since" id="member-since"></span>
            <button type="submit" class="btn btn-save" id="profile-btn">Save details</button>
          </div>
        </form>
      </div>

      <!-- Alert preferences -->
      <div class="acc-card">
        <h2>Alert preferences</h2>
        <p class="hint">For all your pets, on every device. Safe zone alerts are set per zone on the Geofences page.</p>
        <form id="prefs-form" novalidate>
          <div class="form-check form-switch mb-2">
            <input class="form-check-input" type="checkbox" role="switch" id="pref-signal">
            <label class="form-check-label" for="pref-signal">Tell me when a tracker's GPS signal is weak</label>
          </div>
          <div class="form-check form-switch mb-3">
            <input class="form-check-input" type="checkbox" role="switch" id="pref-vaccine">
            <label class="form-check-label" for="pref-vaccine">Remind me when a vaccine is due</label>
          </div>
          <label class="form-label" for="pref-days">Days before the due date</label>
          <input class="form-control" id="pref-days" type="number" min="1" max="30" step="1" style="max-width:140px">
          <div class="form-text">1 to 30. Leave empty for the usual <span id="pref-days-site"></span>.</div>
          <div class="text-end mt-3">
            <button type="submit" class="btn btn-save" id="prefs-btn" disabled>Save preferences</button>
          </div>
        </form>
      </div>

      <!-- Change password -->
      <div class="acc-card">
        <h2>Change password</h2>
        <p class="hint">For your safety, your other devices will be signed out.</p>
        <form id="password-form" novalidate>
          <div class="mb-3">
            <label class="form-label" for="currentPassword">Current password</label>
            <input class="form-control" id="currentPassword" type="password" required autocomplete="current-password">
          </div>
          <div class="row g-3">
            <div class="col-sm-6">
              <label class="form-label" for="newPassword">New password</label>
              <input class="form-control" id="newPassword" type="password" required minlength="<?php echo setting('userPasswordMin'); ?>" autocomplete="new-password" placeholder="At least <?php echo setting('userPasswordMin'); ?> characters">
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="confirmPassword">Confirm new password</label>
              <input class="form-control" id="confirmPassword" type="password" required autocomplete="new-password">
            </div>
          </div>
          <div class="text-end mt-3">
            <button type="submit" class="btn btn-save" id="password-btn">Change password</button>
          </div>
        </form>
      </div>
    </div>
  </div>

  <script src="<?php echo asset('src/shared/api/api.js'); ?>"></script>
  <script src="<?php echo asset('src/shared/auth/auth.js'); ?>"></script>
  <script src="<?php echo asset('src/pages/account/model/account.js'); ?>"></script>
</body>
</html>
