/* SGPS service worker: shows push notifications (config/push.php sends them).
   It does not cache pages; the site works exactly as before without it.
   Tapping a notification opens SGPS (or focuses the open tab) on the right
   page, and the bell notification is marked as read there. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch(e){ data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'SGPS';
  const options = {
    body: data.body || 'You have a new notification.',
    icon: 'css/images/icon-192.png',
    badge: 'css/images/badge-96.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || './' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const scope = self.registration.scope;
    const open = all.find(c => c.url.startsWith(scope));
    if(open){
      await open.focus();
      open.postMessage({ type: 'sgps-open-notification', url: target });
      return;
    }
    await self.clients.openWindow(target);
  })());
});
