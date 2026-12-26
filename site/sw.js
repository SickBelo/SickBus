// Prima la rete (così l'app è sempre l'ultima), senza rete la copia salvata
const CACHE='sickbus-12';
const SHELL=['./','index.html','lib.js','ui.js','manifest.webmanifest','icon-192.png','icon-512.png','vendor/pdf.min.js','vendor/pdf.worker.min.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);await c.addAll(SHELL);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok)c.put(e.request,r.clone());return r}
    catch(err){const r=await c.match(e.request,{ignoreSearch:true});if(r)return r;throw err}
  })());
});
