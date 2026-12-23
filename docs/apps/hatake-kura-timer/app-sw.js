/* 電波があるときはいつも新しい版を使い、遅い・無いときだけ手元の控えを出す。ファイルを足したら A にも足す */
const C='hk-v3',A=['./','./index.html','./voice.js','./yomi.js','./manifest.json','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('hk-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==self.location.origin)return;
 const key=q.mode==='navigate'?'./index.html':q;
 const net=fetch(q).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(C).then(x=>x.put(key,c)))}return r});
 e.respondWith(caches.match(key).then(old=>{if(!old)return net;return Promise.race([net.catch(()=>old),new Promise(ok=>setTimeout(()=>ok(old),4000))])}))});
