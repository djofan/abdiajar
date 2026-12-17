import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const origin='https://abdiajar.test';
const swSource=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
const clientSource=readFileSync(new URL('../public/pwa.js',import.meta.url),'utf8').replace(/export /g,'');

function workerFixture(){
 const events={},stores=new Map(),calls={fetch:[],cached:[],deleted:[],claimed:0,activated:0};
 const key=request=>new URL(typeof request==='string'?request:request.url,origin).href;
 const caches={async keys(){return [...stores.keys()];},async delete(name){calls.deleted.push(name);return stores.delete(name);},async open(name){
  if(!stores.has(name))stores.set(name,new Map());const entries=stores.get(name);
  return {async addAll(urls){for(const url of urls){calls.cached.push(url);entries.set(key(url),new Response('public:'+url));}},async match(request){return entries.get(key(request))?.clone();},async put(request,response){calls.cached.push(key(request));entries.set(key(request),response.clone());}};
 }};
 let network=async()=>new Response('network');
 const self={location:new URL(origin),clients:{async claim(){calls.claimed++;}},async skipWaiting(){calls.activated++;},addEventListener(name,listener){events[name]=listener;}};
 vm.runInNewContext(swSource,{self,caches,URL,Response,fetch:async request=>{calls.fetch.push(key(request));return network(request);}});
 async function lifecycle(name,extra={}){let pending;events[name]({...extra,waitUntil(value){pending=value;}});await pending;}
 async function request(path,{method='GET',mode='cors'}={}){let response;events.fetch({request:{url:new URL(path,origin).href,method,mode},respondWith(value){response=Promise.resolve(value);}});return response?await response:null;}
 return {calls,caches,stores,lifecycle,request,network(fn){network=fn;}};
}

test('PWA manifest supplies scoped standalone launch and real PNG icons at the required dimensions',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
 assert.equal(manifest.id,'/');assert.equal(manifest.scope,'/');assert.equal(manifest.display,'standalone');assert.equal(manifest.lang,'id');assert.equal(new URL(manifest.start_url,origin).pathname,'/admin');
 for(const entry of manifest.icons){const data=readFileSync(new URL('../public'+entry.src,import.meta.url));assert.equal(data.subarray(1,4).toString(),'PNG');const [width,height]=entry.sizes.split('x').map(Number);assert.equal(data.readUInt32BE(16),width);assert.equal(data.readUInt32BE(20),height);}
 assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'));assert.deepEqual(manifest.icons.filter(icon=>icon.purpose==='any').map(icon=>icon.sizes).sort(),['192x192','512x512']);
});

test('Worker precaches only explicit public assets and never activates an update during install',async()=>{
 const f=workerFixture();await f.lifecycle('install');
 assert.ok(f.calls.cached.includes('/offline.html'));assert.ok(f.calls.cached.includes('/mobile.css'));
 assert.equal(f.calls.cached.some(url=>url==='/'||url.includes('/api')||url.includes('portal.js')||url.includes('?')),false);assert.equal(f.calls.activated,0);
});

test('Authenticated API reads, mutations, third-party requests, and private URLs never enter worker caching',async()=>{
 const f=workerFixture();
 for(const path of ['/api','/api/bootstrap?student=private','/api/auth/session','/api/results/private','/api/payments/private/check','/private-receipt','/styles.css?token=secret','https://other.test/styles.css'])assert.equal(await f.request(path),null,path);
 for(const method of ['POST','PATCH','DELETE'])assert.equal(await f.request('/api/invoices',{method}),null);
 assert.equal(await f.request('/styles.css',{method:'POST'}),null);assert.equal(f.calls.fetch.length,0);assert.equal(f.calls.cached.length,0);
});

test('Navigation always uses the server and never caches HTML, payment return queries, or activation links',async()=>{
 const f=workerFixture();f.network(async()=>new Response('private HTML'));
 for(const path of ['/','/?payment=private','/?source=pwa'])assert.equal(await (await f.request(path,{mode:'navigate'})).text(),'private HTML');
 assert.equal(f.calls.cached.length,0);
});

test('Failed navigation displays a generic offline page with no account data',async()=>{
 const f=workerFixture();await f.lifecycle('install');f.network(async()=>{throw new Error('offline');});
 assert.equal(await (await f.request('/?student=private',{mode:'navigate'})).text(),'public:/offline.html');
 assert.equal(await f.request('/api/bootstrap',{mode:'navigate'}),null);
 const empty=workerFixture();empty.network(async()=>{throw new Error('offline');});const fallback=await empty.request('/',{mode:'navigate'});assert.equal(fallback.status,503);assert.equal(fallback.headers.get('cache-control'),'no-store');
});

test('Public assets prefer fresh content, fall back offline, and never store a failed response',async()=>{
 const f=workerFixture();await f.lifecycle('install');f.network(async()=>new Response('new CSS'));
 assert.equal(await (await f.request('/mobile.css')).text(),'new CSS');
 f.network(async()=>{throw new Error('offline');});assert.equal(await (await f.request('/mobile.css')).text(),'new CSS');
 f.network(async()=>new Response('failed',{status:500}));assert.equal((await f.request('/mobile.css')).status,500);
 f.network(async()=>{throw new Error('offline');});assert.equal(await (await f.request('/mobile.css')).text(),'new CSS');
});

