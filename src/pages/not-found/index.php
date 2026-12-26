<?php require_once __DIR__ . '/../../shared/lib/asset.php'; ?>
<!DOCTYPE html>
<html lang="en" data-bs-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <?php require_once __DIR__ . '/../../shared/config/config.php'; ?>
  <title>404 - Page Not Found</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="/pawsandpixels/<?php echo asset('src/shared/ui/theme.css'); ?>">
  <link rel="stylesheet" href="/pawsandpixels/<?php echo asset('src/pages/not-found/ui/not-found.css'); ?>">
</head>
<body>
  <div class="error-container">
    <div class="error-code">404</div>
    <div class="error-message">Page not found</div>
    <p class="mb-4">This address doesn't lead anywhere. It may have been moved or typed wrong.</p>
    <a href="/pawsandpixels/" class="btn-home">Go to Home</a>
  </div>
</body>
</html>
