// Guarda o app no celular para abrir sem internet. Os dados ficam no cache do Firestore.
const CACHE = 'wil-app-v5';
const ARQUIVOS = ['./', './index.html', './app.js', './nuvem.js', './cripto.js', './recibo.js', './config.js', './vendor/firebase-wil.js', '../precos.js', '../avisos-regras.js', '../cripto-publica.js', '../vendor/jspdf.umd.min.js', './icone-192.png', './manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Rede primeiro (pega versão nova); sem internet, usa o que está guardado.
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

// Avisos: o robô manda só o necessário (sem nome nem telefone do cliente); tocar abre a lista no app.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_e) { d = { corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'WIL EVENTOS', {
    body: d.corpo || 'Tem orçamento do site esperando resposta.', icon: './icone-192.png', badge: './icone-192.png',
    tag: 'orcamentos-site', renotify: true, data: { url: './#nao-chegaram' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.navigate(alvo); return w.focus(); }
    return self.clients.openWindow(alvo);
  }));
});
