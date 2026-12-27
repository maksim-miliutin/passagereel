const version = "passagereel-offline-v1";
const fallback = new URL("offline.html", self.registration.scope).href;

self.addEventListener("install", event => {
	event.waitUntil(caches.open(version).then(cache => cache.add(fallback)));
});

self.addEventListener("activate", event => {
	event.waitUntil((async () => {
		for (const name of await caches.keys()) {
			if (name.startsWith("passagereel-offline-") && name !== version) await caches.delete(name);
		}
		await self.clients.claim();
	})());
});

// Never substitute old reports for a failed request.
self.addEventListener("fetch", event => {
	if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
	event.respondWith(fetch(event.request).catch(async () => {
		const cache = await caches.open(version);
		return await cache.match(fallback) ?? Response.error();
	}));
});
