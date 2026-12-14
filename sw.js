/* Rutas de Estancos – funcionamiento sin conexión.
   La app se abre siempre desde la copia guardada en el móvil (al instante, con o sin cobertura)
   y, si hay internet, se actualiza en segundo plano para la próxima vez. */
const C = 'estancos-app-v3', T = 'estancos-tiles-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(C)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('estancos-app-') && k !== C).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function refresh(req, cache, cached) {
  try {
    // se pide por dirección (no con el objeto de la petición): una petición de navegación no admite opciones
    const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
    if (!res || !res.ok) return res;
    let changed = false;
    const isPage = req.mode === 'navigate' || /(\/|index\.html)$/.test(new URL(req.url).pathname);
    if (cached && isPage) {
      const [a, b] = await Promise.all([cached.text(), res.clone().text()]);
      changed = a !== b;
    }
    const key = new URL(req.url); key.search = '';   // misma entrada aunque la dirección lleve ?parámetros
    await cache.put(key.href, res.clone());
    if (changed) {
      // La página puede estar todavía arrancando: se avisa varias veces (ella ignora los avisos repetidos).
      for (const wait of [0, 2000, 5000, 10000]) {
        await new Promise(r => setTimeout(r, wait));
        const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        cs.forEach(c => c.postMessage({ type: 'update' }));
      }
    }
    return res;
  } catch (err) {
    return null;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  // Teselas del mapa: se guardan según se van viendo, y luego se sirven guardadas.
  if (u.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith(caches.open(T).then(async c => {
      const r = await c.match(req);
      if (r) return r;
      try {
        const n = await fetch(req);
        if (n.ok || n.type === 'opaque') c.put(req, n.clone());
        return n;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    }));
    return;
  }

  // La app: primero la copia guardada; la red solo para actualizar en segundo plano.
  if (u.origin === location.origin) {
    e.respondWith(caches.open(C).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) {
        // se compara con un duplicado: el original se entrega a la página y ya no se puede volver a leer
        e.waitUntil(refresh(req, cache, cached.clone()));
        return cached;
      }
      const res = await refresh(req, cache, null);
      if (res) return res;
      return (await cache.match('index.html')) || new Response('Sin conexión', { status: 503 });
    }));
  }
});
