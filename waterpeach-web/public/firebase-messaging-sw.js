/* Service Worker for waterpeach Web Push (FCM) out-of-band Guardian Alerts. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: "Cảnh báo Waterpeach", body: event.data?.text() || "" } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || "Cảnh báo Cầu dao xã hội · Waterpeach";
  const options = {
    body: notif.body || "Có giao dịch bất thường đang chờ bạn xác minh cho người thân.",
    icon: "/pwa-icon-192.png",
    badge: "/pwa-icon-192.png",
    tag: data.tx_id ? `wp-alert-${data.tx_id}` : "wp-alert",
    requireInteraction: true,
    data: {
      url: data.click_action || "/guardian",
      tx_id: data.tx_id || null,
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/guardian";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
