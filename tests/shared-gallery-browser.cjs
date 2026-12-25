/* Shared memory images across devices, without a live account.
 * A small in-memory stand-in answers the real cloud client's HTTP calls and
 * applies the same access rules as server/shared-images.sql, so several
 * browser contexts behave like several devices looking at one server.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const CLOUD='https://tvqzgyxsyuxiesplfyyg.supabase.co';
const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','access-control-expose-headers':'*'};
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const year=365*24*3600,now=Math.floor(Date.now()/1000);
const token=[encode({alg:'HS256',typ:'JWT'}),encode({sub:ADMIN,role:'authenticated',aud:'authenticated',email:'admin@wordville.test',iat:now,exp:now+year}),'test-signature'].join('.');
const session=JSON.stringify({access_token:token,token_type:'bearer',expires_in:year,expires_at:now+year,refresh_token:'test-refresh-token',
 user:{id:ADMIN,aud:'authenticated',role:'authenticated',email:'admin@wordville.test',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}});

// One server shared by every device in this test.
const server={rows:[],files:new Map(),editors:new Set([ADMIN]),down:false,captured:0,refused:0};
function caller(request){
 try{return JSON.parse(Buffer.from((request.headers().authorization||'').split('.')[1]||'','base64url').toString()).sub||null;}catch{return null;}
}
function uploadedFile(request){
 const body=request.postDataBuffer(),boundary=/boundary=(.+)$/.exec(request.headers()['content-type']||'');
 if(!body||!boundary)return null;
 const mark=Buffer.from('--'+boundary[1]);
 for(let at=body.indexOf(mark);at>=0;){
  const next=body.indexOf(mark,at+mark.length);
  if(next<0)break;
  const part=body.subarray(at+mark.length+2,next-2),split=part.indexOf('\r\n\r\n');
  if(split>=0&&/content-type:\s*image\//i.test(part.subarray(0,split).toString('latin1')))return part.subarray(split+4);
  at=next;
 }
 return null;
}
function serve(configured){
 return async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();
  if(server.down)return route.abort();
  if(method==='OPTIONS')return route.fulfill({status:204,headers:CORS});
  const json=(status,body)=>route.fulfill({status,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(body)});
  const user=caller(request),editor=!!user&&server.editors.has(user);
  const denied=()=>{server.refused++;return json(403,{code:'42501',message:'new row violates row-level security policy'});};
  if(url.pathname==='/rest/v1/wordville_shared_photos'){
   if(!configured)return json(404,{code:'PGRST205',message:"Could not find the table 'public.wordville_shared_photos' in the schema cache"});
   if(method==='GET')return json(200,server.rows);
   if(method==='POST'){
    if(!editor)return denied();
    const row=[].concat(JSON.parse(request.postData()))[0];
    if(row.origin_id&&server.rows.some(x=>x.origin_id===row.origin_id&&x.byte_size===row.byte_size))
     return json(409,{code:'23505',message:'duplicate key value violates unique constraint'});
    server.rows.push(row);
    return json(201,[row]);
   }
   if(method==='DELETE'){
    const id=(url.searchParams.get('id')||'').replace(/^eq\./,'');
    const found=editor?server.rows.filter(x=>x.id===id):[];
    server.rows=server.rows.filter(x=>!found.includes(x));
    return json(200,found.map(x=>({id:x.id})));
   }
  }
  if(url.pathname==='/rest/v1/wordville_editors'&&method==='GET'){
   if(!configured)return json(404,{code:'PGRST205',message:'missing table'});
   if(!user)return json(401,{code:'42501',message:'permission denied for table wordville_editors'});
   return json(200,server.editors.has(user)?[{user_id:user}]:[]);
  }
  const shared='/storage/v1/object/wordville-shared';
  if(url.pathname.startsWith(shared+'/')){
   const path=decodeURIComponent(url.pathname.slice(shared.length+1));
   if(method==='GET')return server.files.has(path)?
    route.fulfill({status:200,headers:{...CORS,'content-type':'image/png'},body:server.files.get(path)}):
    json(400,{statusCode:'404',error:'not_found',message:'Object not found'});
   if(method==='POST'){
    if(!editor)return denied();
    const file=uploadedFile(request);
    if(file)server.captured++;
    server.files.set(path,file||png);
    return json(200,{Key:'wordville-shared/'+path,Id:path});
   }
  }
  if(url.pathname===shared&&method==='DELETE'){
   const paths=JSON.parse(request.postData()||'{}').prefixes||[];
   if(!editor)return json(200,[]);
   for(const path of paths)server.files.delete(path);
   return json(200,paths.map(name=>({name})));
  }
  // Private bucket, personal backup and everything else: nothing stored.
  if(url.pathname.startsWith('/storage/v1/object/'))
   return method==='GET'?json(400,{statusCode:'404',error:'not_found',message:'Object not found'}):json(200,{Key:'ignored'});
  return json(404,{message:'not found'});
 };
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const exceptions=[];
 async function device({admin=false,configured=true,viewport={width:390,height:844}}={}){
  const context=await browser.newContext({viewport});
  await context.route(CLOUD+'/**',serve(configured));
  if(admin)await context.addInitScript(([key,value])=>{try{if(!localStorage.getItem(key))localStorage.setItem(key,value);}catch{}},
   ['sb-tvqzgyxsyuxiesplfyyg-auth-token',session]);
  const page=await context.newPage();
  page.on('pageerror',error=>exceptions.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await start(page);
  return page;
 }
 async function start(page){
  await page.goto('http://127.0.0.1:4173');
  await page.waitForFunction(()=>globalThis.WordvilleGallery&&globalThis.WordvilleShell&&globalThis.WordvilleShared&&words.length>0&&db);
 }
 async function openWord(page,word){
  if(await page.locator('#word-dialog').evaluate(dialog=>dialog.open))await page.locator('#close-dialog').click();
  await page.locator('#wv-bottom-dock [data-screen="learn"]').click();
  await page.locator('#search').fill(word);
  await page.locator('.word').filter({has:page.locator('strong',{hasText:new RegExp('^'+word+'$')})}).click();
  await page.waitForFunction(()=>/\d+장/.test(document.getElementById('wv-memory-count').textContent));
 }
 const count=(page,n)=>page.waitForFunction(n=>document.getElementById('wv-memory-count').textContent.includes(n+'장'),n);
 const shown=page=>page.waitForFunction(()=>{const img=document.getElementById('memory-image');return !img.hidden&&img.complete&&img.naturalWidth>0;});
 const sharedIds=page=>page.evaluate(()=>WordvilleShared.list().map(item=>item.id));
 const status=(page,text)=>page.waitForFunction(text=>document.getElementById('detail-status').textContent.includes(text),text);
 async function seedDevicePhoto(page,word,suffix){
  await page.evaluate(async({word,suffix,data})=>{
   const entry=words.find(w=>w.word===word);
   const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'});
   const album=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('wordville-memory-album-v1',1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('photos'))request.result.createObjectStore('photos',{keyPath:'id'});};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
   });
   await new Promise((resolve,reject)=>{
    const tx=album.transaction('photos','readwrite');
    tx.objectStore('photos').put({id:'photo:local:'+entry.id+':'+suffix,ownerId:'',wordId:entry.id,word:entry.word,meaning:entry.meaning,
     savedAt:'2026-11-01T00:00:00.000Z',blob,source:'내 기기',sourceUrl:'',license:'',author:''});
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
   });
   album.close();
  },{word,suffix,data:png.toString('base64')});
 }
 try{
  // --- Device 1: the administrator, signed in.
  const admin=await device({admin:true});
  await admin.waitForFunction(()=>WordvilleShared.active&&WordvilleShared.canEdit,null,{timeout:20000});
  await openWord(admin,'comprehensive');
  await count(admin,0);
  assert.equal(await admin.locator('#wv-memory-add').isVisible(),true);
  assert.match(await admin.locator('#wv-shared-note').innerText(),/관리자 계정입니다/);
  await admin.locator('#image-input').setInputFiles([
   {name:'first.png',mimeType:'image/png',buffer:png},{name:'second.png',mimeType:'image/png',buffer:png}
  ]);
  await count(admin,2);
  await status(admin,'2장을 공용 보관함에 저장했습니다');
  await shown(admin);
  assert.equal(server.rows.length,2);
  assert.equal(server.files.size,2);
  assert.equal(server.rows.filter(row=>row.is_primary).length,1,'the first photo of a word is its primary photo');
  assert.ok(server.rows.every(row=>row.object_path==='photos/'+row.id+'.png'&&row.byte_size===png.length&&!('created_by' in row)));
  assert.equal(await admin.evaluate(async()=>(await WordvilleGallery.getAll()).length),0,'shared photos are not copied into the personal device album');
  assert.equal(await admin.locator('#sync-image').isVisible(),false);

  // --- Device 2: a phone that never signs in sees the same photos, view only.
  const phone=await device();
  await phone.waitForFunction(()=>WordvilleShared.active,null,{timeout:20000});
  assert.equal(await phone.evaluate(()=>WordvilleShared.canEdit),false);
  await openWord(phone,'comprehensive');
  await count(phone,2);
  await shown(phone);
  assert.deepEqual(await sharedIds(phone),await sharedIds(admin));
  for(const id of ['wv-memory-add','wv-memory-search-toggle','remove-image','sync-image','wv-shared-publish-one'])
   assert.equal(await phone.locator('#'+id).isVisible(),false,id+' is not offered to a viewer');
  assert.match(await phone.locator('#wv-shared-note').innerText(),/추가·삭제는 관리자 계정만/);
  assert.equal(await phone.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0);
  await phone.locator('#wv-memory-photo-list .wv-photo-card').first().scrollIntoViewIfNeeded();
  await phone.waitForFunction(()=>document.querySelector('#wv-memory-photo-list img').naturalWidth>0);
  // Going around the hidden controls does not write anything either.
  await phone.evaluate(async()=>WordvilleGallery.addFiles([new File([new Uint8Array([137,80,78,71])],'x.png',{type:'image/png'})]));
  await status(phone,'관리자 계정으로 로그인한 뒤');
  const blocked=await phone.evaluate(async data=>{
   const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'x.png',{type:'image/png'});
   const attempts=[];
   try{await WordvilleShared.add(active,file,{});attempts.push('added');}catch(error){attempts.push(error.message);}
   try{await WordvilleShared.remove(WordvilleShared.list()[0]);attempts.push('removed');}catch(error){attempts.push(error.message);}
   // Even a hand-made request is refused by the server rules.
   const direct=await WordvilleCloud.from('wordville_shared_photos').insert({id:crypto.randomUUID(),word_id:'x'}).select('id');
   attempts.push(direct.error?'refused':'accepted');
   const erased=await WordvilleCloud.from('wordville_shared_photos').delete().eq('id',WordvilleShared.list()[0].sharedId).select('id');
   attempts.push((erased.data||[]).length);
   return attempts;
  },png.toString('base64'));
  assert.match(blocked[0],/관리자 계정으로 로그인해야/);
  assert.match(blocked[1],/관리자 계정으로 로그인해야/);
  assert.deepEqual(blocked.slice(2),['refused',0]);
  assert.equal(server.rows.length,2);
  await phone.locator('#wv-memory-open-archive').click();
  await phone.waitForFunction(()=>WordvilleShell.screen==='gallery'&&document.querySelectorAll('#wv-gallery-archive-list .wv-photo-card').length===2);
  assert.match(await phone.locator('#wv-gallery-total').innerText(),/2장/);
  assert.equal(await phone.locator('#wv-gallery-shared-note').isVisible(),true);
  await phone.locator('#wv-gallery-archive-list .wv-photo-choice').first().click();
  await phone.waitForFunction(()=>document.getElementById('word-dialog').open);
  assert.match(await phone.locator('#detail-word').innerText(),/comprehensive/);
  await phone.locator('#close-dialog').click();
  await phone.evaluate(()=>WordvilleShell.activate('account'));
  assert.match(await phone.locator('#cloud-status').innerText(),/로그인 전 · 공용 이미지 보기/);
  assert.match(await phone.locator('#wv-shared-state').innerText(),/공용 이미지 2장/);
  assert.equal(await phone.locator('#wv-shared-publish-all').isVisible(),false);

  // --- The administrator publishes a photo that only existed on the device.
  await seedDevicePhoto(admin,'comprehensive','old');
  await openWord(admin,'comprehensive');
  await count(admin,3);
  const deviceOnly=admin.locator('#wv-memory-photo-list .wv-photo-card').filter({has:admin.locator('.wv-photo-device-only')});
  assert.equal(await deviceOnly.count(),1);
  assert.equal(await admin.locator('#wv-shared-device-note').isVisible(),true);
  await deviceOnly.locator('.wv-photo-choice').click();
  await admin.locator('#wv-shared-publish-one').click();
  await status(admin,'공용 보관함에 올렸습니다');
  await count(admin,3);
  assert.equal(await admin.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0,'the device copy is no longer listed separately');
  assert.equal(server.rows.length,3);
  const published=server.rows.find(row=>row.origin_id);
  assert.match(published.origin_id,/^photo:local:.+:old$/);
  assert.equal(published.saved_at,'2026-11-01T00:00:00.000Z','the original save date is kept');
  assert.equal(await admin.evaluate(async()=>(await WordvilleGallery.getAll()).length),1,'the device original is kept');
  // Bulk publish from the account screen skips what is already shared.
  await seedDevicePhoto(admin,'reservation','old');
  await admin.locator('#close-dialog').click();
  await admin.evaluate(()=>WordvilleShell.activate('account'));
  assert.match(await admin.locator('#cloud-status').innerText(),/관리자 로그인됨 · 공용 이미지 편집/);
  assert.match(await admin.locator('#cloud-user').innerText(),/admin@wordville\.test · 관리자 계정입니다/);
  await admin.locator('#wv-shared-publish-all').click();
  await admin.waitForFunction(()=>document.getElementById('wv-shared-message').textContent.includes('공용 보관함에 1장을 올렸습니다'),null,{timeout:20000});
  assert.equal(server.rows.length,4);
  await admin.locator('#wv-shared-publish-all').click();
  await admin.waitForFunction(()=>document.getElementById('wv-shared-message').textContent.includes('올릴 새 이미지가 없습니다'));
  assert.equal(server.rows.length,4);

  // --- The administrator deletes a shared photo: it disappears everywhere.
  await openWord(admin,'comprehensive');
  await count(admin,3);
  const doomed=await admin.evaluate(()=>WordvilleGallery.selectedId);
  await admin.locator('#remove-image').click();
  await status(admin,'공용 보관함에서 삭제했습니다');
  await count(admin,2);
  assert.equal(server.rows.length,3);
  assert.equal(server.files.size,3,'the deleted photo file is removed as well');
  assert.ok(!(await sharedIds(admin)).includes(doomed));

  // --- The phone catches up, and a tablet opened for the first time matches.
  await phone.evaluate(()=>WordvilleShared.sync(true));
  assert.deepEqual(await sharedIds(phone),await sharedIds(admin));
  await openWord(phone,'comprehensive');
  await count(phone,2);
  const tablet=await device({viewport:{width:820,height:1180}});
  await tablet.waitForFunction(()=>WordvilleShared.active,null,{timeout:20000});
  assert.deepEqual(await sharedIds(tablet),await sharedIds(admin));
  assert.equal((await sharedIds(tablet)).length,3);
  await openWord(tablet,'comprehensive');
  await count(tablet,2);
  await shown(tablet);
  await openWord(tablet,'reservation');
  await count(tablet,1);
  await shown(tablet);

  // --- Without a connection the tablet still shows what it has already seen.
  server.down=true;
  await start(tablet);
  assert.equal(await tablet.evaluate(()=>WordvilleShared.sync(true)),false);
  assert.equal(await tablet.evaluate(()=>WordvilleShared.active),true);
  await openWord(tablet,'reservation');
  await count(tablet,1);
  await shown(tablet);
  assert.equal(await tablet.locator('#wv-memory-add').isVisible(),false);
  server.down=false;

  // --- A server without the shared tables: the album works as it always did.
  const older=await device({configured:false});
  await older.waitForFunction(()=>WordvilleShared.ready.then(()=>true));
  await older.evaluate(()=>WordvilleShared.sync(true));
  assert.equal(await older.evaluate(()=>WordvilleShared.active),false);
  await openWord(older,'comprehensive');
  await count(older,0);
  assert.equal(await older.locator('#wv-shared-note').isVisible(),false);
  assert.equal(await older.locator('#wv-memory-local-caution').isVisible(),true);
  await older.locator('#image-input').setInputFiles({name:'mine.png',mimeType:'image/png',buffer:png});
  await count(older,1);
  await status(older,'기기에 저장했습니다');
  assert.equal(await older.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0);
  assert.equal(await older.locator('#remove-image').isVisible(),true);
  assert.equal(server.rows.length,3);

  assert.ok(server.refused>=1,'the stand-in server refused the hand-made write');
  assert.deepEqual(exceptions,[]);
  console.log('PASS: shared photos identical on signed-out phone and tablet, admin-only add/publish/delete, offline cache, legacy fallback'+
   ' (upload bodies captured: '+server.captured+')');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
