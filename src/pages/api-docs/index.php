<?php $currentPage = 'api-docs'; ?>
<!DOCTYPE html>
<html lang="en">
<head>
  <?php include __DIR__ . '/../../shared/ui/head.php'; ?>
  <title>API Documentation - <?php echo settingHtml('siteName'); ?></title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.5/swagger-ui.css">
  <link rel="stylesheet" href="<?php echo asset('src/pages/api-docs/ui/api-docs.css'); ?>">
</head>
<body>
  <?php include __DIR__ . '/../../widgets/navbar/ui/navbar.php'; ?>

  <div class="docs-header">
    <h1>API Documentation</h1>
    <p>Interactive API documentation for <?php echo settingHtml('siteName'); ?></p>
  </div>

  <div id="swagger-ui"></div>

  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.5/swagger-ui-bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.5/swagger-ui-standalone-preset.js"></script>

  <script src="<?php echo asset('src/pages/api-docs/model/api-docs.js'); ?>"></script>
</body>
</html>
