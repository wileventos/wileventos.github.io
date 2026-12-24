// O app mudou para sistema.wileventos.com.br: este service worker apaga o cache antigo e se desliga.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())await caches.delete(k);await self.registration.unregister();for(const c of await self.clients.matchAll({type:'window'}))c.navigate('https://sistema.wileventos.com.br/');})()));
