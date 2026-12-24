/* Rutas de Estancos – funcionamiento sin conexión.
   La app se abre siempre desde la copia guardada en el móvil (al instante, con o sin cobertura)
   y, si hay internet, se actualiza en segundo plano para la próxima vez. */
const C = 'estancos-app-v100';
// El mapa descargado se guarda aparte ('estancos-mapa-v1') y lo gestiona la propia app: no se toca aquí.
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(C)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// borra copias de versiones anteriores (la versión vieja puede recrear la suya mientras se actualiza)
const purge = () => caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('estancos-app-') && k !== C) || k === 'estancos-tiles-v1').map(k => caches.delete(k))));

self.addEventListener('activate', e => {
  e.waitUntil(purge().then(() => self.clients.claim()));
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
    if (isPage) {
      // la página se guarda con sus dos nombres ('./' e 'index.html') para no abrir nunca una copia vieja
      const scope = self.registration.scope;
      await cache.put(new URL('./', scope).href, res.clone());
      await cache.put(new URL('index.html', scope).href, res.clone());
    } else await cache.put(key.href, res.clone());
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

  // La app: primero la copia guardada; la red solo para actualizar en segundo plano.
  if (u.origin === location.origin) {
    if (req.mode === 'navigate') purge();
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
