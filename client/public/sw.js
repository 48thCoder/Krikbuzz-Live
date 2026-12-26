// Cache only the public shell. A new index and all its hashed assets install together.
const PREFIX='krikbuzz-shell-'
const CACHE=PREFIX+'v1'
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE)
  const response=await fetch('/',{cache:'reload'})
  if(!response.ok)throw Error('Missing app shell')
  const html=await response.clone().text()
  const assets=Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),m=>m[1])
  await cache.addAll(['/stadium.webp','/ball.svg','/manifest.webmanifest',...assets])
  await cache.put('/',response)
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const {request}=event
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api')||url.pathname==='/ws')return
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(()=>caches.match('/')))
  }else if(url.pathname.startsWith('/assets/')||['/stadium.webp','/ball.svg','/manifest.webmanifest'].includes(url.pathname)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE)
      const hit=await cache.match(request)
      if(hit)return hit
      const response=await fetch(request)
      if(response.ok)await cache.put(request,response.clone())
      return response
    })())
  }
})
