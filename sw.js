// Service worker: מקבל את ההקפצה ומציג את השאלה. לא שולח שום מידע החוצה.
const CACHE = "headache-v1";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// קודם מהרשת (כדי לקבל עדכונים), ואם אין רשת – מהזיכרון
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) {}
  const t = data.t || Date.now();
  e.waitUntil(
    self.registration.showNotification("בדיקה קטנה 💭", {
      body: "כואב לך הראש עכשיו?",
      tag: "headache-question",
      renotify: true,
      icon: "icon-192.png",
      badge: "icon-192.png",
      data: { t },
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const t = (e.notification.data && e.notification.data.t) || Date.now();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        c.postMessage({ q: t });
        return c.focus();
      }
      return self.clients.openWindow("./?q=" + t);
    })
  );
});
