/* The same records on every device without signing in, and combined with the
 * account's own records after signing in. Several browser contexts act as
 * several devices; one local server stands in for the live project.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const cloud=require('./support/fake-cloud.cjs');
const USER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const {away,back,until}=cloud;

// Everything below runs inside the page.
const xp=page=>page.evaluate(()=>state.xp);
const earn=(page,points)=>page.evaluate(points=>save({...state,xp:state.xp+points}),points);
const reaches=async(page,points)=>{await until(page,points=>typeof state!=='undefined'&&words.length>0&&state.xp===points&&!globalThis.WordvilleRestoring,points,'XP '+points);await cloud.loaded(page);};
// The page restores the view a moment after the words have loaded.
const showsDay=(page,day)=>until(page,day=>document.getElementById('day-filter').value===day,day,'Day '+day);
const settled=page=>until(page,()=>/모든 기록이 저장되어/.test(document.getElementById('wv-sync-state').textContent),null,'saved message');
async function note(page,index,text){
 await page.evaluate(async({index,text})=>{
  await WordvilleStudy.ready;
  const word=words[index],day=word.days[0],entry=WordvilleNoteModel.blank(word.id,day);
  entry.notes=text;entry.updatedAt=new Date().toISOString();
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('wordville-thought-notes-v1',2);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  await new Promise((ok,no)=>{const tx=db.transaction(['entries','status-history'],'readwrite');tx.objectStore('entries').put(entry);
   tx.objectStore('status-history').add({key:entry.key,wordId:word.id,day,from:null,to:'R',kind:'initial',reason:text,occurredAt:entry.updatedAt,recordedAt:entry.updatedAt});
   tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});
  db.close();document.dispatchEvent(new Event('wordville-record-changed'));
 },{index,text});
}
const notes=page=>page.evaluate(async()=>{await WordvilleStudy.ready;return words.slice(0,6).map(w=>WordvilleStudy.get(w,w.days[0]).notes).filter(Boolean);});
const events=page=>page.evaluate(async()=>{await WordvilleStudy.ready;return WordvilleStudy.events.length;});
async function photo(page,index,id,extra,owner=''){
 await page.evaluate(async({index,id,extra,owner,data})=>{
  // Extra bytes after the image end make different files that still display.
  const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0)),extra],{type:'image/png'}),word=words[index];
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('wordville-memory-album-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  await new Promise((ok,no)=>{const tx=db.transaction('photos','readwrite');
   tx.objectStore('photos').put({id,ownerId:owner,wordId:word.id,word:word.word,meaning:word.meaning,savedAt:'2026-11-01T00:00:00.000Z',blob,source:'내 기기',sourceUrl:'',license:'',author:''});
   tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});db.close();
 },{index,id,extra,owner,data:PNG});
}
// Waits for something to reach the server instead of guessing how long it takes.
async function eventually(check,label){
 for(const end=Date.now()+20000;Date.now()<end;await new Promise(resolve=>setTimeout(resolve,100)))if(check())return;
 throw new Error('Never happened: '+label);
}
const sharedCount=page=>page.evaluate(()=>WordvilleShared.count);

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const errors=[],servers=[];
 const open=async()=>{const data=cloud.sharedData(),server=await cloud.start({rest:data.rest});servers.push(server);
  return {data,server,device:(options={})=>cloud.device(browser,server,{errors,...options})};};

 async function everyday(){
  const {data,server,device}=await open();
  // --- A phone that was used for a while before this feature existed.
  data.ready=false;
  const phone=await device();
  assert.equal(await phone.locator('#wv-sync-panel').evaluate(x=>x.hidden),true,'nothing is offered while the server is not set up');
  await earn(phone,50);await note(phone,0,'휴대폰 메모');await photo(phone,0,'photo:local:x:1','a');
  await phone.evaluate(()=>{
   localStorage.setItem('wordville.sentences.v1',JSON.stringify(['하나','둘'].map((text,i)=>({id:'s'+i,text,createdAt:'2026-12-0'+(i+1)+'T00:00:00.000Z',updatedAt:'2026-12-0'+(i+1)+'T00:00:00.000Z',correction:null}))));
   WordvilleI18n.setLanguage('ja');
   document.getElementById('day-filter').value='7';rememberWordView();
  });
  assert.equal(data.version,0);
  data.ready=true;
  await phone.reload();await cloud.loaded(phone);await settled(phone);
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,50);
  assert.equal(data.doc.entries.length,1);
  await until(phone,()=>WordvilleShared.count===1,null,'device photo is uploaded by itself');
  assert.equal(data.photos.length,1);

  // --- A tablet opened for the first time, never signed in: everything is there.
  const tablet=await device({viewport:{width:820,height:1180}});
  await reaches(tablet,50);
  assert.deepEqual(await notes(tablet),['휴대폰 메모']);
  assert.equal(await events(tablet),1);
  assert.equal(await tablet.evaluate(()=>WordvilleI18n.language),'ja','the language setting comes along');
  await showsDay(tablet,'7');
  assert.equal(await tablet.evaluate(()=>JSON.parse(localStorage.getItem('wordville.sentences.v1')).length),2);
  await until(tablet,()=>WordvilleShared.count===1);
  await settled(tablet);
  // Residents who met by themselves do not make a new device a used one.
  const met=await device({stored:{'wordville.resident-social.v1':JSON.stringify({birthdays:{},affinity:{},talks:[],rewards:{},pairs:{'sam|sebastian':{hour:'2026-12-01T10',scores:{sam:78,sebastian:77}}}})}});
  await reaches(met,50);
  assert.equal(await met.evaluate(()=>WordvilleI18n.language),'ja');
  await showsDay(met,'7');
  await settled(met);await met.context().close();
  const quiet=data.version;
  await tablet.reload();await cloud.loaded(tablet);await tablet.waitForTimeout(1500);
  assert.equal(data.doc.learning['wordville.rebuilt.v1'],await tablet.evaluate(()=>localStorage.getItem('wordville.rebuilt.v1')));
  // Once when leaving and once when opening, and only for the view or for residents who met meanwhile.
  assert.ok(data.log.slice(quiet).flat().every(part=>['wordville.word-tab.view.v1','wordville.last-learning-tab.v1','wordville.resident-social.v1','pushes'].includes(part))&&data.version<=quiet+2,'opening the app again does not keep rewriting the records: '+quiet+' → '+data.version+' '+JSON.stringify(data.log.slice(quiet-1)));

  // --- Both are used at the same time: nothing is lost and nothing is counted twice.
  await earn(tablet,10);await earn(phone,5);await note(tablet,1,'태블릿 메모');await note(phone,2,'휴대폰 메모 2');
  await away(tablet);await until(tablet,()=>!/저장하고 불러오는/.test(document.getElementById('wv-sync-state').textContent));
  await until(phone,()=>true);await away(phone);
  await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===65,'65 XP on the server');await back(phone);await reaches(phone,65);
  await back(tablet);await reaches(tablet,65);
  await until(phone,()=>true);
  for(const page of [phone,tablet]){assert.deepEqual((await notes(page)).sort(),['태블릿 메모','휴대폰 메모','휴대폰 메모 2']);assert.equal(await events(page),3);}
  for(const page of [phone,tablet,phone,tablet]){await away(page);await page.waitForTimeout(300);await back(page);await cloud.loaded(page);await page.waitForTimeout(300);}
  assert.deepEqual([await xp(phone),await xp(tablet)],[65,65]);

  // --- Deleting on one device deletes on the other, and it stays deleted.
  await tablet.evaluate(()=>WordvilleShared.remove(WordvilleShared.list()[0]));
  await tablet.evaluate(()=>{localStorage.setItem('wordville.sentences.v1',JSON.stringify(JSON.parse(localStorage.getItem('wordville.sentences.v1')).filter(x=>x.id!=='s0')));document.dispatchEvent(new Event('wordville-record-changed'));});
  await away(tablet);await eventually(()=>JSON.parse(data.doc.learning['wordville.sentences.v1']).length===1&&data.photos[0].deleted_at,'deletions on the server');
  await back(phone);await until(phone,()=>JSON.parse(localStorage.getItem('wordville.sentences.v1')).length===1&&!globalThis.WordvilleRestoring,null,'sentence removed');
  await cloud.loaded(phone);await phone.evaluate(()=>WordvilleShared.sync(true));await phone.waitForTimeout(800);
  assert.equal(await sharedCount(phone),0);
  assert.equal(data.photos.length,1,'the leftover device copy is not uploaded again');
  assert.ok(data.photos[0].deleted_at);
  assert.equal(server.files.size,1,'the file itself is kept on the server');
  assert.equal(await phone.evaluate(async()=>(await WordvilleGallery.getAll()).filter(x=>!WordvilleShared.isPublished(x)).length),0);
  // Choosing the same picture again brings it back.
  await phone.evaluate(async()=>{const [item]=await WordvilleGallery.getAll();await WordvilleShared.add(words[0],item.blob,{});});
  assert.equal(data.photos.length,1);assert.equal(data.photos[0].deleted_at,null);

  // --- Someone who is in the middle of something is not interrupted.
  await back(tablet);await cloud.loaded(tablet);await settled(tablet);
  await phone.evaluate(()=>{});await earn(phone,7);await away(phone);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===72,'72 XP on the server');
  await tablet.locator('#wv-bottom-dock [data-screen="learn"]').click();
  await tablet.evaluate(()=>{globalThis.__stillHere=true;});
  await earn(tablet,1);
  await until(tablet,()=>/앱을 다시 열거나/.test(document.getElementById('wv-sync-state').textContent),null,'told that new records are waiting');
  assert.equal(await tablet.evaluate(()=>globalThis.__stillHere),true);
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,73);
  await tablet.locator('#wv-bottom-dock [data-screen="learn"]').click();
  await tablet.evaluate(()=>WordvilleShell.activate('account'));
  assert.equal(await tablet.locator('#wv-sync-panel').isVisible(),true);
  await tablet.locator('#wv-sync-now').click();
  await reaches(tablet,73);

  // --- Without a connection nothing is lost, and it is saved afterwards.
  await cloud.loaded(tablet);await settled(tablet);
  server.state.down=true;
  await earn(tablet,2);await away(tablet);
  await until(tablet,()=>/아직 저장하지 못했습니다/.test(document.getElementById('wv-sync-state').textContent));
  assert.equal(await xp(tablet),75);
  server.state.down=false;
  await back(tablet);await settled(tablet);
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,75);
  // Erasing one device's data does not erase the server's.
  await tablet.evaluate(async()=>{globalThis.WordvilleRestoring=true;localStorage.clear();for(const {name} of await indexedDB.databases())indexedDB.deleteDatabase(name);});
  await tablet.goto('about:blank');await tablet.goto(server.origin);await reaches(tablet,75);
  assert.equal((await notes(tablet)).length,3);
  console.log('PASS: signed-out devices share records, settings and photos; no double counting; deletions, offline, no interruption');
 }

 async function signingIn(){
  const {data,server,device}=await open();
  // --- An account whose backup was made earlier on another device.
  data.ready=false;
  const old=await device({user:USER});
  await earn(old,142);await note(old,3,'계정 메모');await photo(old,3,'photo:'+USER+':y:1','account',USER);
  await old.evaluate(()=>WordvilleBackup.backup(true));
  assert.ok(server.files.has('wordville-backups/'+USER+'/snapshot.json'));
  await old.context().close();
  data.ready=true;

  // --- A signed-out phone with its own records; then its owner signs in.
  const phone=await device();
  await earn(phone,30);await note(phone,0,'비로그인 메모');await photo(phone,0,'photo:local:x:1','guest');
  await phone.reload();await cloud.loaded(phone);await settled(phone);
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,30);
  await phone.evaluate(([key,value])=>localStorage.setItem(key,value),[server.authKey,cloud.session(USER,'someone@wordville.test')]);
  await phone.reload();
  await reaches(phone,142);
  await until(phone,async()=>{await WordvilleStudy.ready;return words.slice(0,6).filter(w=>WordvilleStudy.get(w,w.days[0]).notes).length===2;},null,'both notes');
  assert.deepEqual((await notes(phone)).sort(),['계정 메모','비로그인 메모']);
  await until(phone,()=>WordvilleShared.count===2,null,'photos of both');
  await until(phone,()=>/클라우드 백업(과 연결|\s*완료)/.test(document.getElementById('wv-backup-message').textContent),null,'backup message');
  await away(phone);
  let snapshot;
  await eventually(()=>{const file=server.files.get('wordville-backups/'+USER+'/snapshot.json');snapshot=file&&JSON.parse(file.body.toString());return snapshot?.entries.length===2&&snapshot.photos.length===2;},'complete account backup');
  assert.equal(snapshot.entries.length,2,'the account backup holds both as well');
  assert.equal(snapshot.photos.length,2);

  // --- A tablet that never signs in sees the combined records and photos.
  const tablet=await device();
  await reaches(tablet,142);
  assert.deepEqual((await notes(tablet)).sort(),['계정 메모','비로그인 메모']);
  await until(tablet,()=>WordvilleShared.count===2);
  // Signed-in and signed-out devices keep adding up correctly, without double counting.
  await back(phone);await cloud.loaded(phone);await settled(phone);
  await earn(tablet,10);await away(tablet);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===152,'152 XP on the server');
  await earn(phone,5);await away(phone);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===157,'157 XP on the server');await back(phone);await reaches(phone,157);
  for(let i=0;i<3;i++){await away(phone);await phone.waitForTimeout(700);await back(phone);await cloud.loaded(phone);await phone.waitForTimeout(700);}
  await back(tablet);await reaches(tablet,157);
  assert.equal(await xp(phone),157);
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,157);
  console.log('PASS: signing in combines signed-out and account records and photos, on every device');
 }

 async function together(){
  const {data,device}=await open();
  // --- Three devices save at the very same moment.
  const pages=await Promise.all([device(),device(),device()]);
  // From the first sync on, gains add up. (Totals from before it are not added: the larger one counts.)
  await Promise.all(pages.map(settled));
  await Promise.all(pages.map((page,i)=>earn(page,10*(i+1))));
  await Promise.all(pages.map((page,i)=>note(page,i,'메모 '+i)));
  await Promise.all(pages.map(away));
  await eventually(()=>data.doc.entries.length===3,'every note on the server');await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===60,'60 XP on the server');
  await Promise.all(pages.map(back));
  await Promise.all(pages.map(page=>until(page,async()=>{await WordvilleStudy.ready;return !globalThis.WordvilleRestoring&&words.slice(0,3).every(w=>WordvilleStudy.get(w,w.days[0]).notes);},null,'three notes')));
  const totals=await Promise.all(pages.map(xp));
  assert.equal(new Set(totals).size,1,'the same total everywhere: '+totals);
  assert.equal(totals[0],60);
  // The save arrives, but its answer is lost because the app is closed at that moment.
  const [first]=pages;
  await cloud.loaded(first);await settled(first);
  await first.evaluate(()=>{const real=window.fetch;window.fetch=async(...call)=>{const answer=await real(...call);if(String(call[0]?.url||call[0]).includes('records_save'))throw new TypeError('connection closed');return answer;};});
  await earn(first,4);await away(first);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===64,'64 XP on the server');
  await first.reload();await cloud.loaded(first);await earn(first,1);await away(first);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===65,'65 XP on the server');await back(first);
  await cloud.loaded(first);await settled(first);
  assert.equal(await xp(first),65,'the same gain is not counted twice');
  assert.equal(JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp,65);
  // Something recorded while the server is being asked is saved as well.
  await first.evaluate(()=>{const real=window.fetch;window.fetch=async(...call)=>{const answer=await real(...call);if(String(call[0]?.url||call[0]).includes('records_load')){window.fetch=real;save({...state,xp:state.xp+2});}return answer;};return WordvilleRecordSync.sync('resume');});
  await away(first);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===67,'67 XP on the server');
  // Something recorded at the very moment another device's records are written is not overwritten.
  const second=pages[1];
  await away(second);
  await second.evaluate(()=>{const device=WordvilleBackup.device,real=device.applyRecords;device.applyRecords=(...call)=>{device.applyRecords=real;const result=real(...call);save({...state,xp:state.xp+3});return result;};});
  await back(second);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===70,'70 XP on the server');
  await reaches(second,70); // by itself, a few seconds later
  // Closed right after another device's records were written, before that was noted down.
  await away(second);await back(first);await reaches(first,70);
  await earn(first,5);await away(first);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===75,'75 XP on the server');
  await second.evaluate(()=>{const device=WordvilleBackup.device,real=device.applyRecords;device.applyRecords=async(...call)=>{await real(...call);location.reload();await new Promise(()=>{});};});
  await back(second);await reaches(second,75);await settled(second);
  await earn(second,1);await away(second);await eventually(()=>JSON.parse(data.doc.learning['wordville.rebuilt.v1']).xp===76,'76 XP on the server');
  await back(first);await reaches(first,76);await settled(first);
  // Records that somebody tampered with are ignored, not taken over.
  data.doc={learning:{'wordville.rebuilt.v1':'{"version":1,"xp":"lots"}','evil.key':'x','wordville.sentences.v1':'{broken'},entries:[{key:'x'},null,5],events:[{}],deleted:{photos:{a:'never'}}};data.version+=5;
  await away(pages[0]);await back(pages[0]);await eventually(()=>data.doc.entries.length===3&&data.doc.entries.every(x=>x?.wordId),'repaired records');await reaches(pages[0],76);await settled(pages[0]);
  assert.equal(await pages[0].evaluate(()=>localStorage.getItem('evil.key')),null);
  assert.equal(data.doc.entries.length,3,'the good records are saved again');
  console.log('PASS: three devices saving at once, damaged server records (conflicts resolved: '+data.conflicts+')');
 }

 try{
  const results=await Promise.allSettled([everyday(),signingIn(),together()]);
  const failed=results.filter(x=>x.status==='rejected');
  for(const {reason} of failed)console.error(reason);
  assert.deepEqual(errors,[]);
  if(failed.length)process.exitCode=1;
 }finally{await browser.close();await Promise.all(servers.map(server=>server.close()));}
})().catch(error=>{console.error(error);process.exitCode=1;});
