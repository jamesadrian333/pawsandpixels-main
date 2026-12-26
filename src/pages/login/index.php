<?php require_once __DIR__ . '/../../shared/lib/asset.php'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
  <!-- Same app details as src/shared/ui/head.php, so "Add to Home Screen" works from the login page too -->
  <link rel="manifest" href="/pawsandpixels/manifest.json">
  <link rel="apple-touch-icon" href="/pawsandpixels/assets/img/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="<?php echo settingHtml('shortName'); ?>">
  <meta name="theme-color" content="#1a1d21">
  <title>Login - <?php echo settingHtml('siteName'); ?></title>

  <!-- Bootstrap 5 -->
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>

  <!-- jQuery -->
  <script src="https://code.jquery.com/jquery-3.6.0.min.js"></script>

  <link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
  <link rel="stylesheet" href="<?php echo asset('src/pages/login/ui/login.css'); ?>">
</head>
<body>
  <div class="auth-page">

    <!-- Left: brand + map picture + headline -->
    <section class="hero" aria-hidden="true">
      <div class="brand"><div class="brand-badge"><i class="paw" aria-hidden="true"></i></div><span><?php echo settingHtml('siteName'); ?></span></div>

      <!-- A pet's walk home: streets, a safe zone, the recorded route, and the collar tag -->
      <div class="hero-map">
        <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice">
          <g fill="none" stroke="#fff" stroke-linecap="round">
            <path stroke="#c3d8ba" stroke-width="150" d="M690 90h60"/>
            <path stroke="#b4cfe0" stroke-width="58" d="M-20 470C120 430 200 500 330 470S560 520 830 430"/>
            <g stroke-width="22"><path d="M-20 150 820 60"/><path d="M250-20 330 540"/><path d="M-20 390 820 310"/></g>
            <g stroke-width="11"><path d="M-20 265 820 185"/><path d="M80-20 150 440"/><path d="M165-20 240 430"/><path d="M430-20 490 540"/><path d="M540-20 610 540"/><path d="M700 170 740 540"/><path d="M300 210 440 20"/><path d="M500 340 620 200"/></g>
          </g>
          <circle cx="470" cy="236" r="132" fill="#1f7a45" fill-opacity=".16" stroke="#1f7a45" stroke-width="4"/>
          <path d="M112 388 98 290 215 278 197 152 275 143 295 232 385 222" fill="none" stroke="var(--brand-2)" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="1 13"/>
          <circle cx="112" cy="388" r="9" fill="#fff" stroke="var(--brand-2)" stroke-width="5"/>
          <g transform="translate(470 236)">
            <circle cy="-62" r="13" fill="none" stroke="#fff" stroke-width="13"/><circle cy="-62" r="13" fill="none" stroke="#565e68" stroke-width="6"/>
            <circle r="52" fill="var(--brand-2)" stroke="#fff" stroke-width="6"/>
            <text y="8" text-anchor="middle" fill="#fff" font-family="Overpass, sans-serif" font-size="27" font-weight="800">Boki</text>
          </g>
        </svg>
      </div>

      <h2 class="hero-title">Real Time GPS Monitoring,<br>Pet Manager and<br>Virtual Fence.</h2>
    </section>

    <!-- Right: login panel -->
    <main class="panel">
      <div class="mobile-brand"><div class="brand-badge"><i class="paw" aria-hidden="true"></i></div><span><?php echo settingHtml('siteName'); ?></span></div>

      <h1>Welcome back</h1>
      <p class="subtitle">Log in to check on your pets.</p>

      <div id="alert-box" class="alert d-none" role="alert"></div>

      <form id="login-form" novalidate>
        <div class="mb-3">
          <label for="email" class="field-label">Email</label>
          <input type="email" class="form-control tall" id="email" name="email"
                 placeholder="you@example.com" required autocomplete="email">
        </div>

        <div class="mb-3">
          <div class="row-between">
            <label for="password" class="field-label">Password</label>
            <a href="forgot-password.php" class="forgot">Forgot password?</a>
          </div>
          <div class="password-wrapper">
            <input type="password" class="form-control tall" id="password" name="password"
                   placeholder="Enter your password" required autocomplete="current-password">
            <button type="button" class="password-toggle" id="pwd-toggle" onclick="togglePassword()" aria-label="Show password">Show</button>
          </div>
        </div>

        <!-- How long each choice lasts: Admin Panel → Settings → Accounts and login -->
        <div class="mb-3 form-check">
          <input type="checkbox" class="form-check-input" id="remember" name="remember">
          <label class="form-check-label" for="remember">Remember me <span class="text-muted">(stay logged in for <?php echo countText(setting('sessionDaysRemember'), 'day'); ?>)</span></label>
        </div>

        <button type="submit" class="btn btn-main" id="login-btn">Log in</button>
      </form>

      <p class="signup">New to <?php echo settingHtml('siteName'); ?>? <a href="register.php">Create an account</a></p>
    </main>
  </div>

  <script src="<?php echo asset('src/pages/login/model/login.js'); ?>"></script>
</body>
</html>
