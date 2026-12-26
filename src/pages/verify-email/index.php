<?php
require_once __DIR__ . '/../../shared/lib/asset.php';
// Opened from the sign-up email: verifies the account with ?token=..., or offers a new link
$token = preg_match('/^[a-f0-9]{64}$/', $_GET['token'] ?? '') ? $_GET['token'] : '';
?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
  <title>Verify your email - <?php echo settingHtml('siteName'); ?></title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
  <link rel="stylesheet" href="<?php echo asset('src/pages/verify-email/ui/verify-email.css'); ?>">
</head>
<body>
  <div class="card-box">
    <div class="brand"><div class="brand-badge"><i class="paw" aria-hidden="true"></i></div><span><?php echo settingHtml('siteName'); ?></span></div>

    <h1 id="title"><?php echo $token ? 'Verifying your email…' : 'Verify your email'; ?></h1>
    <div id="alert-box" class="alert d-none" role="alert"></div>

    <!-- Shown without a token, or when the link has expired -->
    <form id="resend-form" class="<?php echo $token ? 'd-none' : ''; ?>" novalidate>
      <p class="hint">Enter the email you signed up with and we'll send a new verification link.</p>
      <label for="email" class="visually-hidden">Email address</label>
      <input type="email" id="email" class="form-control tall mb-3" placeholder="Email address" required autocomplete="email">
      <button type="submit" class="btn btn-pill btn-main" id="submit-btn">Send new link</button>
    </form>

    <a href="login.php" class="btn btn-pill btn-main d-none" id="login-btn">Log in</a>
    <a href="login.php" class="back">Back to log in</a>
  </div>

  <script>
    // Values only PHP knows, used by verify-email.js
    const VERIFY_TOKEN = <?php echo json_encode($token); ?>;
  </script>
  <script src="<?php echo asset('src/pages/verify-email/model/verify-email.js'); ?>"></script>
</body>
</html>
