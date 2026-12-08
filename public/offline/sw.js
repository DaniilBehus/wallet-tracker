'use strict';

// Advance this revision whenever any precached asset changes.
const version = 'wallet-offline-v2';
const assets = ['./', './offline.js', './offline.css', './backup-format.js', './manifest.json',
  './icon.png', '../icon.svg', '../theme.css'].map(asset => new URL(asset, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    try {
      await cache.addAll(assets.map(url => new Request(url, { cache: 'reload' })));
    } catch (error) {
      await caches.delete(version);
      throw error;
    }
  })());
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('wallet-offline-') && key !== version) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !assets.includes(event.request.url)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
