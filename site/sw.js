// Prima la rete (così l'app è sempre l'ultima); senza rete, o con poco segnale, la copia salvata
const CACHE='sickbus-32';
const SHELL=['./','index.html','lib.js','ui.js','manifest.webmanifest','icon-192.png','icon-512.png','vendor/pdf.min.js','vendor/pdf.worker.min.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);await c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
// se la pagina arriva dalla copia salvata, anche i suoi file: così non si mescolano due versioni
let saved=false;
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const page=e.request.mode==='navigate';
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),old=await c.match(e.request,{ignoreSearch:true});if(old&&!page&&saved)return old;
    const stop=new AbortController,late=old&&setTimeout(()=>stop.abort(),page?3000:10000);let r;
    try{r=await fetch(e.request,{cache:'no-cache',signal:stop.signal})}catch(err){if(!old)throw err}
    clearTimeout(late);const ok=!!r&&r.ok;if(page)saved=!ok&&!!old;
    if(ok)e.waitUntil(c.put(e.request,r.clone()));
    return ok||!old?r:old;
  })());
});