test('Activating a worker cleans only obsolete Abdiajar caches and claims existing clients',async()=>{
 const f=workerFixture();await f.caches.open('abdiajar-public-old');await f.caches.open('another-app');await f.lifecycle('install');await f.lifecycle('activate');
 assert.deepEqual(f.calls.deleted,['abdiajar-public-old']);assert.equal(f.stores.has('another-app'),true);assert.equal(f.stores.has('abdiajar-public-v2'),true);assert.equal(f.calls.claimed,1);
 await f.lifecycle('message',{data:{type:'APPLY_UPDATE'},source:{url:'https://other.test/'}});assert.equal(f.calls.activated,0);
 await f.lifecycle('message',{data:{type:'APPLY_UPDATE'},source:{url:origin+'/'}});assert.equal(f.calls.activated,1);
});

function clientFixture({hash='#ringkasan',waiting=true,offline=false}={}){
 const handlers={},workerHandlers={},nodes=new Map(),classes=new Set(),calls={register:[],updates:[],reload:0,prompt:0};
 const button={hidden:false,addEventListener(name,fn){this[name]=fn;}},message={textContent:''};
 const root={hidden:true,querySelector(selector){return selector==='p'?message:button;},setAttribute(){}};
 const registration={waiting:waiting?{postMessage(value){calls.updates.push(value);}}:null,addEventListener(){}};
 const context=vm.createContext({matchMedia:()=>({matches:false}),navigator:{onLine:!offline,userAgent:'Chrome',serviceWorker:{addEventListener(name,fn){workerHandlers[name]=fn;},async register(...args){calls.register.push(args);return registration;}}},window:{isSecureContext:true,addEventListener(name,fn){handlers[name]=fn;}},location:{hash,reload(){calls.reload++;}},document:{documentElement:{dataset:{},classList:{toggle(name,value){if(value)classes.add(name);else classes.delete(name);},add(name){classes.add(name);}}},getElementById(id){return nodes.get(id);},createElement(){return root;},body:{append(node){nodes.set(node.id,node);}}}});
 vm.runInContext(clientSource,context);
 return {context,calls,handlers,workerHandlers,root,button,message,classes,run:code=>vm.runInContext(code,context),async mount(){vm.runInContext('mountPwa()',context);await new Promise(resolve=>setImmediate(resolve));}};
}

test('PWA registration is scoped and automatic activation never reloads a page; install requires a user request',async()=>{
 const f=clientFixture();await f.mount();assert.equal(f.calls.register[0][0],'/sw.js');assert.equal(f.calls.register[0][1].scope,'/');assert.equal(f.calls.register[0][1].updateViaCache,'none');
 f.workerHandlers.controllerchange();assert.equal(f.calls.reload,0);assert.equal(f.calls.prompt,0);
 let prevented=false;f.handlers.beforeinstallprompt({preventDefault(){prevented=true;},async prompt(){f.calls.prompt++;},userChoice:Promise.resolve({outcome:'accepted'})});assert.equal(prevented,true);
 await f.run('installApp()');assert.equal(f.calls.prompt,1);f.handlers.appinstalled();assert.equal(f.classes.has('pwa-installed'),true);f.handlers.online();assert.equal(f.classes.has('pwa-installed'),true);
});

test('Update requires a click and defers both display and activation during a tryout',async()=>{
 const f=clientFixture();await f.mount();assert.equal(f.root.hidden,false);assert.equal(f.calls.updates.length,0);
 f.context.location.hash='#ujian';f.handlers.hashchange();assert.equal(f.root.hidden,true);f.button.click();assert.equal(f.calls.updates.length,0);
 f.context.location.hash='#ringkasan';f.handlers.hashchange();assert.equal(f.root.hidden,false);f.button.click();assert.equal(f.calls.updates[0].type,'APPLY_UPDATE');assert.equal(f.calls.reload,0);f.workerHandlers.controllerchange();assert.equal(f.calls.reload,1);
});

test('Offline status is explicit and blocks update actions until connectivity returns',async()=>{
 const f=clientFixture({offline:true});await f.mount();assert.equal(f.root.hidden,false);assert.equal(f.button.hidden,true);assert.match(f.message.textContent,/Koneksi terputus/);f.button.click();assert.equal(f.calls.updates.length,0);
 f.context.navigator.onLine=true;f.handlers.online();assert.equal(f.button.hidden,false);assert.match(f.message.textContent,/Versi baru/);
});


test('An update finishing after navigation into a tryout cannot reload the active exam',async()=>{
 const f=clientFixture();await f.mount();f.button.click();assert.equal(f.calls.updates.length,1);
 f.context.location.hash='#ujian';f.workerHandlers.controllerchange();assert.equal(f.calls.reload,0);
});
