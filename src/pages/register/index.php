<?php require_once __DIR__ . '/../../shared/lib/asset.php'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
  <title>Sign Up - <?php echo settingHtml('siteName'); ?></title>

  <!-- Bootstrap 5 -->
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>

  <!-- jQuery -->
  <script src="https://code.jquery.com/jquery-3.6.0.min.js"></script>

  <link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
  <link rel="stylesheet" href="<?php echo asset('src/pages/register/ui/register.css'); ?>">
</head>
<body>
  <div class="register-container">
    <div class="register-header">
      <h2><i class="paw" aria-hidden="true"></i> <?php echo settingHtml('siteName'); ?></h2>
      <p>Create your account</p>
    </div>

    <div class="register-body">
      <div id="alert-box" class="alert d-none" role="alert"></div>

      <form id="register-form" novalidate>
        <!-- Name row -->
        <div class="row g-3 mb-3">
          <div class="col-6">
            <label for="firstName" class="form-label">First name</label>
            <input type="text" class="form-control" id="firstName" placeholder="John"
                   required autocomplete="given-name">
          </div>
          <div class="col-6">
            <label for="lastName" class="form-label">Last name</label>
            <input type="text" class="form-control" id="lastName" placeholder="Doe"
                   required autocomplete="family-name">
          </div>
        </div>

        <!-- Email -->
        <div class="mb-3">
          <label for="email" class="form-label">Email address</label>
          <input type="email" class="form-control" id="email" placeholder="you@example.com"
                 required autocomplete="email">
          <div class="email-hint small mt-1" id="email-hint" aria-live="polite"></div>
        </div>

        <!-- Phone -->
        <div class="mb-3">
          <label for="phone" class="form-label">Phone</label>
          <input type="tel" class="form-control" id="phone" placeholder="+63 912 345 6789"
                 required autocomplete="tel">
        </div>

        <!-- Password -->
        <div class="mb-3">
          <label for="password" class="form-label">Password</label>
          <div class="password-wrapper">
            <input type="password" class="form-control" id="password"
                   placeholder="At least <?php echo setting('userPasswordMin'); ?> characters" required minlength="<?php echo setting('userPasswordMin'); ?>"
                   autocomplete="new-password">
            <button type="button" class="password-toggle" id="pwd-toggle1" onclick="togglePassword('password','pwd-toggle1')" aria-label="Show password">Show</button>
          </div>
          <div class="strength-bar-track">
            <div class="strength-bar-fill" id="strength-fill"></div>
          </div>
          <div class="strength-label text-muted" id="strength-label"></div>
        </div>

        <!-- Confirm password -->
        <div class="mb-4">
          <label for="confirmPassword" class="form-label">Confirm password</label>
          <div class="password-wrapper">
            <input type="password" class="form-control" id="confirmPassword"
                   placeholder="Re-enter your password" required
                   autocomplete="new-password">
            <button type="button" class="password-toggle" id="pwd-toggle2" onclick="togglePassword('confirmPassword','pwd-toggle2')" aria-label="Show password">Show</button>
          </div>
        </div>

        <button type="submit" class="btn btn-register" id="register-btn">Create account</button>
      </form>

      <!-- Shown after sign-up: the account works once the emailed link is opened -->
      <div id="check-email" class="text-center d-none">
        <h5 class="fw-bold mt-2">Check your email</h5>
        <p class="text-muted mb-1">We sent a verification link to</p>
        <p class="fw-semibold" id="sent-to"></p>
        <p class="text-muted small">Open it to activate your account, then log in. It may take a minute, so check your Spam folder too. The link expires in <?php echo countText(setting('verifyLinkHours'), 'hour'); ?>.</p>
        <button type="button" class="btn btn-outline-secondary btn-sm" id="resend-btn">Resend email</button>
        <a href="login.php" class="btn btn-register mt-3">Go to log in</a>
      </div>

      <div class="text-center have-account">
        <small class="text-muted">
          Already have an account?
          <a href="login.php" class="text-decoration-none fw-semibold">Log in</a>
        </small>
      </div>
    </div>
  </div>

  <script src="<?php echo asset('src/pages/register/model/register.js'); ?>"></script>
</body>
</html>
