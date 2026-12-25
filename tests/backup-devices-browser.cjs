/* The account backup with more than one device. Each scenario used to end in
 * "백업 실패" or lost records. The shared records are not set up here.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const cloud=require('./support/fake-cloud.cjs');
const {away,back,until}=cloud;
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const user=n=>String(n).repeat(8)+'-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const earn=(page,points)=>page.evaluate(points=>save({...state,xp:state.xp+points}),points);
const reaches=async(page,points)=>{await until(page,points=>typeof state!=='undefined'&&words.length>0&&state.xp===points&&!globalThis.WordvilleRestoring,points,'XP '+points);await cloud.loaded(page);};
const message=page=>page.evaluate(()=>document.getElementById('wv-backup-message').textContent);
const press=async(page,manual=true)=>{
 // Like a person, wait until the button can be pressed.
 await until(page,()=>!globalThis.WordvilleRestoring&&!document.getElementById('wv-backup-now').disabled,null,'backup button');
 // The page may reload right after a successful backup; the message comes first.
 return page.evaluate(manual=>new Promise(resolve=>{
  const box=document.getElementById('wv-backup-message');box.textContent='';
  const watch=new MutationObserver(()=>{if(/완료|실패/.test(box.textContent)){watch.disconnect();resolve(box.textContent);}});
  watch.observe(box,{childList:true,characterData:true,subtree:true});
  WordvilleBackup.backup(manual);
 }),manual);
};
const photo=(page,index,id,extra,type='image/png')=>page.evaluate(async({index,id,extra,type,data})=>{
 const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0)),extra],{type}),word=words[index];
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('wordville-memory-album-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
 await new Promise((ok,no)=>{const tx=db.transaction('photos','readwrite');
  tx.objectStore('photos').put({id,ownerId:'',wordId:word.id,word:word.word,meaning:word.meaning,savedAt:'2026-11-01T00:00:00.000Z',blob,source:'내 기기'});
  tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});db.close();
},{index,id,extra,type,data:PNG});
const album=page=>page.evaluate(async()=>(await WordvilleGallery.getAll()).map(x=>x.wordId+':'+x.blob.size).sort());
// On a new device the photos follow a moment after the records.
const holds=(page,count)=>until(page,async count=>!globalThis.WordvilleRestoring&&(await WordvilleGallery.getAll()).length===count,count,count+' photos');
const drop=(page,index)=>page.evaluate(async index=>{
 const db=await new Promise(ok=>{const r=indexedDB.open('wordville-memory-album-v1',1);r.onsuccess=()=>ok(r.result);});
 const item=(await WordvilleGallery.getAll()).find(x=>x.wordId===words[index].id);
 await new Promise(ok=>{const tx=db.transaction('photos','readwrite');tx.objectStore('photos').delete(item.id);tx.oncomplete=ok;});db.close();
},index);

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const server=await cloud.start(),errors=[];
 const device=id=>cloud.device(browser,server,{user:id,errors});
 const snapshot=id=>JSON.parse(server.files.get('wordville-backups/'+id+'/snapshot.json').body.toString());
 const stored=id=>JSON.parse(snapshot(id).learning['wordville.rebuilt.v1']).xp;

 async function takingTurns(){
  const id=user(1),one=await device(id);
  await earn(one,10);await photo(one,0,'photo:local:a:1','one');
  assert.match(await press(one),/백업 완료/);
  const two=await device(id);
  await reaches(two,10);await holds(two,1);
  await earn(two,40);await photo(two,1,'photo:local:b:1','two!');
  assert.match(await press(two),/백업 완료/);
  // The first device stayed open. Its automatic backup and its button both failed from here on.
  await earn(one,5);
  const automatic=await press(one,false);
  assert.match(automatic,/백업 완료/,automatic);
  assert.equal(stored(id),55,'the gains of both devices are in the backup');
  await reaches(one,55);
  assert.equal((await album(one)).length,2,'the photo of the other device arrived');
  assert.match(await press(one),/백업 완료/);assert.match(await press(one),/백업 완료/);
  assert.equal(stored(id),55);
  // Coming back to the second device brings it up to date.
  await away(two);await back(two);await reaches(two,55);
  // A photo deleted on one device is deleted on the other, and does not return.
  await drop(two,0);assert.match(await press(two),/백업 완료/);
  assert.equal(snapshot(id).photos.length,1);
  await away(one);await back(one);
  await until(one,async()=>!globalThis.WordvilleRestoring&&(await WordvilleGallery.getAll()).length===1,null,'photo deleted');
  await cloud.loaded(one);assert.match(await press(one),/백업 완료/);
  assert.equal(snapshot(id).photos.length,1);
  const settled=server.log.length;
  for(const page of [one,two,one,two]){await away(page);await page.waitForTimeout(250);await back(page);await cloud.loaded(page);await page.waitForTimeout(250);}
  assert.deepEqual([await one.evaluate(()=>state.xp),await two.evaluate(()=>state.xp)],[55,55]);
  assert.ok(server.log.slice(settled).filter(x=>x.path.includes(id)&&x.path.includes('/photos/')&&x.method!=='GET').length===0,'photos are not sent back and forth');
  console.log('PASS: two devices taking turns never block each other\'s backup');
 }

 async function damagedPhoto(){
  const id=user(2),page=await device(id);
  await earn(page,10);await photo(page,0,'photo:local:bad:1','x','');await photo(page,1,'photo:local:good:1','x');
  const text=await press(page);
  assert.match(text,/백업 완료/,text);assert.match(text,/이미지 1장은 제외했습니다/);
  assert.equal(snapshot(id).photos.length,1);
  assert.equal((await album(page)).length,2,'the unusable photo is left alone on the device');
  // A photo file that went missing on the server does not block restoring the rest.
  await photo(page,2,'photo:local:lost:1','lost');assert.match(await press(page),/백업 완료/);
  server.files.delete('wordville-backups/'+snapshot(id).photos.find(x=>x.id==='photo:local:lost:1').file);
  const fresh=await device(id);
  await reaches(fresh,10);
  await holds(fresh,1);
  await until(fresh,()=>/아직 없는 이미지 1장/.test(document.getElementById('wv-backup-state').textContent),null,'the missing photo is reported');
  assert.match(await press(fresh),/백업 완료/);
  assert.equal(snapshot(id).photos.length,2,'a photo that could not be read is not dropped from the backup');
  console.log('PASS: one unusable photo does not stop a backup or a restore');
 }

 async function firstSignIn(){
  // Records on both sides at the first sign-in used to stop everything. The
  // same photo id with different pictures must keep both pictures.
  const id=user(3),other=await device(id);
  await earn(other,100);await photo(other,0,'legacy:local:same','account');
  assert.match(await press(other),/백업 완료/);
  const page=await device();
  await earn(page,30);await photo(page,0,'legacy:local:same','guest');await photo(page,1,'photo:local:g:1','guest');
  await page.evaluate(([key,value])=>localStorage.setItem(key,value),[server.authKey,cloud.session(id,'someone@wordville.test')]);
  await page.reload();await reaches(page,100);
  await holds(page,3);
  await until(page,()=>/백업(과 연결| 완료)/.test(document.getElementById('wv-backup-message').textContent));
  assert.equal(snapshot(id).photos.length,3);
  // Two different pictures under one id are two files; the guest's picture, used for two words, is one.
  assert.equal(new Set(snapshot(id).photos.map(x=>x.file)).size,2);
  assert.ok(snapshot(id).photos.every(x=>x.file.endsWith('/'+x.checksum+'.png')&&server.files.has('wordville-backups/'+x.file)));
  assert.equal(stored(id),100,'totals from before the first sign-in are not added up');
  // A refused upload is still reported as what it is.
  server.state.refuseUploads=id;await earn(page,1);
  assert.match(await press(page),/백업 실패 · 서버 저장 실패/);
  server.state.refuseUploads='';
  assert.match(await press(page),/백업 완료/);
  console.log('PASS: first sign-in combines both sides');
 }
 try{
  const results=await Promise.allSettled([takingTurns(),damagedPhoto(),firstSignIn()]);
  const failed=results.filter(x=>x.status==='rejected');
  for(const {reason} of failed)console.error(reason);
  assert.deepEqual(errors,[]);
  if(failed.length)process.exitCode=1;
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
