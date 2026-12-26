<?php
/**
 * Gives the page the site settings (Admin Panel → Settings):
 *   JavaScript: APP_CONFIG.mapZoom   CSS: var(--brand-1), rgba(var(--brand-1-rgb), .2)   PHP: settingHtml('siteName')
 * Included by src/shared/ui/head.php and by the pages that don't use it. Must come before the page's own CSS and JS.
 */
require_once __DIR__ . '/../../../api/settings-helper.php';
$brandRgb = function ($key) { return implode(',', sscanf(setting($key), '#%2x%2x%2x')); };
// JSON_HEX_TAG: a value containing "</script>" can't end this script early
?>
<style>:root { --brand-1: <?php echo setting('colorPrimary'); ?>; --brand-2: <?php echo setting('colorSecondary'); ?>;
        --brand-1-rgb: <?php echo $brandRgb('colorPrimary'); ?>; --brand-2-rgb: <?php echo $brandRgb('colorSecondary'); ?>; }</style>
<script>const APP_CONFIG = <?php echo json_encode(publicSettings(), JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE); ?>;</script>
