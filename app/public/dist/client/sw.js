/* Change this cache name every time you want to force players 
  to invalidate their cache and download all assets again */

const CACHE_NAME = "CACHE v7.0.1.2026-12-05.0beta.2026-12-04.5beta.2026-12-04.4beta.2026-12-04.3beta.2026-12-04.2beta.2026-12-04.1beta.2026-12-04.0beta.2026-12-02.8beta.2026-12-02.7beta.2026-12-02.6beta.2026-12-02.5beta.2026-12-02.4beta.2026-12-02.3beta.2026-12-02.2beta.2026-12-02.1beta.2026-12-02.1beta.2026-12-02.0beta.2026-11-30.0beta.2026-11-29.0beta.2026-11-28.0beta.2026-11-27.0"

// Cache-first strategy
const cacheFirst = (event) => {
  event.respondWith(
    caches.match(event.request).then((cacheResponse) => {
      return (
        cacheResponse ||
        fetch(event.request).then((networkResponse) => {
          if (networkResponse.ok && networkResponse.status !== 206) {
            // do not cache errors or partial content
            return caches.open(CACHE_NAME).then((cache) => {
              try {
                cache.put(event.request, networkResponse.clone())
              } catch (err) {
                console.error(err)
                // ignore if could not be cached
              }
              return networkResponse
            })
          }
          return networkResponse
        })
      )
    })
  )
}

async function clearObsoleteCaches() {
  const cachesKeys = await caches.keys()
  return Promise.all(
    cachesKeys
      .filter((key) => key !== CACHE_NAME)
      .map((oldCache) => caches.delete(oldCache))
  )
}

self.addEventListener("fetch", async (event) => {
  const url = event.request.url
  if (
    event.request.method === "GET" &&
    (url.includes("/assets/") || url.includes("/SpriteCollab/")) &&
    !url.includes("/assets/portraits/") // portraits are left to the browser's http cache
  )
    cacheFirst(event)
})

self.addEventListener("install", function () {
  self.skipWaiting() // immediately activates this service worker
})

self.addEventListener("activate", (event) => {
  event.waitUntil(clearObsoleteCaches().then(() => self.clients.claim()))
})

self.addEventListener("message", async (event) => {
  if (event.data && event.data.type === "CACHE_STATUS") {
    const keys = await caches.keys()
    const clients = await self.clients.matchAll()
    clients.forEach((client) => {
      client.postMessage({
        type: "CACHE_STATUS",
        version: CACHE_NAME.replace("CACHE v", ""),
        cached: keys.includes(CACHE_NAME)
      })
    })
  }
})
