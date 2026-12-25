/* Durable Wordville backup across app uninstall/reinstall.
 * Logged-in owner-only Supabase Storage. Legacy IndexedDB/localStorage is never
 * dropped or restructured by backup. Cloud snapshot published LAST.
 * When another device has backed up in the meantime, both sides are combined
 * (record-merge-model.js) instead of refusing or overwriting.
 */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const BUCKET='wordville-backups', MANIFEST='snapshot.json';
 const LEARNING='wordville.rebuilt.v1',WORD_TAB='wordville.word-tab.view.v1';
 const VISIBLE_FIELDS=['wordville.rebuilt.v1','wordville.word-tab.view.v1','wordville.last-learning-tab.v1','wordville:resident-schedules:v1','wordville.sentences.v1','wordville.resident-social.v1','wordville.board.pins.v1','wordville.solo-learning.v1','wordville_room_v1','wordville.canvas.queue.v1','wordville.ui-language.v1','wordville.combine-days.v1'];
 const MAX_IMAGE=5*1024*1024;
 const ALLOWED=new Set(['image/png','image/jpeg','image/webp','image/gif']);
 const client=globalThis.WordvilleCloud,M=globalThis.WordvilleRecordMerge,N=globalThis.WordvilleNoteModel;
 const STATE_DB='wordville-record-sync-v1',EMPTY=Object.freeze({learning:{},entries:[],events:[],deleted:{}});
 let ownerId='',busy=false,initialized=false,remote=null,remoteVersion='',timer=null,revision=0,muted=false,sessionToken=0,dirty=false,touched=false,missing=0;
 const message=$('wv-backup-message'),status=$('wv-backup-state'),backupButton=$('wv-backup-now'),restoreButton=$('wv-restore-now'),exportButton=$('wv-export-file'),importButton=$('wv-import-file'),importInput=$('wv-import-input');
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
  return learning||!!s.entries.length||!!s.events.length||!!s.photos.length||!!s.legacyImages.length||!!s.learning['wordville.sentences.v1']?.length||M.usedSocial(s.learning['wordville.resident-social.v1']);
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
  if(saved?.applying&&saved.applying.id===getLocal(APPLIED))return saved.applying;
  if(saved?.sent&&remoteDoc?.pushes?.[id]?.id===saved.sent.id)return saved.sent.doc;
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
 const legacyWord=key=>String(key).slice(String(key).indexOf('/')+1);
 const photoKey=(wordId,checksum)=>wordId+'#'+checksum;
 async function mediaPath(uid,section,name,blob){
  const nameHash=await sha256(new TextEncoder().encode(section+':'+name));
  // All keys consist of owner-owned app data; hex path cannot traverse storage directories.
  const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[blob.type];
  return uid+'/photos/'+section+'/'+nameHash+'.'+ext;
 }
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
  if(!data||data.size>MAX_IMAGE)throw new Error('서버 백업 파일이 올바르지 않습니다.');
  const doc=JSON.parse(await data.text());
  if(doc.schema!==1||doc.ownerId!==uid||!Array.isArray(doc.photos)||!Array.isArray(doc.legacyImages)||!Array.isArray(doc.entries)||!Array.isArray(doc.events)||!doc.learning||!safeISO(doc.savedAt))
   throw new Error('서버 백업 형식이 올바르지 않습니다.');
  return doc;
 }
 function readOnlySummary(doc){return doc?'서버 백업: '+new Date(doc.savedAt).toLocaleString('ko-KR')+' · 노트 '+doc.entries.length+'건 · 이미지 '+(doc.photos.length+doc.legacyImages.length)+'장'+(missing?' · 이 기기에 아직 없는 이미지 '+missing+'장':''):'서버 백업 없음';}
 function present(){status.textContent=ownerId?readOnlySummary(remote):'로그인하면 백업 및 복원을 사용할 수 있습니다.';}
 function controls(){
  backupButton.disabled=restoreButton.disabled=busy||!ownerId;
  if(exportButton)exportButton.disabled=busy;
  if(importButton)importButton.disabled=busy;
 }
 async function upload(uid,blob,target,ctype,upsert=true){
  ensureOwner(uid);
  const {error}=await storage().upload(target,blob,{upsert,contentType:ctype,cacheControl:ctype==='application/json'?'0':'60'});
  if(error)throw new Error('서버 저장 실패: '+error.message);
 }
 // This device's records plus the checksum of every photo that can be backed up.
 async function describe(uid){
  const snapshot=await deviceSnapshot(),photos=[],legacyImages=[];
  let skipped=0;
  const add=async(target,section,item,id,wordId)=>{
   ensureOwner(uid);
   // One damaged photo must not stop everything else from being saved.
   if(!validImage(item.blob)){skipped++;return;}
   const checksum=await sha256(await item.blob.arrayBuffer());
   target.push({section,item,id,wordId,checksum,key:photoKey(wordId,checksum),blob:item.blob,savedAt:item.savedAt});
  };
  for(const item of snapshot.photos)await add(photos,'album',item,item.id,item.wordId);
  for(const item of snapshot.legacyImages)await add(legacyImages,'legacy',item,item.key,legacyWord(item.key));
  const doc={learning:snapshot.learning,entries:cleanEntries(snapshot.entries),events:cleanEvents(snapshot.events),
   photoIds:[...new Set([...photos,...legacyImages].map(x=>x.key))]};
  return {snapshot,doc,photos,legacyImages,skipped};
 }
 const manifestKey=(entry,legacy)=>typeof entry.checksum==='string'?photoKey(legacy?legacyWord(entry.id):entry.wordId,entry.checksum):'';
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
  const onDevice=new Set(device.doc.photoIds),ids=new Set([...device.photos,...device.legacyImages].map(x=>x.id));
  const serverOnly=(list,legacy)=>(list||[]).filter(entry=>{
   const key=manifestKey(entry,legacy);
   return key?!onDevice.has(key)&&alive(key,entry.savedAt):!ids.has(entry.id);
  }).map(entry=>ids.has(entry.id)?{...entry,id:'photo:merged:'+(legacy?legacyWord(entry.id):entry.wordId)+':'+entry.checksum.slice(0,16),
   ...(legacy?{wordId:legacyWord(entry.id),savedAt:null}:{}),moved:true}:entry);
  const extraLegacy=serverOnly(latest?.legacyImages,true);
  return {merged,remoteDoc,
   photos:device.photos.filter(x=>alive(x.key,x.savedAt)),legacyImages:device.legacyImages.filter(x=>alive(x.key,null)),
   drop:device.photos.filter(x=>!alive(x.key,x.savedAt)).map(x=>x.id),
   extraPhotos:[...serverOnly(latest?.photos,false),...extraLegacy.filter(x=>x.moved)],extraLegacy:extraLegacy.filter(x=>!x.moved)};
 }
 async function uploadPhotos(uid,list,previous){
  const entries=[];let uploaded=0;
  for(const {section,item,id,checksum,blob} of list){
   ensureOwner(uid);
   let file=previous.find(v=>v.id===id&&v.checksum===checksum&&v.type===blob.type&&v.size===blob.size)?.file;
   if(!file){
    file=await mediaPath(uid,section,id,blob);
    // Never replace a file that another device's photo still points to.
    if(previous.some(v=>v.file===file))file=await mediaPath(uid,section,id+':'+checksum,blob);
    await upload(uid,blob,file,blob.type);uploaded++;
   }
   entries.push({id,file,size:blob.size,type:blob.type,checksum,lastModified:Number(blob.lastModified||0),
    ...(section==='album'?{
     ownerId:item.ownerId||'',wordId:item.wordId,word:item.word,meaning:item.meaning,savedAt:item.savedAt,
     source:item.source,sourceUrl:item.sourceUrl,license:item.license,author:item.author
    }:{})});
  }
  return {entries,uploaded};
 }
 // Photos that only the server has. One that cannot be read is left for later.
 async function fetchPhotos(uid,entries){
  const found=[];
  for(const entry of entries){
   try{
    const wordId=entry.wordId||legacyWord(entry.id),word=globalThis.WordvilleWords?.find(w=>Wordville.wordIds(w).includes(wordId));
    const id=entry.wordId?entry.id:'photo:merged:'+wordId+':'+String(entry.checksum||'').slice(0,16);
    found.push({entry,photo:{id,ownerId:uid,wordId,word:entry.word||word?.word||wordId,meaning:entry.meaning||word?.meaning||'',savedAt:entry.savedAt||null,
     blob:await downloadImage(uid,entry),source:entry.source||'기존 저장 이미지',sourceUrl:entry.sourceUrl||'',license:entry.license||'',author:entry.author||''}});
   }catch{ensureOwner(uid);}
  }
  return found;
 }
 async function backup(manual=false,{apply=false}={}){
  if(busy||!ownerId)return;
  const uid=ownerId;
  busy=true;controls();
  const startingRevision=revision,startingFields=fieldsNow();
  let failed=false,interrupted=false;
  try{
   await globalThis.WordvilleStudy?.ready;
   const device=await describe(uid),saved=await readState('account:'+uid),id=await deviceId();
   let latest,plan,result=null,state=saved||{};
   for(let attempt=0;!result;attempt++){
    if(attempt>4)throw new Error('다른 기기가 동시에 백업하고 있습니다. 잠시 뒤 다시 시도합니다.');
    latest=await readRemote(uid);
    if(!manual&&!latest&&!hasRecords(device.snapshot))return;
    // Before this version only the time of the last backup was remembered.
    const base=agreedRecords(saved,latest,id)||(latest&&latest.savedAt===getLocal(markerKey(uid))?{...cleanRecords(latest),
     photoIds:[...latest.photos.map(x=>manifestKey(x,false)),...latest.legacyImages.map(x=>manifestKey(x,true))].filter(Boolean)}:
     hasRecords(device.snapshot)?null:device.doc);
    plan=combine(device,latest,base);
    const album=await uploadPhotos(uid,plan.photos,latest?.photos||[]);
    const legacy=await uploadPhotos(uid,plan.legacyImages,latest?.legacyImages||[]);
    const strip=({moved,...entry})=>entry;
    const photos=[...album.entries,...plan.extraPhotos.map(strip)],legacyImages=[...legacy.entries,...plan.extraLegacy.map(strip)];
    // By content: the same photo can have a different id on each device.
    const contents=(album,legacy)=>[...new Set([...album.map(x=>manifestKey(x,false)||x.id),...legacy.map(x=>manifestKey(x,true)||x.id)])].sort().join('\n');
    const changed=!latest||M.difference(plan.merged,plan.remoteDoc)!=='none'||!M.same(plan.merged.deleted,plan.remoteDoc.deleted)||
     contents(photos,legacyImages)!==contents(latest.photos,latest.legacyImages);
    if(!changed&&!manual){result=latest;break;}
    ensureOwner(uid);
    const number=crypto.randomUUID();
    const doc=signed({schema:1,ownerId:uid,savedAt:new Date().toISOString(),learning:plan.merged.learning,entries:plan.merged.entries,
     events:plan.merged.events,photos,legacyImages,deleted:plan.merged.deleted},latest,id,number);
    const blob=new Blob([JSON.stringify(doc)],{type:'application/json'});
    if(blob.size>MAX_IMAGE)throw new Error('노트 백업 크기가 5MB를 초과했습니다. 서버 백업을 덮어쓰지 않았습니다.');
    // Another device may have published while the images were uploading.
    if((album.uploaded||legacy.uploaded)&&(await readRemote(uid))?.savedAt!==latest?.savedAt)continue;
    state={...state,sent:{id:number,doc:{...device.doc,deleted:plan.merged.deleted}}};
    await writeState('account:'+uid,state);
    // Publish the new snapshot only after every image has been safely uploaded.
    await upload(uid,blob,path(uid),'application/json');
    result=doc;
   }
   remote=result;remoteVersion=result.savedAt;dirty=revision!==startingRevision;
   const incoming=M.difference(device.doc,plan.merged)==='records',wanted=[...plan.extraPhotos,...plan.extraLegacy];
   // Once the account's records have been taken over here ("joined"), the
   // shared records bring other devices' changes to this one.
   const viaShared=!!saved?.joined&&!!globalThis.WordvilleRecordSync?.active;
   let agreed={...device.doc,deleted:plan.merged.deleted},reloading=false;
   missing=viaShared?0:wanted.length;
   const needed=incoming||wanted.length>0||plan.drop.length>0;
   if(needed&&!viaShared&&(apply||manual||calm())&&!document.querySelector('dialog[open]')){
    const found=await fetchPhotos(uid,wanted);
    // Something was recorded while this was running: start over with it included.
    interrupted=revision!==startingRevision||fieldsNow()!==startingFields;
    if((incoming||found.length||plan.drop.length)&&!interrupted&&ownerId===uid&&!globalThis.WordvilleRestoring&&(manual||mayReload())){
     muted=true;
     const applying=crypto.randomUUID();
     await writeState('account:'+uid,{...state,applying:{...plan.merged,id:applying,photoIds:device.doc.photoIds}});
     interrupted=!await applyRecords(plan.merged,device.doc,{id:applying,fields:startingFields,photos:found.map(x=>x.photo),dropPhotos:plan.drop});
     if(!interrupted){
      const kept=device.photos.filter(x=>!plan.drop.includes(x.id)).concat(device.legacyImages).map(x=>x.key);
      agreed={...plan.merged,photoIds:[...new Set([...kept,...found.map(x=>manifestKey(x.entry,!x.entry.wordId)).filter(Boolean)])]};
      missing=wanted.length-found.length;reloading=true;
     }
    }
   }
   await writeState('account:'+uid,{savedAt:result.savedAt,doc:agreed,missing,joined:!!saved?.joined||!needed||reloading});
   try{localStorage.setItem(markerKey(uid),result.savedAt);}catch{}
   setDirtyFlag(uid,dirty);
   present();
   const waiting=!reloading&&!viaShared&&(incoming||missing>0);
   say('클라우드 백업 완료 · '+new Date(result.savedAt).toLocaleString('ko-KR')+' · 노트 '+result.entries.length+'건 · 이미지 '+(result.photos.length+result.legacyImages.length)+'장'+
    (device.skipped?' · 형식이나 크기가 맞지 않는 이미지 '+device.skipped+'장은 제외했습니다':'')+
    (reloading?' · 다른 기기의 기록을 합쳐 화면을 새로 불러옵니다.':waiting?' · 다른 기기의 새 기록은 앱을 다시 열 때 화면에 반영됩니다.':''));
   if(reloading)reload();
  }catch(error){
   failed=true;say('백업 실패 · '+error.message);
   // Already written: opening again finishes it ("applying").
   if(globalThis.WordvilleRestoring)reload();
  }
  finally{
   muted=false;busy=false;controls();
   if(ownerId===uid&&!globalThis.WordvilleRestoring){
    if(interrupted)retry(1500,apply);
    else if(dirty&&(failed||revision!==startingRevision))retry(failed?60000:12000,apply);
   }
  }
 }
 async function downloadImage(uid,entry){
  const expected=uid+'/photos/';
  if(!entry.file.startsWith(expected)||entry.file.includes('..'))throw new Error('허용되지 않은 이미지 백업 경로입니다.');
  const {data,error}=await storage().download(entry.file);
  if(error)throw new Error('이미지 복원 실패: '+error.message);
  if(!validImage(data)||data.size!==entry.size||data.type!==entry.type)throw new Error('이미지 백업 파일이 손상되었거나 일치하지 않습니다.');
  if(typeof entry.checksum==='string'){
   const digest=await crypto.subtle.digest('SHA-256',await data.arrayBuffer());
   const checksum=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
   if(checksum!==entry.checksum)throw new Error('이미지 백업 무결성 검증에 실패했습니다.');
  }
  return data;
 }
 async function restore(automatic=false){
  if(busy||!ownerId)return;
  const uid=ownerId;busy=true;controls();muted=true;
  try{
   await globalThis.WordvilleStudy?.ready;
   const server=await readRemote(uid);
   if(!server)throw new Error('클라우드 백업이 없습니다. 기록이 있는 앱에서 먼저 백업하세요.');
   const local=await deviceSnapshot();
   if(hasRecords(local)){
    if(automatic)return;
    if(!confirm('현재 기기에 저장된 노트·이미지·학습 기록이 서버 백업 기록으로 바뀔 수 있습니다. 먼저 중요한 기록을 별도로 보관하세요. 서버 백업을 복원하시겠습니까?'))return;
   }
   if(server.learning[LEARNING]&&!validateLearning(server.learning[LEARNING]))throw new Error('서버 학습 기록이 올바르지 않습니다.');
   // Download and validate every image before making any changes to local
   // records. An unreadable one is reported and stays on the server.
   const read=async list=>{
    const found=[];
    for(const entry of list){
     ensureOwner(uid);
     try{found.push({entry,blob:await downloadImage(uid,entry)});}
     catch(error){if(!navigator.onLine)throw error;unread++;}
    }
    return found;
   };
   let unread=0;
   const album=await read(server.photos),legacy=await read(server.legacyImages);
   if(unread&&!album.length&&!legacy.length)throw new Error('서버 이미지를 하나도 읽지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.');
   ensureOwner(uid);
   await keepSafetyCopy(local);
   const notesDb=await openDb('wordville-thought-notes-v1',2);
   const albumDb=await openDb('wordville-memory-album-v1',1);
   const memoryDb=await openDb('wordville-memory',1);
   try{
    const photoItems=album.map(({entry,blob})=>({...entry,ownerId:uid,blob}));
    const oldItems=legacy.map(({entry,blob})=>{
     let key=entry.id;
     // Old guest photos become available to the authenticated owner on the new install.
     if(!key.includes('/'))key=uid+'/'+key;
     return {key,blob};
    });
    await writeStore(notesDb,'entries',server.entries);
    await writeStore(notesDb,'status-history',server.events);
    await writeStore(albumDb,'photos',photoItems);
    await writeStore(memoryDb,'images',oldItems);
   }finally{notesDb.close();albumDb.close();memoryDb.close();}
   for(const k of VISIBLE_FIELDS)if(typeof server.learning[k]==='string'&&server.learning[k]){
    localStorage.setItem(k,server.learning[k]);
   }
   try{
    if(server.learning[WORD_TAB])globalThis.WordvilleSettings?.saveWordView(server.learning[WORD_TAB]);
   }catch{}
   remote=server;remoteVersion=server.savedAt;dirty=false;missing=unread;
   await writeState('account:'+uid,{savedAt:server.savedAt,missing,joined:true,doc:{...cleanRecords(server),
    photoIds:[...album.map(x=>manifestKey(x.entry,false)),...legacy.map(x=>manifestKey(x.entry,true))].filter(Boolean)}});
   localStorage.setItem(markerKey(uid),server.savedAt);
   setDirtyFlag(uid,false);
   say('복원 완료 · 앱 화면을 새로 불러옵니다.');
   reload();
  }catch(error){say('복원 실패 · '+error.message);}
  finally{muted=false;busy=false;controls();}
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
     type:item.blob.type,dataUrl:await blobToDataUrl(item.blob)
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
    blob:dataUrlToBlob(item.dataUrl,item.type)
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
   if(server&&!hasRecords(local)){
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
 for(const type of ['wordville-record-changed','wordville-language-changed','wordville-board-notices-changed'])document.addEventListener(type,schedule);
 document.addEventListener('wordville-auth',event=>identity(event.detail?.id||''));
 client?.auth.getSession().then(({data})=>identity(data.session?.user?.id||'')).catch(()=>identity(''));
 globalThis.WordvilleBackup={backup,restore,exportFile,importFile,deviceSnapshot,hasRecords,schedule,
  // Used by record-sync.js, which keeps the same records for signed-out devices.
  device:{readState,writeState,deviceId,signed,agreedRecords,cleanRecords,cleanEntries,cleanEvents,applyRecords,fieldsNow,calm,mayReload,reload,
   get revision(){return revision;},get busy(){return busy;},set muted(value){muted=value;}}};
})();
