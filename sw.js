const CACHE='franx-pwa-v2.9.105-coach-mesocycle';
const AUTH_LIB='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const FILES=['./index.html','./manifest.json','./connect-config.js','./icon-192.png','./icon-512.png'];
const shell=new URL('./index.html',self.registration.scope).href;
const root=new URL('./',self.registration.scope).href;
const assets=new Set(FILES.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(FILES.map(f=>new Request(new URL(f,self.registration.scope).href,{cache:'reload'})));
 try{await c.add(new Request(AUTH_LIB,{cache:'reload'}))}catch(_){}
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('franx-pwa-')&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim();
})()));
async function cached(key){return (await caches.open(CACHE)).match(key)}
async function network(request,key,allowStore,event){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6000);
 try{
  const response=await fetch(request,{signal:controller.signal});
  clearTimeout(timer);
  if(response.ok){
   if(allowStore&&!response.redirected){try{const clone=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(key,clone)).catch(()=>{}))}catch(_){}}
   return response;
  }
  if(response.status>=500)return (await cached(key))||response;
  return response;
 }catch(_){return (await cached(key))||Response.error()}finally{clearTimeout(timer)}
}
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET')return;
 if(r.url===AUTH_LIB){e.respondWith(network(r,AUTH_LIB,true,e));return;}
 const u=new URL(r.url);if(u.origin!==self.location.origin)return;
 const base=u.origin+u.pathname;
 if(r.mode==='navigate'&&(base===root||base===shell)){
  // OAuth and password-reset query strings are never stored. Leave the address intact for Supabase.
  e.respondWith(network(r,shell,!u.search&&!u.hash,e));return;
 }
 if(!u.search&&!u.hash&&assets.has(r.url))e.respondWith(network(r,r.url,true,e));
});
self.addEventListener('notificationclick',e=>{
 const n=e.notification;
 if(!n.data?.ffWatch&&!n.data?.ffNotice&&!/^(daily|weekly)-\d{4}-\d{2}-\d{2}$/.test(n.tag||''))return;
 n.close();e.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const target=windows.find(c=>{try{const u=new URL(c.url);return u.origin===self.location.origin&&(u.origin+u.pathname===root||u.origin+u.pathname===shell)}catch(_){return false}});
  if(target){if(n.data?.ffPush){target.postMessage({type:'FF18_OPEN_NOTICES'});}return target.focus();}
  return self.clients.openWindow(n.data?.ffPush?shell+'#ff18-notices':shell);
 })());
});

async function ff34Receipt(kind){
 try{
  const c=await caches.open('ff34-receipts');
  await c.put(new URL('./ff34-'+kind,self.registration.scope).href,new Response(String(Date.now())));
 }catch{}
}
self.addEventListener('push',e=>{e.waitUntil((async()=>{let p={};try{p=e.data?.json()||{}}catch(_){};if(p?.kind==='creatine'){
 await self.registration.showNotification('FRANXFITNESS',{body:'¿Ya has tomado tu creatina hoy? 💪',tag:'ff51-creatine',icon:'./icon-192.png',data:{ffNotice:true,ffPush:true}});
 return;
}
if(p?.kind==='rest'){
 const c=await caches.open('ff19-rest'),key=new URL('./ff19-current',self.registration.scope).href;
 const r=await c.match(key);if(!r)return;
 const v=await r.json();
 if(!p.token||v.shown||p.token!==v.token||v.due!==p.due||Date.now()-p.due>45000)return;
 await self.registration.showNotification('FRANXFITNESS',{body:'¡Descanso terminado! A por la siguiente serie.',tag:'ff-rest-timer',icon:'./icon-192.png',data:{ffWatch:true}});
 await ff34Receipt("rest");
 const check=await c.match(key);if(check&&(await check.json()).token===p.token)await c.put(key,new Response(JSON.stringify({...v,shown:true})));
 return;
}
await self.registration.showNotification('FRANXFITNESS',{body:p.body==='Notificaciones push activas.'?p.body:'Tienes un nuevo aviso. Abre la app para consultarlo.',icon:'./icon-192.png',tag:typeof p.tag==='string'?p.tag.slice(0,100):'ff18-notice',data:{ffNotice:true,ffPush:true}});
if(p.body==='Notificaciones push activas.')await ff34Receipt('test');
})())});
