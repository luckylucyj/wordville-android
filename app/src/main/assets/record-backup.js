/* Durable Wordville backup across app uninstall/reinstall.
 * Logged-in owner-only Supabase Storage. Legacy IndexedDB/localStorage is never
 * dropped or restructured by backup.
 * Photos are uploaded in groups, and the cloud snapshot is published after each
 * group: closing the app or losing the connection never loses what has already
 * arrived, and the next backup continues with the remaining photos. The server
 * holds one reduced copy per picture; the device keeps its originals.
 * When another device has backed up in the meantime, both sides are combined
 * (record-merge-model.js) instead of refusing or overwriting.
 */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const BUCKET='wordville-backups', MANIFEST='snapshot.json';
 const LEARNING='wordville.rebuilt.v1',WORD_TAB='wordville.word-tab.view.v1';
 const VISIBLE_FIELDS=['wordville.rebuilt.v1','wordville.word-tab.view.v1','wordville.last-learning-tab.v1','wordville:resident-schedules:v1','wordville.sentences.v1','wordville.resident-social.v1','wordville.board.pins.v1','wordville.solo-learning.v1','wordville_room_v1','wordville.canvas.queue.v1','wordville.ui-language.v1','wordville.combine-days.v1','wordville.vocab-overrides.v1'];
 const MAX_IMAGE=5*1024*1024,MAX_MANIFEST=20*1024*1024;
 // How photos travel: this many at a time, and a new snapshot after each group.
 const WORKERS=3,GROUP_PHOTOS=100,GROUP_MS=60000;
 // The server copy: at most this large, unless the narrow side would become unreadable.
 const COPY_SIDE=1280,COPY_NARROW=720,COPY_QUALITY=.8,COPY_ABOVE=200*1024;
 const ALLOWED=new Set(['image/png','image/jpeg','image/webp','image/gif']);
 const client=globalThis.WordvilleCloud,M=globalThis.WordvilleRecordMerge,N=globalThis.WordvilleNoteModel;
 const STATE_DB='wordville-record-sync-v1',EMPTY=Object.freeze({learning:{},entries:[],events:[],deleted:{}});
 let ownerId='',busy=false,initialized=false,remote=null,remoteVersion='',timer=null,revision=0,muted=false,sessionToken=0,dirty=false,touched=false,missing=0,failures=0;
 const message=$('wv-backup-message'),status=$('wv-backup-state'),backupButton=$('wv-backup-now'),restoreButton=$('wv-restore-now'),tidyButton=$('wv-backup-tidy'),exportButton=$('wv-export-file'),importButton=$('wv-import-file'),importInput=$('wv-import-input');
 const storage=()=>client.storage.from(BUCKET);
 const say=text=>{message.textContent=text;};
 const path=uid=>uid+'/'+MANIFEST;
 const markerKey=uid=>'wordville.backup.lastSynced.'+uid;
 const dirtyKey=uid=>'wordville.backup.dirty.'+uid;
 const safeISO=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
 const getLocal=key=>{try{return localStorage.getItem(key)||'';}catch{return '';}};
 const setDirtyFlag=(uid,value)=>{if(!uid)return;try{if(value)localStorage.setItem(dirtyKey(uid),'1');else localStorage.removeItem(dirtyKey(uid));}catch{}};
 function validateLearning(raw){
  try{
   const s=JSON.parse(raw);
   return s&&s.version===1&&Number.isFinite(s.xp)&&s.xp>=0&&Number.isFinite(s.coins)&&s.coins>=0&&s.reviews&&typeof s.reviews==='object'&&!Array.isArray(s.reviews)&&Array.isArray(s.concepts);
  }catch{return false;}
 }
 function openDb(name,version=null){
  return new Promise((resolve,reject)=>{
   const req=version?indexedDB.open(name,version):indexedDB.open(name);
   req.onupgradeneeded=()=>{
    // Only create known stores; never delete or rewrite older data.
    for(const [store,option] of (name===STATE_DB?[['state',undefined],['safety',{autoIncrement:true}]]:name==='wordville-memory'?[['images',undefined]]:name==='wordville-memory-album-v1'?[['photos',{keyPath:'id'}]]:[['entries',{keyPath:'key'}],['status-history',{keyPath:'id',autoIncrement:true}]])){
     if(!req.result.objectStoreNames.contains(store))req.result.createObjectStore(store,option);
    }
   };
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error||new Error('기기 저장소 열기 실패: '+name));
  });
 }
 function readStore(db,store,operation='getAll'){
  return new Promise((resolve,reject)=>{
   if(!db.objectStoreNames.contains(store))return resolve([]);
   const tx=db.transaction(store,'readonly'),req=tx.objectStore(store)[operation]();
   req.onsuccess=()=>resolve(req.result||[]);
   req.onerror=()=>reject(req.error||new Error('기기 기록을 읽지 못했습니다.'));
  });
 }
 function writeStore(db,store,items){
  return new Promise((resolve,reject)=>{
   if(!items.length)return resolve();
   const tx=db.transaction(store,'readwrite'),object=tx.objectStore(store);
   for(const item of items){
    if(store==='images')object.put(item.blob,item.key);
    else object.put(item);
   }
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error||new Error('복원 저장 실패'));
   tx.onabort=()=>reject(tx.error||new Error('복원이 중단되었습니다.'));
  });
 }
 async function deviceSnapshot(withPhotos=true){
  const learning={};
  for(const k of VISIBLE_FIELDS)learning[k]=getLocal(k);
  // Last view is stored in both WebView and Android native preferences.
  try{if(!learning[WORD_TAB])learning[WORD_TAB]=globalThis.WordvilleSettings?.getWordView()||'';}catch{}
  const notesDb=await openDb('wordville-thought-notes-v1',2);
  const memoryDb=await openDb('wordville-memory',1);
  const albumDb=await openDb('wordville-memory-album-v1',1);
  try{
   const [entries,events,legacyKeys,allPhotos]=await Promise.all([
    readStore(notesDb,'entries'),readStore(notesDb,'status-history'),withPhotos?readStore(memoryDb,'images','getAllKeys'):[],withPhotos?readStore(albumDb,'photos'):[]
   ]);
   const photos=allPhotos.filter(item=>item.ownerId===''||item.ownerId===ownerId);
   const legacyImages=[];
   for(const key of legacyKeys){
    if(typeof key!=='string'||(key.includes('/')&&!key.startsWith(ownerId+'/')))continue;
    const blob=await new Promise((resolve,reject)=>{
     const transaction=memoryDb.transaction('images','readonly'),req=transaction.objectStore('images').get(key);
     req.onsuccess=()=>resolve(req.result);
     req.onerror=()=>reject(req.error||new Error('기억 이미지 읽기 실패'));
    });
    if(blob instanceof Blob)legacyImages.push({key:String(key),blob});
   }
   return {learning,entries,events,photos,legacyImages};
  }finally{notesDb.close();memoryDb.close();albumDb.close();}
 }
 function hasRecords(s){
  const raw=s.learning[LEARNING];
  let learning=false;
  if(validateLearning(raw)){
   const parsed=JSON.parse(raw);
   learning=parsed.xp>0||parsed.coins>0||Object.keys(parsed.reviews).length>0||parsed.concepts.length>0;
  }
  return learning||!!s.entries.length||!!s.events.length||!!s.photos.length||!!s.legacyImages.length||!!s.learning['wordville.sentences.v1']?.length||M.usedSocial(s.learning['wordville.resident-social.v1'])||!!globalThis.WordvillePdfAuditModel?.hasOverrides(s.learning['wordville.vocab-overrides.v1']);
 }
 // What this device and a server last agreed on, per server ('shared' or 'account:<id>').
 async function withState(store,mode,work){
  const db=await openDb(STATE_DB,1);
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode);let result;
    work(tx.objectStore(store),value=>{result=value;});
    tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(tx.error||new Error('동기화 상태를 저장하지 못했습니다.'));
   });
  }finally{db.close();}
 }
 const readState=key=>withState('state','readonly',(store,done)=>{const r=store.get(key);r.onsuccess=()=>done(r.result||null);});
 const writeState=(key,value)=>withState('state','readwrite',store=>{store.put(value,key);});
 async function deviceId(){
  let id=await readState('device');
  if(typeof id!=='string'){id=crypto.randomUUID();await writeState('device',id);}
  return id;
 }
 // Every save carries this device's id and a new number. If the answer to a save
 // never arrived (the app was closed), the number on the server tells whether it
 // was stored, so the same progress is not counted a second time.
 const signed=(doc,previous,id,number)=>{
  const others=Object.entries(previous?.pushes||{}).filter(([key,push])=>key!==id&&safeISO(push?.at)).sort((a,b)=>Date.parse(b[1].at)-Date.parse(a[1].at)).slice(0,30);
  return {...doc,pushes:{...Object.fromEntries(others),[id]:{id:number,at:new Date().toISOString()}}};
 };
 // Written together with another device's records: if the app was closed before
 // that was noted down as "agreed", this tells that they did arrive here.
 const APPLIED='wordville.sync.applied.v1';
 function agreedRecords(saved,remoteDoc,id){
  const arrived=saved?.sent&&remoteDoc?.pushes?.[id]?.id===saved.sent.id;
  // Sent after the last time other records were taken over here.
  if(arrived&&saved.sent.over===getLocal(APPLIED))return saved.sent.doc;
  if(saved?.applying&&saved.applying.id===getLocal(APPLIED))return saved.applying;
  if(arrived)return saved.sent.doc;
  return saved?.doc||null;
 }
 // The records as they were before a merge was applied; the last five are kept.
 const keepSafetyCopy=doc=>withState('safety','readwrite',store=>{
  store.add({keptAt:new Date().toISOString(),learning:doc.learning,entries:doc.entries,events:doc.events});
  const keys=store.getAllKeys();
  keys.onsuccess=()=>{for(const key of keys.result.slice(0,-5))store.delete(key);};
 });
 const cleanEntries=items=>(Array.isArray(items)?items:[]).flatMap(item=>{
  try{return item&&typeof item==='object'?[N.clean(item,item.wordId,item.day)]:[];}catch{return [];}
 });
 const cleanEvents=items=>(Array.isArray(items)?items:[]).flatMap(item=>{
  try{const event=N.normalizeEvent(item);return event?[{...event,key:N.key(event.wordId,event.day)}]:[];}catch{return [];}
 });
 // Only known settings and well-formed records are ever taken over from a server.
 function cleanRecords(doc){
  const learning={};
  for(const k of VISIBLE_FIELDS){
   const raw=doc?.learning?.[k];
   if(typeof raw==='string'&&raw&&(k!==LEARNING||validateLearning(raw)))learning[k]=raw;
  }
  const deleted={};
  for(const kind of ['sentences','photos'])deleted[kind]=Object.fromEntries(Object.entries(doc?.deleted?.[kind]||{}).filter(([,at])=>safeISO(at)));
  return {learning,entries:cleanEntries(doc?.entries),events:cleanEvents(doc?.events),deleted};
 }
 const fieldsNow=()=>VISIBLE_FIELDS.map(getLocal).join('\u0001');
 // Reloading is fine right after opening or returning to the app, never while it is being used.
 const calm=(evenIfTouched=false)=>(evenIfTouched||!touched)&&!document.querySelector('dialog[open]')&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'');
 const RELOADS='wordville.sync.reloads';
 const recentReloads=()=>JSON.parse(sessionStorage.getItem(RELOADS)||'[]').filter(at=>Date.now()-at<120000);
 function mayReload(){
  try{
   return recentReloads().length<3;
  }catch{return true;}
 }
 function reload(){
  globalThis.WordvilleRestoring=true;
  try{sessionStorage.setItem(RELOADS,JSON.stringify([...recentReloads(),Date.now()]));}catch{}
  location.reload();
 }
 // Writes only what differs. Nothing is removed except photos listed in dropPhotos.
 async function applyRecords(merged,local,{id,fields,photos=[],dropPhotos=[]}){
  await keepSafetyCopy(local);
  if(photos.length||dropPhotos.length){
   const albumDb=await openDb('wordville-memory-album-v1',1);
   try{
    await writeStore(albumDb,'photos',photos);
    if(dropPhotos.length)await new Promise((resolve,reject)=>{
     const tx=albumDb.transaction('photos','readwrite');
     for(const id of dropPhotos)tx.objectStore('photos').delete(id);
     tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||new Error('이미지 정리 실패'));
    });
   }finally{albumDb.close();}
  }
  // Something was recorded in the last moment: keep it, and combine again later.
  if(fieldsNow()!==fields)return false;
  // From here until the reload the page still shows the old records and must not save them.
  globalThis.WordvilleRestoring=true;
  try{
   for(const k of VISIBLE_FIELDS){
    const value=merged.learning[k];
    if(typeof value==='string'&&value&&value!==getLocal(k))localStorage.setItem(k,value);
   }
   localStorage.setItem(APPLIED,id);
  }catch(error){globalThis.WordvilleRestoring=false;throw error;}
  try{if(merged.learning[WORD_TAB])globalThis.WordvilleSettings?.saveWordView(merged.learning[WORD_TAB]);}catch{}
  // Notes last: if this is interrupted, a missing note is simply brought again.
  const notesDb=await openDb('wordville-thought-notes-v1',2);
  try{
   await writeStore(notesDb,'entries',M.changedEntries(local.entries,merged.entries));
   await writeStore(notesDb,'status-history',M.missingEvents(local.events,merged.events));
  }finally{notesDb.close();}
  return true;
 }
 async function sha256(data){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).map(b=>b.toString(16).padStart(2,'0')).join('');
 }
 // A photo is identified by its word and content, because ids differ per device.
 // The content is always that of the full-size original: a reduced copy names
 // its original, and `copies` remembers this for copies that lost the note.
 const legacyWord=key=>String(key).slice(String(key).indexOf('/')+1);
 const photoKey=(wordId,content)=>wordId+'#'+content;
 const isHash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
 const copies=new Map();
 const contentOf=(checksum,original)=>isHash(original)?original:copies.get(checksum)||checksum;
 let newCopies=false;
 const learnCopy=({checksum,original})=>{if(isHash(checksum)&&isHash(original)&&checksum!==original&&!copies.has(checksum)){copies.set(checksum,original);newCopies=true;}};
 const EXTENSIONS={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'};
 // Named after the stored content: the same picture is one file, and a file is
 // never replaced by a different picture.
 const mediaPath=(uid,checksum,type)=>uid+'/photos/album/'+checksum+'.'+EXTENSIONS[type];
 // Runs `work` for every item, a few at a time.
 const inParallel=(items,work,workers=WORKERS)=>{let next=0;return Promise.all(Array.from({length:workers},async()=>{while(next<items.length)await work(items[next++]);}));};
 function validImage(blob){return blob instanceof Blob&&ALLOWED.has(blob.type)&&blob.size>0&&blob.size<=MAX_IMAGE;}
 function blobToDataUrl(blob){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(String(reader.result||''));
   reader.onerror=()=>reject(reader.error||new Error('이미지 변환 실패'));
   reader.readAsDataURL(blob);
  });
 }
 function dataUrlToBlob(dataUrl,fallbackType='image/png'){
  const parts=String(dataUrl||'').split(',');
  const mime=(parts[0].match(/data:([^;]+)/)||[])[1]||fallbackType;
  const bin=atob(parts[1]||'');
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  return new Blob([bytes],{type:mime});
 }
 function ensureOwner(uid){
  if(!uid||uid!==ownerId)throw new Error('백업 도중 로그인 계정이 바뀌었습니다.');
 }
 async function readRemote(uid){
  ensureOwner(uid);
  // Always the current file: a cached copy would hide another device's backup.
  const {data,error}=await storage().download(path(uid),{cacheNonce:String(Date.now())},{cache:'no-store'});
  if(error){
   if(error.statusCode===404||error.status===404||/not found|object not found/i.test(error.message||''))return null;
   throw new Error('서버 백업 확인 실패: '+error.message);
  }
  if(!data||data.size>MAX_MANIFEST)throw new Error('서버 백업 파일이 올바르지 않습니다.');
  const doc=JSON.parse(await data.text());
  if(doc.schema!==1||doc.ownerId!==uid||!Array.isArray(doc.photos)||!Array.isArray(doc.legacyImages)||!Array.isArray(doc.entries)||!Array.isArray(doc.events)||!doc.learning||!safeISO(doc.savedAt))
   throw new Error('서버 백업 형식이 올바르지 않습니다.');
  return doc;
 }
 const manifestKey=(entry,legacy)=>typeof entry.checksum==='string'?photoKey(legacy?legacyWord(entry.id):entry.wordId,contentOf(entry.checksum,entry.original)):'';
 const manifestKeys=doc=>[...doc.photos.map(x=>manifestKey(x,false)||x.id),...doc.legacyImages.map(x=>manifestKey(x,true)||x.id)];
 const photoCount=doc=>new Set(manifestKeys(doc)).size;
 function readOnlySummary(doc){return doc?'서버 백업: '+new Date(doc.savedAt).toLocaleString('ko-KR')+' · 노트 '+doc.entries.length+'건 · 이미지 '+photoCount(doc)+'장'+(missing?' · 이 기기에 아직 없는 이미지 '+missing+'장':''):'서버 백업 없음';}
 function present(){status.textContent=ownerId?readOnlySummary(remote):'로그인하면 백업 및 복원을 사용할 수 있습니다.';}
 function controls(){
  backupButton.disabled=restoreButton.disabled=busy||!ownerId;
  if(tidyButton)tidyButton.disabled=busy||!ownerId;
  if(exportButton)exportButton.disabled=busy;
  if(importButton)importButton.disabled=busy;
 }
 const number=value=>value.toLocaleString('ko-KR');
 async function upload(uid,blob,target,ctype){
  ensureOwner(uid);
  const {error}=await storage().upload(target,blob,{upsert:true,contentType:ctype,cacheControl:ctype==='application/json'?'0':'60'});
  if(!error)return;
  const code=String(error.statusCode||error.status||''),full=code==='402'||/quota|restricted/i.test(error.message||'');
  const failure=new Error(full?'서버 저장 공간이 가득 차 더 올릴 수 없습니다. 서버(Supabase) 사용량을 확인해 주세요.':'서버 저장 실패: '+error.message);
  // The server does not take this one file; the others can still be saved.
  failure.unusable=code==='413'||code==='415';
  throw failure;
 }
 // Checksums are kept, because reading every photo again takes minutes.
 async function readChecksums(){
  let known={};
  try{
   known=await readState('checksums')||{};
   for(const [checksum,original] of Object.entries(await readState('copies')||{}))copies.set(checksum,original);
  }catch{}
  let added=0,read=0,saving=Promise.resolve();
  const save=()=>{added=0;saving=saving.then(()=>writeState('checksums',known)).catch(()=>{});return saving;};
  return {
   async of(name,blob,savedAt){
    const mark=[blob.size,blob.type,Number(blob.lastModified||0),savedAt||''].join('|');
    if(known[name]?.mark!==mark){
     known[name]={mark,checksum:await sha256(await blob.arrayBuffer())};
     if(++read%100===0)say('사진 확인 중 · '+number(read)+'장');
     if(++added>=200)save();
    }
    return known[name].checksum;
   },
   async close(names){
    // Forget photos that are gone, without rewriting the list for every deletion.
    if(Object.keys(known).length>names.size*2+100){known=Object.fromEntries(Object.entries(known).filter(([name])=>names.has(name)));added++;}
    if(added)await save();
   }
  };
 }
 // This device's records plus the checksum of every photo that can be backed up.
 async function describe(uid){
  const snapshot=await deviceSnapshot(),photos=[],legacyImages=[],checksums=await readChecksums(),names=new Set();
  let skipped=0,unread=0;
  const all=[...snapshot.photos.map(item=>({target:photos,section:'album',item,id:item.id,wordId:item.wordId})),
   ...snapshot.legacyImages.map(item=>({target:legacyImages,section:'legacy',item,id:item.key,wordId:legacyWord(item.key)}))];
  await inParallel(all,async x=>{
   ensureOwner(uid);
   const {target,section,item,id,wordId}=x,name=section+':'+id;
   // One damaged photo must not stop everything else from being saved.
   if(!validImage(item.blob)){skipped++;return;}
   let checksum;
   try{checksum=await checksums.of(name,item.blob,item.savedAt);}catch{ensureOwner(uid);skipped++;unread++;return;}
   names.add(name);learnCopy({checksum,original:item.original});
   target.push({section,item,id,wordId,checksum,blob:item.blob,savedAt:item.savedAt,original:item.original});
  });
  await checksums.close(names);
  return {snapshot,photos,legacyImages,skipped,unread,
   doc:{learning:snapshot.learning,entries:cleanEntries(snapshot.entries),events:cleanEvents(snapshot.events),photoIds:[]}};
 }
 // Decides which photo is which, once the copies the server knows of are known too.
 function identify(device,latest){
  for(const entry of [...latest?.photos||[],...latest?.legacyImages||[]])learnCopy(entry);
  for(const x of [...device.photos,...device.legacyImages]){x.content=contentOf(x.checksum,x.original);x.key=photoKey(x.wordId,x.content);}
  device.doc.photoIds=[...new Set([...device.photos,...device.legacyImages].map(x=>x.key))];
 }
 // The keys written down earlier may still name a copy by its own content.
 const sameNames=base=>base&&Array.isArray(base.photoIds)?{...base,photoIds:[...new Set(base.photoIds.map(key=>{
  const at=key.lastIndexOf('#');return photoKey(key.slice(0,at),contentOf(key.slice(at+1)));
 }))]}:base;
 const newest=(a,b)=>Date.parse(b||0)>Date.parse(a||0)?b:a||null;
 const mergedId=(wordId,content)=>'photo:merged:'+wordId+':'+content.slice(0,16);
 // Decides what the server and this device should hold; changes nothing itself.
 function combine(device,latest,base){
  const remoteDoc=latest?cleanRecords(latest):EMPTY;
  // The shared records already carry every device's progress. Adding the
  // account copy's gains on top of them would count the same XP twice.
  if(base&&globalThis.WordvilleRecordSync?.active)
   base={...base,counters:false,learning:{'wordville.sentences.v1':base.learning?.['wordville.sentences.v1']}};
  const merged=M.merge(base,{...device.doc,deleted:base?.deleted},remoteDoc);
  const gone=merged.deleted.photos;
  const alive=(key,savedAt)=>!(key&&Object.hasOwn(gone,key))||Date.parse(savedAt||0)>Date.parse(gone[key]);
  // One of each photo, even when it was saved twice or in both places.
  const own=new Map(),server=new Map(),nameless=[];
  for(const x of [...device.photos,...device.legacyImages]){
   if(!alive(x.key,x.section==='album'?x.savedAt:null))continue;
   const twin=own.get(x.key);
   if(!twin||x.section==='album'&&newest(twin.savedAt,x.savedAt)!==(twin.savedAt||null))own.set(x.key,x);
  }
  for(const [list,legacy] of [[latest?.photos,false],[latest?.legacyImages,true]])for(const entry of list||[]){
   const key=manifestKey(entry,legacy);
   if(!key)nameless.push({entry,legacy});
   else if(!server.has(key))server.set(key,{entry,legacy});
  }
  const onDevice=new Set(device.doc.photoIds),ids=new Set([...device.photos,...device.legacyImages].map(x=>x.id));
  const extra=[...server].filter(([key,{entry}])=>!onDevice.has(key)&&alive(key,entry.savedAt)).map(([,x])=>x)
   .concat(nameless.filter(({entry})=>!ids.has(entry.id))).map(({entry,legacy})=>{
    // Another picture with this name is already here: both are kept.
    if(!ids.has(entry.id)){ids.add(entry.id);return {entry,legacy};}
    const wordId=legacy?legacyWord(entry.id):entry.wordId;
    return {legacy:false,entry:{...entry,id:mergedId(wordId,contentOf(entry.checksum,entry.original)),...(legacy?{wordId,savedAt:null}:{})}};
   });
  return {merged,remoteDoc,own,server,extra,drop:device.photos.filter(x=>!alive(x.key,x.savedAt)).map(x=>x.id)};
 }
 // Where the server keeps each picture: content → the file part of its entry.
 function hold(stored,latest){
  for(const entry of [...latest?.photos||[],...latest?.legacyImages||[]]){
   if(!isHash(entry.checksum)||typeof entry.file!=='string')continue;
   const content=contentOf(entry.checksum,entry.original),known=stored.get(content);
   if(known&&(known.fit||!entry.fit))continue;
   stored.set(content,{file:entry.file,size:entry.size,type:entry.type,checksum:entry.checksum,
    ...(content!==entry.checksum?{original:content}:{}),...(entry.fit?{fit:1}:{})});
  }
 }
 // Photos the server lacks (newest first), and full-size files that a reduced copy can replace.
 function remaining(plan,stored){
  const absent=[],large=[],seen=new Set();
  for(const x of plan.own.values()){
   if(seen.has(x.content))continue;
   seen.add(x.content);
   const held=stored.get(x.content);
   if(!held)absent.push(x);
   else if(!held.fit&&held.size>COPY_ABOVE&&held.type!=='image/gif'&&x.checksum===x.content)large.push(x);
  }
  absent.sort((a,b)=>Date.parse(b.savedAt||0)-Date.parse(a.savedAt||0));
  return {absent,large};
 }
 // The photo lists of a snapshot. Only photos whose file has arrived are listed.
 function photoLists(plan,stored){
  const photos=[],legacyImages=[],names=new Set();
  const add=(entry,legacy)=>{
   if(names.has(entry.id))entry={...entry,id:mergedId(legacy?legacyWord(entry.id):entry.wordId,entry.original||entry.checksum||'')};
   names.add(entry.id);(legacy?legacyImages:photos).push(entry);
  };
  for(const [key,x] of plan.own){
   const held=stored.get(x.content),known=plan.server.get(key),item=x.item;
   if(!held)continue;
   if(known&&!known.legacy)add({...known.entry,original:undefined,fit:undefined,savedAt:newest(known.entry.savedAt,x.savedAt),...held},false);
   else if(x.section==='album')add({id:x.id,wordId:item.wordId,word:item.word,meaning:item.meaning,savedAt:item.savedAt||null,source:item.source,
    sourceUrl:item.sourceUrl||undefined,license:item.license||undefined,author:item.author||undefined,...held},false);
   else add({id:x.id,...held},true);
  }
  for(const {entry,legacy} of plan.extra)add(entry,legacy);
  return {photos,legacyImages};
 }
 // Moving pictures would stop moving, so they are kept as they are.
 function moving(head,type){
  const text=new TextDecoder('latin1').decode(head);
  return type==='image/gif'||type==='image/png'&&text.includes('acTL')||type==='image/webp'&&text.slice(12,16)==='VP8X'&&(head[20]&2)>0;
 }
 // A smaller copy of a photo, or null when it is best stored as it is.
 async function reducedCopy(blob){
  if(blob.size<=COPY_ABOVE)return null;
  const canvas=document.createElement('canvas');let bitmap=null;
  try{
   if(moving(new Uint8Array(await blob.slice(0,65536).arrayBuffer()),blob.type))return null;
   bitmap=await createImageBitmap(blob);
   const long=Math.max(bitmap.width,bitmap.height),short=Math.min(bitmap.width,bitmap.height);
   const scale=Math.min(1,Math.max(COPY_SIDE/long,COPY_NARROW/short));
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const context=canvas.getContext('2d');
   context.imageSmoothingQuality='high';context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   if(blob.type!=='image/jpeg'){
    // JPEG has no transparency.
    const {data}=context.getImageData(0,0,canvas.width,canvas.height);
    for(let i=3;i<data.length;i+=4)if(data[i]!==255)return null;
   }
   const copy=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',COPY_QUALITY));
   return copy?.type==='image/jpeg'&&copy.size>0&&copy.size<blob.size*.8?copy:null;
  }catch{return null;}
  finally{bitmap?.close();canvas.width=canvas.height=0;}
 }
 async function store(uid,x,held){
  const copy=x.checksum===x.content?await reducedCopy(x.blob):null,blob=copy||x.blob;
  if(!copy&&held)return {...held,fit:1};
  const checksum=copy?await sha256(await copy.arrayBuffer()):x.checksum,file=mediaPath(uid,checksum,blob.type);
  await upload(uid,blob,file,blob.type);
  learnCopy({checksum,original:x.content});
  return {file,size:blob.size,type:blob.type,checksum,...(checksum!==x.content?{original:x.content}:{}),fit:1};
 }
 // Uploads until it is time to publish what has arrived. Stops at the first
 // failure, but what did arrive still counts.
 async function uploadGroup(uid,waiting,stored,refused,progress){
  const end=Date.now()+GROUP_MS;let left=GROUP_PHOTOS,done=0,failure=null;
  await Promise.all(Array.from({length:WORKERS},async()=>{
   while(waiting.length&&left>0&&!failure&&Date.now()<end){
    const x=waiting.shift();left--;
    try{stored.set(x.content,await store(uid,x,stored.get(x.content)));progress(++done);}
    catch(error){
     if(error.unusable||error.name==='NotReadableError'||error.name==='NotFoundError')refused.push(x);
     else{failure=failure||error;waiting.unshift(x);}
    }
   }
  }));
  return {done,failure};
 }
 // Photos that only the server has are saved one by one, so that a long
 // download continues where it stopped. One that cannot be read is left for later.
 async function fetchPhotos(uid,extra){
  const saved=[];let offline=false,seen=0;
  const albumDb=await openDb('wordville-memory-album-v1',1);
  try{
   await inParallel(extra,async ({entry,legacy})=>{
    if(offline)return;
    ensureOwner(uid);
    if(++seen%10===0||extra.length<10)say('계정의 사진을 내려받는 중 · '+number(seen)+'/'+number(extra.length)+'장'+(extra.length>30?' · 앱을 나가도 다음에 이어서 받습니다.':''));
    try{
     const wordId=entry.wordId||legacyWord(entry.id),word=globalThis.WordvilleWords?.find(w=>Wordville.wordIds(w).includes(wordId));
     const content=contentOf(entry.checksum,entry.original),blob=await downloadImage(uid,entry);
     await writeStore(albumDb,'photos',[{id:legacy?mergedId(wordId,String(content||'')):entry.id,ownerId:uid,wordId,word:entry.word||word?.word||wordId,
      meaning:entry.meaning||word?.meaning||'',savedAt:entry.savedAt||null,blob,source:entry.source||'기존 저장 이미지',sourceUrl:entry.sourceUrl||'',
      license:entry.license||'',author:entry.author||'',...(content&&content!==entry.checksum?{original:content}:{})}]);
     saved.push({entry,legacy});
    }catch(error){ensureOwner(uid);if(error.offline)offline=true;}
   });
  }finally{albumDb.close();}
  if(saved.length)document.dispatchEvent(new Event('wordville-photos-arrived'));
  return {saved,offline};
 }
 async function backup(manual=false,{apply=false}={}){
  if(busy||!ownerId)return;
  const uid=ownerId;
  busy=true;controls();
  const startingRevision=revision,startingFields=fieldsNow(),startedAt=Date.now();
  let failed=false,interrupted=false,left=0;
  try{
   await globalThis.WordvilleStudy?.ready;
   const device=await describe(uid),saved=await readState('account:'+uid),id=await deviceId(),stored=new Map(),refused=[];
   let latest,plan,result=null,state=saved||{};
   for(let conflicts=0;!result;){
    latest=await readRemote(uid);
    if(!manual&&!latest&&!hasRecords(device.snapshot))return;
    identify(device,latest);
    // Before this version only the time of the last backup was remembered.
    const base=sameNames(agreedRecords(state,latest,id)||(latest&&latest.savedAt===getLocal(markerKey(uid))?{...cleanRecords(latest),
     photoIds:manifestKeys(latest)}:hasRecords(device.snapshot)?null:device.doc));
    // A photo that could not be read just now is still here: it was not deleted.
    plan=combine(device,latest,device.unread&&base?{...base,photoIds:device.doc.photoIds}:base);
    hold(stored,latest);
    let untouched=true;
    // Publishes the records and every photo that has arrived. Returns false when
    // another device published in the meantime; its records must be included first.
    const publish=async()=>{
     if(!untouched&&(await readRemote(uid))?.savedAt!==latest?.savedAt)return false;
     ensureOwner(uid);
     const push=crypto.randomUUID(),agreed={...device.doc,deleted:plan.merged.deleted};
     const doc=signed({schema:1,ownerId:uid,savedAt:new Date().toISOString(),learning:plan.merged.learning,entries:plan.merged.entries,
      events:plan.merged.events,...photoLists(plan,stored),deleted:plan.merged.deleted},latest,id,push);
     const blob=new Blob([JSON.stringify(doc)],{type:'application/json'});
     if(blob.size>MAX_MANIFEST)throw new Error('백업 목록이 너무 큽니다. 서버 백업을 덮어쓰지 않았습니다.');
     await writeState('account:'+uid,{...state,sent:{id:push,doc:agreed,over:getLocal(APPLIED)}});
     await upload(uid,blob,path(uid),'application/json');
     state={...state,doc:agreed};delete state.applying;delete state.sent;
     latest=remote=doc;remoteVersion=doc.savedAt;untouched=false;present();
     return true;
    };
    const {absent,large}=remaining(plan,stored),waiting=[...absent,...large],total=plan.own.size,ready=photoLists(plan,stored);
    const contents=doc=>[...new Set(manifestKeys(doc))].sort().join('\n');
    // By content: the same photo can have a different id on each device.
    let due=manual||!latest||M.difference(plan.merged,plan.remoteDoc)!=='none'||!M.same(plan.merged.deleted,plan.remoteDoc.deleted)||contents(ready)!==contents(latest);
    let current=true;
    left=waiting.length;
    if(left){dirty=true;setDirtyFlag(uid,true);}
    // Notes and progress do not wait for a long list of photos.
    if(due&&left>GROUP_PHOTOS/2){current=await publish();due=false;}
    while(current&&waiting.length){
     const first=left-waiting.length;
     const {done,failure}=await uploadGroup(uid,waiting,stored,refused,count=>{
      const at=first+count;
      say(at<=absent.length?'사진 올리는 중 · '+number(total-absent.length+at)+'/'+number(total)+'장'+(left>30?' · 앱을 나가도 다음에 이어서 올립니다.':''):
       '서버 사진의 용량을 줄이는 중 · '+number(at-absent.length)+'/'+number(large.length)+'장');
     });
     if(done){due=untouched=false;current=await publish();}
     else if(failure&&due)await publish();
     if(failure)throw failure;
     if(!done)break;
     // Something was recorded meanwhile: save it before the remaining photos.
     if(current&&waiting.length&&revision!==startingRevision){interrupted=true;return;}
    }
    if(current&&due)current=await publish();
    if(current)result=latest;
    else if(++conflicts>4)throw new Error('다른 기기가 동시에 백업하고 있습니다. 잠시 뒤 다시 시도합니다.');
   }
   left=0;
   if(newCopies)try{await writeState('copies',Object.fromEntries(copies));newCopies=false;}catch{}
   remote=result;remoteVersion=result.savedAt;dirty=revision!==startingRevision;
   const incoming=M.difference(device.doc,plan.merged)==='records',wanted=plan.extra;
   // Once the account's records have been taken over here ("joined"), the
   // shared records bring other devices' changes to this one.
   const viaShared=!!state.joined&&!!globalThis.WordvilleRecordSync?.active;
   let agreed={...device.doc,deleted:plan.merged.deleted},reloading=false,arrived=[],offline=false;
   if(!viaShared&&wanted.length){
    ({saved:arrived,offline}=await fetchPhotos(uid,wanted));
    agreed.photoIds=[...new Set([...agreed.photoIds,...arrived.map(x=>manifestKey(x.entry,x.legacy)).filter(Boolean)])];
   }
   missing=viaShared?0:wanted.length-arrived.length;
   const needed=incoming||plan.drop.length>0;
   // After a long wait the app may be in use again.
   const quiet=manual||Date.now()-startedAt<15000||calm(true);
   if(needed&&!viaShared&&(apply||manual||calm())&&quiet&&!document.querySelector('dialog[open]')){
    // Something was recorded while this was running: start over with it included.
    interrupted=revision!==startingRevision||fieldsNow()!==startingFields;
    if(!interrupted&&ownerId===uid&&!globalThis.WordvilleRestoring&&(manual||mayReload())){
     muted=true;
     const applying=crypto.randomUUID(),held=agreed.photoIds;
     await writeState('account:'+uid,{...state,applying:{...plan.merged,id:applying,photoIds:held}});
     interrupted=!await applyRecords(plan.merged,device.doc,{id:applying,fields:startingFields,dropPhotos:plan.drop});
     if(!interrupted){
      const dropped=new Set(plan.drop),kept=new Set([...device.photos.filter(x=>!dropped.has(x.id)),...device.legacyImages].map(x=>x.key));
      const before=new Set(device.doc.photoIds);
      agreed={...plan.merged,photoIds:held.filter(key=>kept.has(key)||!before.has(key))};
      reloading=true;
     }
    }
   }
   if(offline){dirty=true;failed=true;}
   await writeState('account:'+uid,{savedAt:result.savedAt,doc:agreed,missing,joined:!!state.joined||(!needed||reloading)&&!offline});
   try{localStorage.setItem(markerKey(uid),result.savedAt);}catch{}
   setDirtyFlag(uid,dirty);
   present();
   const later=!reloading&&!viaShared&&incoming,skipped=device.skipped+refused.length;
   say('클라우드 백업 완료 · '+new Date(result.savedAt).toLocaleString('ko-KR')+' · 노트 '+result.entries.length+'건 · 이미지 '+photoCount(result)+'장'+
    (skipped?' · 형식이나 크기가 맞지 않는 이미지 '+skipped+'장은 제외했습니다':'')+
    (reloading?' · 다른 기기의 기록을 합쳐 화면을 새로 불러옵니다.':later?' · 다른 기기의 새 기록은 앱을 다시 열 때 화면에 반영됩니다.':
     offline?' · 연결되면 나머지 사진 '+number(missing)+'장을 이어서 내려받습니다.':arrived.length?' · 계정의 사진 '+number(arrived.length)+'장을 이 기기에 저장했습니다.':''));
   if(reloading)reload();
  }catch(error){
   failed=true;say('백업 실패 · '+error.message+(left?' · 이미 올라간 사진은 저장되어 있고, 나머지는 다음에 이어서 올립니다.':''));
   // Already written: opening again finishes it ("applying").
   if(globalThis.WordvilleRestoring)reload();
  }
  finally{
   muted=false;busy=false;controls();
   failures=failed?failures+1:0;
   if(ownerId&&ownerId!==uid)retry(1500,true);
   else if(ownerId===uid&&!globalThis.WordvilleRestoring){
    if(interrupted)retry(1500,apply);
    else if(dirty&&(failed||revision!==startingRevision))retry(failed?Math.min(60000*2**(failures-1),900000):12000,apply);
   }
  }
 }
 async function downloadImage(uid,entry){
  const expected=uid+'/photos/';
  if(!entry.file.startsWith(expected)||entry.file.includes('..'))throw new Error('허용되지 않은 이미지 백업 경로입니다.');
  const {data,error}=await storage().download(entry.file);
  if(error){
   // Without an answer from the server the photo is not lost, only not here yet.
   const code=Number(error.status||error.statusCode)||0;
   throw Object.assign(new Error('이미지 복원 실패: '+error.message),{offline:!code||code>=500||code===402||code===429||!navigator.onLine});
  }
  if(!validImage(data)||data.size!==entry.size||data.type!==entry.type)throw new Error('이미지 백업 파일이 손상되었거나 일치하지 않습니다.');
  if(typeof entry.checksum==='string'&&await sha256(await data.arrayBuffer())!==entry.checksum)throw new Error('이미지 백업 무결성 검증에 실패했습니다.');
  return data;
 }
 // Brings back the records at once. The photos follow after the screen has been
 // loaded again (see fetchPhotos), so a long download can be interrupted.
 async function restore(automatic=false){
  if(busy||!ownerId)return;
  const uid=ownerId;busy=true;controls();muted=true;
  try{
   await globalThis.WordvilleStudy?.ready;
   const server=await readRemote(uid);
   if(!server)throw new Error('클라우드 백업이 없습니다. 기록이 있는 앱에서 먼저 백업하세요.');
   const device=await describe(uid),local=device.snapshot;
   if(hasRecords(local)){
    if(automatic)return;
    if(!confirm('현재 기기에 저장된 노트·이미지·학습 기록이 서버 백업 기록으로 바뀔 수 있습니다. 먼저 중요한 기록을 별도로 보관하세요. 서버 백업을 복원하시겠습니까?'))return;
   }
   if(server.learning[LEARNING]&&!validateLearning(server.learning[LEARNING]))throw new Error('서버 학습 기록이 올바르지 않습니다.');
   ensureOwner(uid);
   identify(device,server);
   const here=new Set(device.doc.photoIds),absent=new Set(manifestKeys(server).filter(key=>!here.has(key))).size;
   await keepSafetyCopy(local);
   // From here until the reload the page still shows the old records and must not save them.
   globalThis.WordvilleRestoring=true;
   const notesDb=await openDb('wordville-thought-notes-v1',2);
   try{
    await writeStore(notesDb,'entries',server.entries);
    await writeStore(notesDb,'status-history',M.missingEvents(cleanEvents(local.events),cleanEvents(server.events)));
   }finally{notesDb.close();}
   for(const k of VISIBLE_FIELDS)if(typeof server.learning[k]==='string'&&server.learning[k]){
    localStorage.setItem(k,server.learning[k]);
   }
   try{
    if(server.learning[WORD_TAB])globalThis.WordvilleSettings?.saveWordView(server.learning[WORD_TAB]);
   }catch{}
   remote=server;remoteVersion=server.savedAt;dirty=false;missing=absent;
   // Only photos that are really here: one still to come is not a deleted one.
   await writeState('account:'+uid,{savedAt:server.savedAt,missing,joined:!missing,doc:{...cleanRecords(server),photoIds:device.doc.photoIds}});
   localStorage.setItem(markerKey(uid),server.savedAt);
   setDirtyFlag(uid,false);
   say('복원 완료 · 앱 화면을 새로 불러옵니다.'+(missing?' 사진 '+number(missing)+'장은 이어서 내려받습니다.':''));
   reload();
  }catch(error){
   say('복원 실패 · '+error.message);
   if(globalThis.WordvilleRestoring)reload();
  }
  finally{muted=false;busy=false;controls();}
 }
 // Files that no backup uses any more: left by interrupted backups of earlier
 // versions, by deleted photos, and by full-size photos replaced with a copy.
 const megabytes=files=>number(Math.max(1,Math.round(files.reduce((sum,file)=>sum+file.size,0)/1048576)))+'MB';
 async function storedFiles(uid){
  const found=[];
  for(const folder of ['album','legacy'])for(let offset=0;;){
   ensureOwner(uid);
   const {data,error}=await storage().list(uid+'/photos/'+folder,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});
   if(error||!Array.isArray(data))throw new Error('서버의 파일 목록을 읽지 못했습니다.');
   for(const file of data)if(file?.id&&/^[0-9a-f]{64}\.(png|jpg|webp|gif)$/.test(file.name))
    found.push({path:uid+'/photos/'+folder+'/'+file.name,size:Number(file.metadata?.size)||0,at:Date.parse(file.updated_at||file.created_at)});
   if(data.length<1000)break;
   offset+=data.length;
  }
  return found;
 }
 async function tidy(){
  if(busy||!ownerId)return;
  const uid=ownerId;busy=true;controls();
  try{
   say('서버에 남은 예전 사진 파일을 찾는 중…');
   const files=await storedFiles(uid);
   // Another device may be uploading right now, so recent files are left alone.
   const unused=async()=>{
    const doc=await readRemote(uid);
    if(!doc)throw new Error('서버 백업이 없습니다.');
    const used=new Set([...doc.photos,...doc.legacyImages].map(x=>x.file));
    return files.filter(file=>!used.has(file.path)&&Date.now()-file.at>86400000);
   };
   const old=await unused();
   if(!old.length){say('서버에 정리할 예전 사진 파일이 없습니다. 하루가 지나지 않은 파일은 남겨 둡니다.');return;}
   if(!confirm('서버에 지금 백업에 쓰이지 않는 예전 사진 파일 '+number(old.length)+'개(약 '+megabytes(old)+')가 남아 있습니다. 백업된 사진과 이 기기의 사진은 그대로 두고 이 파일들만 서버에서 지웁니다. 지운 파일은 되돌릴 수 없습니다. 지울까요?')){say('서버 파일을 지우지 않았습니다.');return;}
   const list=await unused();let removed=0;
   for(let i=0;i<list.length;i+=100){
    ensureOwner(uid);
    const {data,error}=await storage().remove(list.slice(i,i+100).map(file=>file.path));
    if(error)throw new Error('서버 파일을 지우지 못했습니다: '+error.message);
    removed+=data?.length||0;
    say('서버의 예전 사진 파일을 지우는 중 · '+number(removed)+'/'+number(list.length)+'개');
   }
   if(removed<list.length)throw new Error('서버가 예전 사진 파일 '+number(list.length-removed)+'개의 삭제를 허용하지 않았습니다.');
   say('서버의 예전 사진 파일 '+number(removed)+'개(약 '+megabytes(list)+')를 지웠습니다.');
  }catch(error){say('서버 정리 중단 · '+error.message);}
  finally{busy=false;controls();}
 }
 async function exportFile(){
  if(busy)return;
  busy=true;controls();
  try{
   await globalThis.WordvilleStudy?.ready;
   const local=await deviceSnapshot();
   const photos=[];
   for(const item of local.photos){
    if(!validImage(item.blob))continue;
    photos.push({
     id:item.id,ownerId:item.ownerId||'',wordId:item.wordId,word:item.word,meaning:item.meaning,
     savedAt:item.savedAt,source:item.source,sourceUrl:item.sourceUrl,license:item.license,author:item.author,
     original:item.original,type:item.blob.type,dataUrl:await blobToDataUrl(item.blob)
    });
   }
   const legacyImages=[];
   for(const item of local.legacyImages){
    if(!validImage(item.blob))continue;
    legacyImages.push({key:item.key,type:item.blob.type,dataUrl:await blobToDataUrl(item.blob)});
   }
   const doc={
    schema:1,exportedAt:new Date().toISOString(),
    learning:local.learning,entries:local.entries,events:local.events,photos,legacyImages
   };
   const blob=new Blob([JSON.stringify(doc)],{type:'application/json'});
   const url=URL.createObjectURL(blob);
   const a=document.createElement('a');
   a.href=url;
   a.download='wordville-backup-'+new Date().toISOString().slice(0,10)+'.json';
   document.body.appendChild(a);
   a.click();
   a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),10000);
   say('파일 내보내기 완료 · 노트 '+local.entries.length+'건 · 이미지 '+(photos.length+legacyImages.length)+'장');
  }catch(error){say('파일 내보내기 실패 · '+error.message);}
  finally{busy=false;controls();}
 }
 async function importFile(file){
  if(busy||!file)return;
  busy=true;controls();muted=true;
  try{
   await globalThis.WordvilleStudy?.ready;
   const doc=JSON.parse(await file.text());
   if(!doc||doc.schema!==1||!doc.learning||!Array.isArray(doc.entries)||!Array.isArray(doc.events))
    throw new Error('올바른 Wordville 백업 파일이 아닙니다.');
   if(doc.learning[LEARNING]&&!validateLearning(doc.learning[LEARNING]))
    throw new Error('백업 파일의 학습 기록 형식이 올바르지 않습니다.');
   const local=await deviceSnapshot();
   if(hasRecords(local)&&!confirm('현재 기기에 저장된 노트·이미지·학습 기록을 선택한 백업 파일의 기록으로 덮어쓸까요?'))return;
   const photoItems=(doc.photos||[]).map(item=>({
    id:item.id,ownerId:ownerId||item.ownerId||'',wordId:item.wordId,word:item.word,meaning:item.meaning,
    savedAt:item.savedAt,source:item.source,sourceUrl:item.sourceUrl,license:item.license,author:item.author,
    ...(isHash(item.original)?{original:item.original}:{}),blob:dataUrlToBlob(item.dataUrl,item.type)
   }));
   const oldItems=(doc.legacyImages||[]).map(item=>({
    key:item.key,blob:dataUrlToBlob(item.dataUrl,item.type)
   }));
   const notesDb=await openDb('wordville-thought-notes-v1',2);
   const albumDb=await openDb('wordville-memory-album-v1',1);
   const memoryDb=await openDb('wordville-memory',1);
   try{
    await writeStore(notesDb,'entries',doc.entries);
    await writeStore(notesDb,'status-history',doc.events);
    await writeStore(albumDb,'photos',photoItems);
    await writeStore(memoryDb,'images',oldItems);
   }finally{notesDb.close();albumDb.close();memoryDb.close();}
   for(const k of VISIBLE_FIELDS)if(typeof doc.learning[k]==='string'&&doc.learning[k]){
    localStorage.setItem(k,doc.learning[k]);
   }
   try{
    if(doc.learning[WORD_TAB])globalThis.WordvilleSettings?.saveWordView(doc.learning[WORD_TAB]);
   }catch{}
   if(ownerId)setDirtyFlag(ownerId,true);
   say('파일 복원 완료 · 앱 화면을 새로 불러옵니다.');
   reload();
  }catch(error){say('파일 불러오기 실패 · '+error.message);}
  finally{muted=false;busy=false;controls();}
 }
 function retry(delay,apply=false){
  if(timer)clearTimeout(timer);
  timer=setTimeout(()=>{timer=null;backup(false,{apply});},delay);
 }
 function schedule(){
  if(muted)return;
  revision++;
  if(!ownerId)return;
  dirty=true;
  setDirtyFlag(ownerId,true);
  retry(12000);
 }
 async function syncOnResume(){
  if(!ownerId||!initialized||busy)return;
  const uid=ownerId;
  try{
   const server=await readRemote(uid);
   if(ownerId!==uid||busy)return;
   // Another device has backed up since: combine both sides.
   if(server&&server.savedAt!==remoteVersion||dirty)await backup(false);
  }catch{}
 }
 async function identity(uid){
  if(uid&&uid===ownerId&&initialized)return;
  initialized=!!uid;
  const token=++sessionToken;
  if(timer)clearTimeout(timer);timer=null;
  ownerId=uid||'';remote=null;remoteVersion='';dirty=false;missing=0;controls();present();
  if(!ownerId)return;
  const requested=ownerId;
  try{
   await globalThis.WordvilleStudy?.ready;
   const server=await readRemote(requested),saved=await readState('account:'+requested);
   if(token!==sessionToken||ownerId!==requested)return;
   remote=server;remoteVersion=server?.savedAt||'';missing=saved?.missing||0;present();
   const local=await deviceSnapshot();
   if(token!==sessionToken||ownerId!==requested)return;
   dirty=dirty||getLocal(dirtyKey(requested))==='1';
   // Right after a restore only the photos are still to come.
   if(server&&!hasRecords(local)&&!(missing&&saved.savedAt===server.savedAt)){
    say('서버 백업을 발견했습니다. 비어 있는 기기에 기존 기록을 복원합니다.');
    await restore(true);
   }else if(server&&(dirty||missing||saved&&!saved.joined||getLocal(markerKey(requested))!==server.savedAt)){
    say('이 기기의 기록과 계정의 기록을 합치는 중입니다…');
    await backup(false,{apply:true});
   }else if(server)say('클라우드 백업과 연결됐습니다. 기록 변경 시 자동 백업을 시도합니다.');
   else if(hasRecords(local)){dirty=true;await backup(false);}
   else say('서버와 기기에 아직 저장된 기록이 없습니다.');
  }catch(error){if(token===sessionToken)say('백업 상태 확인 오류: '+error.message);}
 }
 for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>{touched=true;},{capture:true,passive:true});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
   if(dirty&&ownerId&&!busy){
    if(timer){clearTimeout(timer);timer=null;}
    backup(false);
   }
  }else{
   touched=false;
   syncOnResume();
  }
 });
 exportButton?.addEventListener('click',exportFile);
 importButton?.addEventListener('click',()=>importInput?.click());
 importInput?.addEventListener('change',async()=>{
  const file=importInput.files?.[0];
  importInput.value='';
  if(file)await importFile(file);
 });
 window.addEventListener('online',()=>{if(dirty)backup(false);});
 backupButton.addEventListener('click',()=>{dirty=true;backup(true);});
 restoreButton.addEventListener('click',()=>restore(false));
 tidyButton?.addEventListener('click',tidy);
 for(const type of ['wordville-record-changed','wordville-language-changed','wordville-board-notices-changed'])document.addEventListener(type,schedule);
 document.addEventListener('wordville-auth',event=>identity(event.detail?.id||''));
 client?.auth.getSession().then(({data})=>identity(data.session?.user?.id||'')).catch(()=>identity(''));
 globalThis.WordvilleBackup={backup,restore,tidy,exportFile,importFile,deviceSnapshot,hasRecords,schedule,
  // Used by record-sync.js, which keeps the same records for signed-out devices.
  device:{readState,writeState,deviceId,signed,agreedRecords,cleanRecords,cleanEntries,cleanEvents,applyRecords,fieldsNow,calm,mayReload,reload,
   get revision(){return revision;},get busy(){return busy;},set muted(value){muted=value;}}};
})();
