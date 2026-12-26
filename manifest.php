<?php
/**
 * App details for "Add to Home Screen", with the names from Admin Panel → Settings.
 * .htaccess serves this file as manifest.json.
 */
header('Content-Type: application/manifest+json');
require_once __DIR__ . '/api/settings-helper.php';

echo json_encode([
    'name'             => setting('siteName'),
    'short_name'       => setting('shortName'),
    'description'      => 'Real-time pet GPS tracking, safe zones and alerts',
    'start_url'        => '/pawsandpixels/home.php',
    'scope'            => '/pawsandpixels/',
    'display'          => 'standalone',
    'background_color' => '#1a1d21',
    'theme_color'      => '#1a1d21',
    'icons'            => [
        ['src' => '/pawsandpixels/assets/img/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png'],
        ['src' => '/pawsandpixels/assets/img/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png']
    ]
], JSON_UNESCAPED_SLASHES);
