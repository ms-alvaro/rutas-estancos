const C='estancos-app-v1',T='estancos-tiles-v1';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','manifest.webmanifest','icon.png'])));self.skipWaiting()});
self.addEventListener('activate',e=>self.clients.claim());
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.hostname.endsWith('tile.openstreetmap.org')){
    e.respondWith(caches.open(T).then(async c=>{const r=await c.match(e.request);if(r)return r;try{const n=await fetch(e.request);if(n.ok||n.type==='opaque')c.put(e.request,n.clone());return n}catch(err){return new Response('',{status:504})}}));return;
  }
  if(u.origin===location.origin){
    e.respondWith(fetch(e.request).then(n=>{caches.open(C).then(c=>c.put(e.request,n.clone()));return n}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
  }
});
