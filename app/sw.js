// Guarda o app no celular para abrir sem internet. Os dados ficam no cache do Firestore.
const CACHE = 'wil-app-v1';
const ARQUIVOS = ['./', './index.html', './app.js', './nuvem.js', './cripto.js', './recibo.js', './config.js', './vendor/firebase-wil.js', '../precos.js', '../vendor/jspdf.umd.min.js', './icone-192.png', './manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Rede primeiro (pega versão nova); sem internet, usa o que está guardado.
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
