/**
 * PAWS and Pixels — Service Worker
 * Handles background push notifications for geofence alerts.
 * Must be served from the /pawsandpixels/ root (or higher) to control that scope.
 */

const CACHE_NAME = 'paws-v1';

// ── Install ───────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
    self.skipWaiting();
});

// ── Activate ──────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
    event.waitUntil(clients.claim());
});

// ── Push ──────────────────────────────────────────────────────────────────
self.addEventListener('push', event => {
    let payload = {
        title: '🐾 Pet alert',
        body:  'Your pet has a geofence alert.',
        icon:  '/pawsandpixels/assets/img/logo.png',
        badge: '/pawsandpixels/assets/img/logo.png',
        url:   '/pawsandpixels/geofence.php',
        tag:   'geofence-alert'
    };

    try {
        if (event.data) {
            const d = event.data.json();
            payload = { ...payload, ...d };
        }
    } catch (e) {}

    event.waitUntil(
        self.registration.showNotification(payload.title, {
            body:    payload.body,
            icon:    payload.icon,
            badge:   payload.badge,
            tag:     payload.tag,
            renotify: true,
            data:    { url: payload.url },
            actions: payload.actions || [
                { action: 'view', title: '🗺 View Map' },
                { action: 'dismiss', title: 'Dismiss' }
            ]
        })
    );
});

// ── Notification click ────────────────────────────────────────────────────
self.addEventListener('notificationclick', event => {
    event.notification.close();
    if (event.action === 'dismiss') return;

    const targetUrl = (event.notification.data && event.notification.data.url)
        ? event.notification.data.url
        : '/pawsandpixels/geofence.php';

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
            // Focus existing tab if open
            for (const client of list) {
                if (client.url.includes('/pawsandpixels/') && 'focus' in client) {
                    client.navigate(targetUrl);
                    return client.focus();
                }
            }
            // Otherwise open new tab
            if (clients.openWindow) return clients.openWindow(targetUrl);
        })
    );
});
