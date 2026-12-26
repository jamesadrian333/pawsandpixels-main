<?php require_once __DIR__ . '/../lib/asset.php'; ?>
<!-- Common Head Section -->
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<!-- Site settings for the page's CSS and JS -->
<?php require_once __DIR__ . '/../config/config.php'; ?>

<!-- Installable app: on iPhone, "Add to Home Screen" then opens as an app, which push notifications need -->
<link rel="manifest" href="/pawsandpixels/manifest.json">
<link rel="apple-touch-icon" href="/pawsandpixels/assets/img/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="<?php echo settingHtml('shortName'); ?>">
<meta name="theme-color" content="#1a1d21">

<!-- Bootstrap 5 -->
<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>

<!-- jQuery -->
<script src="https://code.jquery.com/jquery-3.6.0.min.js"></script>

<!-- Bootstrap Icons -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.css">

<!-- Theme (colors, typeface, basic controls), then the styles shared by pages with the navbar -->
<!-- ?v= changes whenever the file is edited, so browsers don't keep an old cached copy -->
<link rel="stylesheet" href="<?php echo asset('src/shared/ui/theme.css'); ?>">
<link rel="stylesheet" href="<?php echo asset('src/shared/ui/common.css'); ?>">
