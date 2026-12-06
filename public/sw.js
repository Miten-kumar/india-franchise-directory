/* global self, caches */
const cacheName = "franchisedekho-offline-v1";
const offline = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.add(offline)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("franchisedekho-offline-") && key !== cacheName,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    url.origin !== self.location.origin
  )
    return;
  if (
    !/^\/(?:about\/?$|directory\/?$|compare\/?$|calculators\/?$|(?:brands|categories|locations|investment)\/|$)/.test(
      url.pathname,
    ) ||
    /\/review\/?$/.test(url.pathname)
  )
    return;
  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(offline)) ?? Response.error();
    }),
  );
});
