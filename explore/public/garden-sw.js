/* To switch this worker off, replace this file with one whose activate handler calls self.registration.unregister(). */
const SW_VERSION='2026-12-08-1';
const OFFLINE='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Garden</title><body style="margin:0;min-height:100svh;display:grid;place-items:center;background:#06060a;color:#d0b090;font:italic 20px/1.4 \'Cormorant Garamond\',Cormorant,Georgia,serif;text-align:center;padding:24px">The Garden is resting.. reconnect to walk the beds.</body>';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{if(self.registration.navigationPreload)await self.registration.navigationPreload.enable();await self.clients.claim();})()));
self.addEventListener('fetch',e=>{if(e.request.mode!=='navigate')return;e.respondWith((async()=>{try{return (await e.preloadResponse)||await fetch(e.request);}catch{return new Response(OFFLINE,{headers:{'Content-Type':'text/html; charset=utf-8'}});}})());});
