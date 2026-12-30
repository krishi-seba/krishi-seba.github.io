/* কৃষি সেবা — PWA service worker
   App shell precache + stale-while-revalidate; offline-এ cached shell।
   Supabase API/auth কখনো cache নয় (হিসাব app নিজে localStorage-এ রাখে)। */
var CACHE = "krishi-seba-v2";
var SHELL = [
  ".", "index.html", "manifest.json",
  "assets/styles.css", "assets/config.js", "assets/calc.js", "assets/qr.js", "assets/app.js",
  "assets/logo.jpeg", "assets/icon-192.png", "assets/icon-512.png",
];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  var isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== self.location.origin && !isFont) return; // Supabase ইত্যাদি: network only
  // পেজ navigation: network আগে, offline হলে cached shell (যেকোনো ?grahak= লিংকেও)
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put("index.html", copy); });
        }
        return res;
      }).catch(function () {
        return caches.match("index.html").then(function (hit) {
          return hit || caches.match(".");
        });
      })
    );
    return;
  }
  // বাকি shell/font: stale-while-revalidate
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        if (res && (res.ok || res.type === "opaque")) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
