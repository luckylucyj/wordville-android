/* Durable Wordville backup across app uninstall/reinstall.
 * Logged-in owner-only Supabase Storage. Legacy IndexedDB/localStorage is never
 * dropped or restructured by backup. Cloud snapshot published LAST.
 */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const BUCKET='wordville-backups', MANIFEST='snapshot.json';
 const LEARNING='wordville.rebuilt.v1',WORD_TAB='wordville.word-tab.view.v1';
 const VISIBLE_FIELDS=['wordville.rebuilt.v1','wordville.word-tab.view.v1','wordville.last-learning-tab.v1','wordville:resident-schedules:v1','wordville.sentences.v1','wordville.resident-social.v1','wordville.board.pins.v1','wordville.solo-learning.v1','wordville_room_v1','wordville.canvas.queue.v1'];
 const MAX_IMAGE=5*1024*1024;
 const ALLOWED=new Set(['image/png','image/jpeg','image/webp','image/gif']);
 const client=globalThis.WordvilleCloud;
 let ownerId='',busy=false,initialized=false,remote=null,remoteVersion='',timer=null,revision=0,muted=false,sessionToken=0,dirty=false,conflict=false;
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
    for(const [store,option] of (name==='wordville-memory'?[['images',undefined]]:name==='wordville-memory-album-v1'?[['photos',{keyPath:'id'}]]:[['entries',{keyPath:'key'}],['status-history',{keyPath:'id',autoIncrement:true}]])){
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
 async function deviceSnapshot(){
  const learning={};
  for(const k of VISIBLE_FIELDS)learning[k]=getLocal(k);
  // Last view is stored in both WebView and Android native preferences.
  try{if(!learning[WORD_TAB])learning[WORD_TAB]=globalThis.WordvilleSettings?.getWordView()||'';}catch{}
  const notesDb=await openDb('wordville-thought-notes-v1',2);
  const memoryDb=await openDb('wordville-memory',1);
  const albumDb=await openDb('wordville-memory-album-v1',1);
  try{
   const [entries,events,legacyKeys,allPhotos]=await Promise.all([
    readStore(notesDb,'entries'),readStore(notesDb,'status-history'),readStore(memoryDb,'images','getAllKeys'),readStore(albumDb,'photos')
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
  return learning||!!s.entries.length||!!s.events.length||!!s.photos.length||!!s.legacyImages.length||!!s.learning['wordville.sentences.v1']?.length||!!s.learning['wordville.resident-social.v1']?.length;
 }
 async function mediaPath(uid,section,name,blob){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(section+':'+name));
  const nameHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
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
  const {data,error}=await storage().download(path(uid));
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
 function readOnlySummary(doc){return doc?'서버 백업: '+new Date(doc.savedAt).toLocaleString('ko-KR')+' · 노트 '+doc.entries.length+'건 · 이미지 '+(doc.photos.length+doc.legacyImages.length)+'장':'서버 백업 없음';}
 function present(){status.textContent=ownerId?readOnlySummary(remote):'로그인하면 백업 및 복원을 사용할 수 있습니다.';}
 function controls(){
  backupButton.disabled=restoreButton.disabled=busy||!ownerId;
  if(exportButton)exportButton.disabled=busy;
  if(importButton)importButton.disabled=busy;
 }
 async function upload(uid,blob,target,ctype,upsert=true){
  ensureOwner(uid);
  const {error}=await storage().upload(target,blob,{upsert,contentType:ctype,cacheControl:'60'});
  if(error)throw new Error('서버 저장 실패: '+error.message);
 }
 // Auto backup never overwrites a snapshot created by another device.
 async function backup(manual=false){
  if(busy||!ownerId)return;
  const uid=ownerId;
  busy=true;controls();
  const startingRevision=revision;
  try{
   await globalThis.WordvilleStudy?.ready;
   const local=await deviceSnapshot();
   if(!manual&&!hasRecords(local))return;
   const latest=await readRemote(uid);
   // New install, or another device wrote to cloud since this session last read.
   if(latest&&latest.savedAt!==remoteVersion){
    remote=latest;present();
    throw new Error('다른 기기 또는 이전 설치의 백업이 있습니다. 자동 덮어쓰기를 중단했습니다. 먼저 복원 상태를 확인하세요.');
   }
   if(manual&&latest&&latest.savedAt!==remoteVersion){
    throw new Error('서버 백업이 갱신되었습니다. 기록을 확인한 뒤 다시 백업하세요.');
   }
   if(conflict&&!manual){
    say('기기 기록과 서버 백업이 다릅니다. 덮어쓰지 않았습니다. 복원 또는 지금 전체 백업에서 선택하세요.');
    return;
   }
   if(conflict&&manual&&!confirm('이 기기 전체 기록으로 이전 서버 백업을 교체할까요? 서버에만 있던 기록이 사라질 수 있습니다.'))return;
   if(!manual&&!dirty&&latest)return;
   const images=[];
   const convert=async(section,values,select)=>{
    for(const item of values){
     ensureOwner(uid);
     const id=select(item),blob=item.blob;
     if(!validImage(blob))throw new Error('이미지의 형식이나 크기가 맞지 않습니다: '+id);
     const file=await mediaPath(uid,section,id,blob);
     const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
     const checksum=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
     const previous=(section==='album'?latest?.photos:latest?.legacyImages)?.find(v=>v.id===id);
     if(!previous||previous.size!==blob.size||previous.type!==blob.type||previous.checksum!==checksum)
      await upload(uid,blob,file,blob.type);
     images.push({id,file,size:blob.size,type:blob.type,checksum,lastModified:Number(blob.lastModified||0),
      ...(section==='album'?{
       ownerId:item.ownerId||'',wordId:item.wordId,word:item.word,meaning:item.meaning,savedAt:item.savedAt,
       source:item.source,sourceUrl:item.sourceUrl,license:item.license,author:item.author
      }:{})});
    }
    return images.splice(0);
   };
   const photos=await convert('album',local.photos,x=>x.id);
   const legacyImages=await convert('legacy',local.legacyImages,x=>x.key);
   ensureOwner(uid);
   const savedAt=new Date().toISOString();
   const doc={schema:1,ownerId:uid,savedAt,learning:local.learning,entries:local.entries,events:local.events,photos,legacyImages};
   const blob=new Blob([JSON.stringify(doc)],{type:'application/json'});
   if(blob.size>MAX_IMAGE)throw new Error('노트 백업 크기가 5MB를 초과했습니다. 서버 백업을 덮어쓰지 않았습니다.');
   // Publish the new snapshot only after every image has been safely uploaded.
   await upload(uid,blob,path(uid),'application/json');
   remote=doc;remoteVersion=savedAt;dirty=revision!==startingRevision;conflict=false;
   localStorage.setItem(markerKey(uid),savedAt);
   setDirtyFlag(uid,dirty);
   present();
   say('클라우드 백업 완료 · '+new Date(savedAt).toLocaleString('ko-KR')+' · 노트 '+local.entries.length+'건 · 이미지 '+(photos.length+legacyImages.length)+'장');
  }catch(error){say('백업 실패 · '+error.message);}
  finally{
   busy=false;controls();
   if(dirty&&ownerId===uid&&revision!==startingRevision)schedule();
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
 async function restore(automatic=false,allowSyncedOverwrite=false){
  if(busy||!ownerId)return;
  const uid=ownerId;busy=true;controls();muted=true;
  try{
   await globalThis.WordvilleStudy?.ready;
   const server=await readRemote(uid);
   if(!server)throw new Error('클라우드 백업이 없습니다. 기록이 있는 앱에서 먼저 백업하세요.');
   const local=await deviceSnapshot();
   if(hasRecords(local)){
    if(automatic&&!allowSyncedOverwrite){
     say('이 기기에도 기록이 있습니다. 충돌을 막기 위해 자동 복원을 중단했습니다. 서버와 기기 기록을 확인한 뒤 복원 버튼을 선택하세요.');
     return;
    }
    if(!automatic&&!confirm('현재 기기에 저장된 노트·이미지·학습 기록이 서버 백업 기록으로 바뀔 수 있습니다. 먼저 중요한 기록을 별도로 보관하세요. 서버 백업을 복원하시겠습니까?'))return;
   }
   if(server.learning[LEARNING]&&!validateLearning(server.learning[LEARNING]))throw new Error('서버 학습 기록이 올바르지 않습니다.');
   // Download and validate EVERYTHING before making any changes to local records.
   const images=[];
   for(const item of [...server.photos,...server.legacyImages]){
    ensureOwner(uid);images.push(await downloadImage(uid,item));
   }
   ensureOwner(uid);
   const notesDb=await openDb('wordville-thought-notes-v1',2);
   const albumDb=await openDb('wordville-memory-album-v1',1);
   const memoryDb=await openDb('wordville-memory',1);
   try{
    const photoItems=server.photos.map((photo,i)=>({
     ...photo, id:photo.id,ownerId:uid,blob:images[i]
    }));
    const oldItems=server.legacyImages.map((image,i)=>{
     let key=image.id;
     // Old guest photos become available to the authenticated owner on the new install.
     if(!key.includes('/'))key=uid+'/'+key;
     return {key,blob:images[server.photos.length+i]};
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
   remote=server;remoteVersion=server.savedAt;dirty=false;conflict=false;
   localStorage.setItem(markerKey(uid),server.savedAt);
   setDirtyFlag(uid,false);
   say('복원 완료 · 앱 화면을 새로 불러옵니다.');
   location.reload();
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
   location.reload();
  }catch(error){say('파일 불러오기 실패 · '+error.message);}
  finally{muted=false;busy=false;controls();}
 }
 function schedule(){
  if(muted||!ownerId)return;
  dirty=true;revision++;
  setDirtyFlag(ownerId,true);
  if(timer)clearTimeout(timer);
  timer=setTimeout(()=>{timer=null;backup(false);},12000);
 }
 async function syncOnResume(){
  if(!ownerId||!initialized||busy)return;
  const uid=ownerId;
  const lastSynced=getLocal(markerKey(uid));
  const hasUnsaved=dirty||getLocal(dirtyKey(uid))==='1';
  if(!safeISO(lastSynced)||hasUnsaved)return;
  try{
   const server=await readRemote(uid);
   if(ownerId!==uid||busy||dirty||getLocal(dirtyKey(uid))==='1')return;
   remote=server;remoteVersion=server?.savedAt||'';present();
   if(server&&Date.parse(server.savedAt)>Date.parse(lastSynced)){
    say('다른 기기의 최신 백업을 발견했습니다. 자동으로 동기화합니다.');
    await restore(true,true);
   }
  }catch{}
 }
 async function identity(uid){
  if(uid&&uid===ownerId&&initialized)return;
  initialized=!!uid;
  const token=++sessionToken;
  if(timer)clearTimeout(timer);timer=null;
  ownerId=uid||'';remote=null;remoteVersion='';dirty=false;conflict=false;controls();present();
  if(!ownerId)return;
  const requested=ownerId;
  try{
   await globalThis.WordvilleStudy?.ready;
   const server=await readRemote(requested);
   if(token!==sessionToken||ownerId!==requested)return;
   remote=server;remoteVersion=server?.savedAt||'';present();
   const local=await deviceSnapshot();
   if(token!==sessionToken||ownerId!==requested)return;
   if(server&&!hasRecords(local)){
    say('서버 백업을 발견했습니다. 비어 있는 기기에 기존 기록을 복원합니다.');
    await restore(true);
   }else if(server&&hasRecords(local)){
    const lastSynced=getLocal(markerKey(requested));
    const hasUnsaved=dirty||getLocal(dirtyKey(requested))==='1';
    if(safeISO(lastSynced)&&Date.parse(server.savedAt)>Date.parse(lastSynced)&&!hasUnsaved){
     say('다른 기기의 최신 백업을 발견했습니다. 자동으로 동기화합니다.');
     await restore(true,true);
    }else{
     conflict=lastSynced!==server.savedAt;
     say(conflict?'기기 기록과 이전 서버 백업이 모두 있습니다. 자동 덮어쓰기를 차단했습니다. 백업 또는 복원 버튼으로 어느 기록을 유지할지 선택하세요.':'클라우드 백업과 연결됐습니다. 기록 변경 시 자동 백업을 시도합니다.');
    }
   }else if(!server&&hasRecords(local)){
    dirty=true;await backup(false);
   }else say('서버와 기기에 아직 저장된 기록이 없습니다.');
  }catch(error){if(token===sessionToken)say('백업 상태 확인 오류: '+error.message);}
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
   if(dirty&&ownerId&&!busy&&!conflict){
    if(timer){clearTimeout(timer);timer=null;}
    backup(false);
   }
  }else{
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
 backupButton.addEventListener('click',()=>{dirty=true;backup(true);});
 restoreButton.addEventListener('click',()=>restore(false));
 document.addEventListener('wordville-record-changed',schedule);
 document.addEventListener('wordville-auth',event=>identity(event.detail?.id||''));
 client?.auth.getSession().then(({data})=>identity(data.session?.user?.id||'')).catch(()=>identity(''));
 globalThis.WordvilleBackup={backup,restore,exportFile,importFile,deviceSnapshot,hasRecords,schedule};
})();
