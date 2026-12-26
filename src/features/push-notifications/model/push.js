/**
 * PAWS and Pixels — Push Notification Manager
 * Registers the Service Worker and manages push subscriptions.
 * Include this script on any page that should receive geofence push alerts.
 */

const PushManager = (() => {
    const PUSH_API   = window.location.origin + '/pawsandpixels/api/push.php';
    const SW_PATH    = '/pawsandpixels/sw.js';
    const SW_SCOPE   = '/pawsandpixels/';

    let _swReg  = null;
    let _vapidKey = null;

    // ── Utility: base64url → Uint8Array ──────────────────────────────────
    function urlBase64ToUint8Array(base64String) {
        const padding = '='.repeat((4 - base64String.length % 4) % 4);
        const base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw     = atob(base64);
        return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
    }

    // ── Fetch VAPID public key from PHP API ───────────────────────────────
    async function getVapidKey() {
        if (_vapidKey) return _vapidKey;
        const res  = await fetch(`${PUSH_API}?action=vapid-key`);
        const data = await res.json();
        _vapidKey  = data.publicKey;
        return _vapidKey;
    }

    // ── Get auth token from Auth module ───────────────────────────────────
    function getToken() {
        try {
            const u = Auth.getUser();
            return u ? (u.token || localStorage.getItem('authToken') || '') : '';
        } catch(e) {
            return localStorage.getItem('authToken') || '';
        }
    }

    // ── Register the Service Worker ───────────────────────────────────────
    async function registerSW() {
        if (!('serviceWorker' in navigator)) {
            console.warn('[Push] Service Workers not supported');
            return null;
        }
        if (_swReg) return _swReg;
        try {
            _swReg = await navigator.serviceWorker.register(SW_PATH, { scope: SW_SCOPE });
            console.log('[Push] SW registered:', _swReg.scope);
            return _swReg;
        } catch (e) {
            console.error('[Push] SW registration failed:', e);
            return null;
        }
    }

    // ── Subscribe this browser to push ────────────────────────────────────
    async function subscribe() {
        if (!('Notification' in window)) {
            console.warn('[Push] Notifications not supported');
            return false;
        }

        // Request permission
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
            console.warn('[Push] Permission denied');
            return false;
        }

        const reg = await registerSW();
        if (!reg) return false;

        try {
            const vapidKey = await getVapidKey();
            const sub = await reg.pushManager.subscribe({
                userVisibleOnly:      true,
                applicationServerKey: urlBase64ToUint8Array(vapidKey)
            });

            // Save subscription to server
            const token = getToken();
            const res = await fetch(`${PUSH_API}?action=subscribe`, {
                method:  'POST',
                headers: {
                    'Content-Type':  'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(sub)
            });
            const data = await res.json();
            if (data.status === 200) {
                console.log('[Push] Subscribed successfully');
                return true;
            } else {
                console.error('[Push] Server rejected subscription:', data.message);
                return false;
            }
        } catch (e) {
            console.error('[Push] Subscribe error:', e);
            return false;
        }
    }

    // ── Unsubscribe this browser ──────────────────────────────────────────
    async function unsubscribe() {
        const reg = await registerSW();
        if (!reg) return;
        const sub = await reg.pushManager.getSubscription();
        if (!sub) return;

        const token = getToken();
        await fetch(`${PUSH_API}?action=unsubscribe`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ endpoint: sub.endpoint })
        });
        await sub.unsubscribe();
        console.log('[Push] Unsubscribed');
    }

    // ── Check current subscription state ─────────────────────────────────
    async function getState() {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            return { supported: false, permission: 'denied', subscribed: false };
        }
        const reg = await registerSW();
        if (!reg) return { supported: true, permission: Notification.permission, subscribed: false };
        const sub = await reg.pushManager.getSubscription();
        return {
            supported:   true,
            permission:  Notification.permission,
            subscribed:  !!sub
        };
    }

    // ── Auto-init: register SW silently on page load ──────────────────────
    window.addEventListener('load', () => registerSW());

    return { subscribe, unsubscribe, getState, registerSW };
})();
