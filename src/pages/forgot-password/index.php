<?php
require_once __DIR__ . '/../../shared/lib/asset.php';
// With ?token=... this page sets a new password; without it, it asks for the email to send a link to
$token = preg_match('/^[a-f0-9]{64}$/', $_GET['token'] ?? '') ? $_GET['token'] : '';
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
  <title><?php echo $token ? 'Set a new password' : 'Forgot password'; ?> - <?php echo settingHtml('siteName'); ?></title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
  <link rel="stylesheet" href="<?php echo asset('src/pages/forgot-password/ui/forgot-password.css'); ?>">
</head>
<body>
  <div class="card-box">
    <div class="brand"><div class="brand-badge"><i class="paw" aria-hidden="true"></i></div><span><?php echo settingHtml('siteName'); ?></span></div>

    <div id="alert-box" class="alert d-none" role="alert"></div>

    <?php if (!$token): ?>
    <h1>Forgot your password?</h1>
    <p class="hint">Enter your account email and we'll send you a link to set a new password.</p>
    <form id="forgot-form" novalidate>
      <label for="email" class="visually-hidden">Email address</label>
      <input type="email" id="email" class="form-control tall mb-3" placeholder="Email address" required autocomplete="email">
      <button type="submit" class="btn btn-pill btn-main" id="submit-btn">Send reset link</button>
    </form>
    <?php else: ?>
    <h1>Set a new password</h1>
    <p class="hint">Choose a new password (at least <?php echo setting('userPasswordMin'); ?> characters).</p>
    <form id="reset-form" novalidate>
      <label for="password" class="visually-hidden">New password</label>
      <input type="password" id="password" class="form-control tall mb-3" placeholder="New password" required minlength="<?php echo setting('userPasswordMin'); ?>" autocomplete="new-password">
      <label for="confirm" class="visually-hidden">Confirm new password</label>
      <input type="password" id="confirm" class="form-control tall mb-3" placeholder="Confirm new password" required autocomplete="new-password">
      <button type="submit" class="btn btn-pill btn-main" id="submit-btn">Change password</button>
    </form>
    <?php endif; ?>

    <a href="login.php" class="back">Back to log in</a>
  </div>

  <script>
    // Values only PHP knows, used by forgot-password.js
    const RESET_TOKEN = <?php echo json_encode($token); ?>;
  </script>
  <script src="<?php echo asset('src/pages/forgot-password/model/forgot-password.js'); ?>"></script>
</body>
</html>
