/* The account backup: what it stores, an uninstall and restore, an interrupted
 * backup with many photos, reduced server copies, and the signed-out album.
 * Runs against a local stand-in for the server, never a live account.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const cloud=require('./support/fake-cloud.cjs');
const {until}=cloud;
const user=n=>String(n).repeat(8)+'-1234-4234-8234-123456789abc';
const sha256=body=>createHash('sha256').update(body).digest('hex');
const message=page=>page.evaluate(()=>document.getElementById('wv-backup-message').textContent);
const press=async(page,button='wv-backup-now',done=/백업 완료|백업 실패/)=>{
 await until(page,id=>!globalThis.WordvilleRestoring&&!document.getElementById(id).disabled,button,button);
 return page.evaluate(([id,done])=>new Promise(resolve=>{
  const box=document.getElementById('wv-backup-message');box.textContent='';
  const watch=new MutationObserver(()=>{if(new RegExp(done).test(box.textContent)){watch.disconnect();resolve(box.textContent);}});
  watch.observe(box,{childList:true,characterData:true,subtree:true});
  document.getElementById(id).click();
 }),[button,done.source]);
};
// What each browser store holds, with photos described by word, size and type.
const stores=page=>page.evaluate(async()=>{
 const read=async(name,store)=>{
  const db=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  const items=await new Promise((ok,no)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  db.close();return items;
 };
 const photos=await read('wordville-memory-album-v1','photos');
 return {entries:await read('wordville-thought-notes-v1','entries'),events:await read('wordville-thought-notes-v1','status-history'),
  images:(await read('wordville-memory','images')).length,
  photos:photos.map(({blob,...item})=>({...item,size:blob.size,type:blob.type}))};
});
const write=(page,name,store,make,argument)=>page.evaluate(async([name,store,make,argument])=>{
 const items=await (0,eval)('('+make+')')(argument);
 const db=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
 await new Promise((ok,no)=>{const tx=db.transaction(store,'readwrite');for(const [value,key] of items)tx.objectStore(store).put(value,key);tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});
 db.close();
},[name,store,String(make),argument]);
const album=(page,make,argument)=>write(page,'wordville-memory-album-v1','photos',make,argument);
// Small photos, all different.
const many=([count,from])=>Array.from({length:count},(_,i)=>{
 const word=words[i],n=from+i;
 return [{id:'photo:local:'+word.id+':'+n,ownerId:'',wordId:word.id,word:word.word,meaning:word.meaning,savedAt:new Date(Date.UTC(2026,10,1)+n*60000).toISOString(),
  blob:new Blob([new Uint8Array([137,80,78,71]),'photo '+n],{type:'image/png'}),source:'내 기기'}];
});
// A camera-sized picture with enough detail to be a large file.
const large=async([index,width,height,type,clear])=>{
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d'),image=context.createImageData(width,height);
 let seed=index+1;
 for(let i=0;i<image.data.length;i+=4){
  seed=(seed*1103515245+12345)&0x7fffffff;const noise=seed%60,x=i/4%width,y=Math.floor(i/4/width);
  image.data[i]=x*160/width+noise;image.data[i+1]=y*160/height+noise;image.data[i+2]=90+noise;image.data[i+3]=clear&&x<width/4?0:255;
 }
 context.putImageData(image,0,0);
 const blob=await new Promise(ok=>canvas.toBlob(ok,type,.9)),word=words[index];
 return [[{id:'photo:local:large:'+index,ownerId:'',wordId:word.id,word:word.word,meaning:word.meaning,savedAt:'2026-11-0'+(index+1)+'T00:00:00.000Z',blob,source:'내 기기'}]];
};

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const errors=[],server=await cloud.start(),interrupts=new Map();
 server.state.interrupt=request=>[...interrupts.values()].some(check=>check(request));
 const device=(id,options={})=>cloud.device(browser,server,{user:id,errors,...options});
 const files=id=>[...server.files.keys()].filter(key=>key.startsWith('wordville-backups/'+id+'/photos/'));
 const snapshot=id=>JSON.parse(server.files.get('wordville-backups/'+id+'/snapshot.json').body.toString());
 const sent=(id,from)=>server.log.slice(from).filter(x=>/POST|PUT/.test(x.method)&&x.path.includes('/'+id+'/photos/')).length;

 // A realistic record: progress, a note, an old single image and the same picture in the album.
 async function reinstall(){
  const id=user(1),page=await device(id);
  await page.evaluate(()=>{
   const memory=Wordville.fresh();memory.xp=142;memory.coins=17;
   memory.reviews['voca-resume']={attempts:4,streak:1,due:Date.now()+86400000};save(memory);
  });
  await write(page,'wordville-thought-notes-v1','entries',()=>{
   const note=WordvilleNoteModel.blank('voca-resume',1);
   note.notes='이전 버전에서 기록한 필기';note.summary='보존되어야 하는 노트';note.updatedAt=new Date().toISOString();return [[note]];
  });
  await write(page,'wordville-thought-notes-v1','status-history',()=>[[{key:WordvilleNoteModel.key('voca-resume',1),wordId:'voca-resume',day:1,from:null,to:'R',kind:'initial',reason:'이전 기록',occurredAt:new Date().toISOString()}]]);
  await write(page,'wordville-memory','images',()=>[[new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'}),'voca-resume']]);
  await album(page,()=>{const blob=new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'}),item={ownerId:'',word:'resume',meaning:'이력서',savedAt:new Date().toISOString(),blob,source:'내 기기'};
   // The same picture was saved twice, and once more for another word.
   return [[{...item,id:'photo:local:voca-resume:old',wordId:'voca-resume'}],[{...item,id:'photo:local:voca-resume:again',wordId:'voca-resume'}],[{...item,id:'photo:local:other',wordId:words[5].id}]];});
  assert.match(await press(page),/클라우드 백업 완료 .* 노트 1건 · 이미지 2장/);
  const manifest=snapshot(id);
  assert.equal(manifest.schema,1);assert.equal(manifest.entries.length,1);assert.equal(manifest.events.length,1);
  assert.equal(manifest.photos.length,2,'one entry for each word');assert.equal(manifest.legacyImages.length,0);
  assert.equal(files(id).length,1,'the same picture is stored once');
  assert.equal(JSON.parse(manifest.learning['wordville.rebuilt.v1']).xp,142);
  // Uninstalled: a new device signs in and gets everything back without pressing anything.
  const fresh=await device(id);
  await until(fresh,()=>typeof state!=='undefined'&&state.xp===142&&words.length>0);
  await until(fresh,async()=>(await WordvilleGallery.getAll()).length===2,null,'photos restored');
  const restored=await stores(fresh);
  assert.equal(restored.entries[0].notes,'이전 버전에서 기록한 필기');assert.equal(restored.entries[0].summary,'보존되어야 하는 노트');
  assert.equal(restored.events.length,1);
  assert.deepEqual(restored.photos.map(x=>x.wordId).sort(),manifest.photos.map(x=>x.wordId).sort());
  // The restore button brings back records without touching photos that are only here.
  await album(fresh,many,[1,900]);await fresh.evaluate(()=>save({...state,xp:1}));
  await fresh.evaluate(()=>{sessionStorage.setItem('test.before-restore','1');document.getElementById('wv-restore-now').click();});
  await until(fresh,()=>typeof state!=='undefined'&&state.xp===142&&words.length>0&&!globalThis.WordvilleRestoring,null,'records restored');
  assert.equal((await stores(fresh)).photos.length,3);
  assert.equal((await stores(fresh)).events.length,1,'the history is not doubled');
  console.log('PASS: full backup manifest, one file per picture, old notes and images, new device and restore button');
 }

 async function interruption(){
  const id=user(2),page=await device(id),COUNT=150;
  await page.evaluate(()=>save({...state,xp:77}));await album(page,many,[COUNT,0]);
  // The signal is lost while the second group of photos is on its way.
  let accepted=0;
  interrupts.set(id,({method,key})=>key.includes(id+'/photos/')&&/POST|PUT/.test(method)&&++accepted>120);
  const failed=await press(page);
  assert.match(failed,/백업 실패/);assert.match(failed,/이미 올라간 사진은 저장되어 있고, 나머지는 다음에 이어서 올립니다/);
  assert.equal(snapshot(id).photos.length,120,'what had arrived is in the backup');
  assert.equal(JSON.parse(snapshot(id).learning['wordville.rebuilt.v1']).xp,77);
  // Closed and opened again: it goes on by itself, with the remaining photos only.
  const context=page.context();await page.close();
  interrupts.delete(id);let from=server.log.length;
  const again=await context.newPage();again.on('pageerror',error=>errors.push(error.message));await again.goto(server.origin);await cloud.loaded(again);
  await until(again,()=>/백업 완료/.test(document.getElementById('wv-backup-message').textContent),null,'continued');
  assert.equal(snapshot(id).photos.length,COUNT);assert.equal(sent(id,from),COUNT-120,'only the missing photos were sent');
  assert.equal(new Set(snapshot(id).photos.map(x=>x.id)).size,COUNT);
  // Closing the app in the middle keeps the groups that were complete.
  await album(again,many,[COUNT,1000]);accepted=0;
  interrupts.set(id,({method,key})=>{if(key.includes(id+'/photos/')&&/POST|PUT/.test(method))accepted++;return false;});
  await again.evaluate(()=>{void WordvilleBackup.backup(true);});
  const end=Date.now()+30000;while(snapshot(id).photos.length<COUNT+100&&Date.now()<end)await new Promise(ok=>setTimeout(ok,20));
  await again.close();interrupts.delete(id);
  await new Promise(ok=>setTimeout(ok,500)); // requests that were already on their way
  const saved=snapshot(id).photos.length;assert.ok(saved>=COUNT+100,'a complete group is published: '+saved);
  from=server.log.length;
  const third=await context.newPage();third.on('pageerror',error=>errors.push(error.message));await third.goto(server.origin);await cloud.loaded(third);
  await until(third,()=>/백업 완료/.test(document.getElementById('wv-backup-message').textContent),null,'continued');
  assert.equal(snapshot(id).photos.length,2*COUNT);assert.equal(sent(id,from),2*COUNT-saved);
  // A device that loses its connection while receiving them continues as well.
  let received=0;const tablet=await browser.newContext({viewport:{width:390,height:844}});
  interrupts.set(id,({method,key})=>key.includes(id+'/photos/')&&method==='GET'&&++received>90);
  await tablet.addInitScript(([key,value])=>{if(!localStorage.getItem(key))localStorage.setItem(key,value);},[server.authKey,cloud.session(id,'someone@wordville.test')]);
  let other=await tablet.newPage();other.on('pageerror',error=>errors.push(error.message));await other.goto(server.origin);
  await until(other,()=>/나머지 사진 .*장을 이어서 내려받습니다/.test(document.getElementById('wv-backup-message').textContent),null,'download stopped');
  assert.equal(await other.evaluate(()=>state.xp),77,'the records are there before the photos');
  const first=(await stores(other)).photos.length;assert.ok(first>=88&&first<=90,'photos are kept as they arrive: '+first);
  interrupts.delete(id);from=server.log.length;await other.reload();
  await until(other,async count=>(await WordvilleGallery.getAll()).length===count,2*COUNT,'all photos');
  await until(other,()=>/백업 완료/.test(document.getElementById('wv-backup-message').textContent));
  assert.equal(server.log.slice(from).filter(x=>x.method==='GET'&&x.path.includes(id+'/photos/')).length,2*COUNT-first);
  assert.equal(sent(id,from),0);assert.equal(snapshot(id).photos.length,2*COUNT,'nothing was deleted or doubled');
  await tablet.close();await context.close();
  console.log('PASS: an interrupted backup or download continues with the remaining photos');
 }

 async function reduced(){
  const id=user(3),phone=await device(id);
  await album(phone,large,[0,2400,1800,'image/jpeg',false]);await album(phone,large,[1,900,900,'image/png',true]);
  // An earlier version had stored the full-size file, and another one nobody uses.
  const original=await phone.evaluate(async()=>{const item=(await WordvilleGallery.getAll()).find(x=>x.id.endsWith(':0'));
   return {wordId:item.wordId,type:item.blob.type,size:item.blob.size,body:await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(item.blob);})};});
  const body=Buffer.from(original.body,'base64'),old='wordville-backups/'+id+'/photos/album/'+'a'.repeat(64)+'.jpg',lost='wordville-backups/'+id+'/photos/legacy/'+'b'.repeat(64)+'.png';
  const past=new Date(Date.now()-3*86400000).toISOString(),file=(content,type,at)=>({body:content,type,cacheControl:'60',etag:'"1"',at});
  server.files.set(old,file(body,'image/jpeg',past));server.files.set(lost,file(Buffer.from('unused'),'image/png',past));
  const recent=lost.replace(/b{64}/,'c'.repeat(64));server.files.set(recent,file(Buffer.from('new'),'image/png',new Date().toISOString()));
  server.files.set('wordville-backups/'+id+'/snapshot.json',file(Buffer.from(JSON.stringify({schema:1,ownerId:id,savedAt:past,learning:{},entries:[],events:[],legacyImages:[],deleted:{},
   photos:[{id:'photo:local:large:0',file:old.replace('wordville-backups/',''),size:body.length,type:'image/jpeg',checksum:sha256(body),wordId:original.wordId,savedAt:'2026-11-01T00:00:00.000Z',source:'내 기기'}]})),'application/json',past));
  assert.match(await press(phone),/백업 완료/);
  let {photos}=snapshot(id);assert.equal(photos.length,2);
  const copy=photos.find(x=>x.wordId===original.wordId),clear=photos.find(x=>x.wordId!==original.wordId);
  assert.equal(copy.original,sha256(body),'the copy names the photo it was made from');
  assert.ok(copy.size<body.length*.6,copy.size+' of '+body.length);
  const stored=server.files.get('wordville-backups/'+copy.file);
  assert.equal(stored.body.length,copy.size);assert.equal(sha256(stored.body),copy.checksum);assert.ok(copy.file.endsWith(copy.checksum+'.jpg'));
  assert.deepEqual([clear.type,clear.original],['image/png',undefined],'a transparent picture is not changed');
  assert.equal((await stores(phone)).photos.find(x=>x.id==='photo:local:large:0').size,body.length,'the original stays on the phone');
  // Nothing is sent again.
  let from=server.log.length;assert.match(await press(phone),/백업 완료/);assert.equal(sent(id,from),0);
  // The tablet shows the copy, and knows that it is the same photo.
  const tablet=await device(id);
  await until(tablet,async()=>(await WordvilleGallery.getAll()).length===2,null,'photos on the tablet');
  const shown=(await stores(tablet)).photos.find(x=>x.wordId===original.wordId);
  assert.deepEqual([shown.size,shown.original],[copy.size,copy.original]);
  const picture=await tablet.evaluate(async wordId=>{const {blob}=(await WordvilleGallery.getAll()).find(x=>x.wordId===wordId),b=await createImageBitmap(blob);return [b.width,b.height];},original.wordId);
  assert.deepEqual(picture,[1280,960]);
  from=server.log.length;assert.match(await press(tablet),/백업 완료/);assert.match(await press(phone),/백업 완료/);
  assert.equal(sent(id,from),0);assert.equal(snapshot(id).photos.length,2);
  assert.equal((await stores(phone)).photos.length,2,'the copy does not come back as another photo');
  // The clean-up button removes only old files that nothing refers to.
  await phone.evaluate(()=>WordvilleShell.activate('account'));
  assert.match(await press(phone,'wv-backup-tidy',/지웠습니다|중단|없습니다/),/예전 사진 파일 2개.*지웠습니다/);
  assert.deepEqual(files(id).sort(),[...snapshot(id).photos.map(x=>'wordville-backups/'+x.file),recent].sort());
  assert.match(await press(phone,'wv-backup-tidy',/지웠습니다|중단|없습니다/),/정리할 예전 사진 파일이 없습니다/);
  // A photo that cannot be read for a moment is not taken for a deleted one.
  await phone.evaluate(async size=>{
   const db=await new Promise(ok=>{const r=indexedDB.open('wordville-record-sync-v1');r.onsuccess=()=>ok(r.result);});
   await new Promise(ok=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').delete('checksums');tx.oncomplete=ok;});db.close();
   const read=Blob.prototype.arrayBuffer;globalThis.readAgain=()=>{Blob.prototype.arrayBuffer=read;};
   Blob.prototype.arrayBuffer=function(){return this.size===size?Promise.reject(new DOMException('busy','NotReadableError')):read.call(this);};
  },body.length);
  assert.match(await press(phone),/백업 완료.*이미지 2장.*이미지 1장은 제외/);
  assert.equal(snapshot(id).photos.length,2);assert.deepEqual(snapshot(id).deleted.photos,{});
  await phone.evaluate(()=>readAgain());
  assert.match(await press(phone),/백업 완료/);assert.equal(snapshot(id).photos.length,2);assert.equal((await stores(phone)).photos.length,2);
  // Deleted on the tablet: gone from the backup and from the phone.
  await tablet.evaluate(wordId=>openWord(words.find(w=>w.id===wordId)),original.wordId);
  await until(tablet,()=>!document.getElementById('remove-image').hidden);
  await tablet.evaluate(async()=>{await WordvilleGallery.removeCurrent();document.getElementById('word-dialog').close();});
  assert.match(await press(tablet),/백업 완료/);assert.equal(snapshot(id).photos.length,1);
  await cloud.away(phone);await cloud.back(phone);
  await until(phone,async()=>!globalThis.WordvilleRestoring&&(await WordvilleGallery.getAll()).length===1,null,'deleted on the phone');
  console.log('PASS: the server holds reduced copies, the phone its originals; old files are cleaned up on request');
 }

 // Signed out, every photo on the device is shown, each picture once.
 async function signedOut(){
  const page=await device(''),id=user(4);
  await album(page,id=>{
   const photo=(word,name,ownerId,text,savedAt)=>[{id:name,ownerId,wordId:word.id,word:word.word,meaning:word.meaning,savedAt,blob:new Blob([new Uint8Array([137,80,78,71]),text],{type:'image/png'}),source:'내 기기'}];
   return [photo(words[0],'photo:'+id+':a',id,'account','2026-12-20T03:00:00.000Z'),photo(words[0],'legacy:local:'+words[0].id,'','account',null),
    photo(words[0],'photo:local:b','','another','2026-12-01T03:00:00.000Z'),photo(words[3],'photo:local:twice:1','','twice','2026-12-02T03:00:00.000Z'),photo(words[3],'photo:local:twice:2','','twice','2026-12-02T04:00:00.000Z'),photo(words[1],'photo:'+id+':c',id,'account','2026-12-21T03:00:00.000Z')];
  },id);
  await write(page,'wordville-memory','images',id=>[[new Blob([new Uint8Array([137,80,78,71]),'account'],{type:'image/png'}),words[0].id],[new Blob([new Uint8Array([137,80,78,71]),'old one'],{type:'image/png'}),id+'/'+words[2].id]],id);
  await page.evaluate(()=>WordvilleShell.activate('gallery'));
  await until(page,()=>/보관된 이미지 6장 · 4일/.test(document.getElementById('wv-gallery-total').textContent),null,'every photo');
  await page.evaluate(()=>openWord(words[0]));
  await until(page,()=>/기억 이미지 2장/.test(document.getElementById('wv-memory-count').textContent),null,'photos of a word');
  // The photo and the two copies the app made of it are deleted as one, and stay deleted.
  await page.evaluate(async()=>{await WordvilleGallery.removeCurrent();});
  await page.evaluate(()=>WordvilleGallery.renderArchive());
  assert.match(await page.locator('#wv-memory-count').textContent(),/기억 이미지 1장/);
  assert.match(await page.locator('#wv-gallery-total').textContent(),/보관된 이미지 5장/);
  assert.deepEqual((await stores(page)).photos.map(x=>x.id).sort(),['legacy:'+id+':'+await page.evaluate(()=>words[2].id),'photo:'+id+':c','photo:local:b','photo:local:twice:1','photo:local:twice:2'].sort(),'other photos are kept, even one of the same size');
  console.log('PASS: signed out, the album shows every photo on the device');
 }

 try{
  // Two at a time keeps a small computer responsive.
  const results=[];
  for(const pair of [[reinstall,reduced],[interruption,signedOut]])results.push(...await Promise.allSettled(pair.map(run=>run())));
  for(const {reason} of results.filter(x=>x.status==='rejected')){console.error(reason);process.exitCode=1;}
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
