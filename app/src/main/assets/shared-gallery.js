/* Shared memory images: one server library that every device shows and edits,
 * signed in or not. Deleting only hides a photo; the server keeps the file.
 * The private per-account image sync and the personal backup are unchanged.
 * Until server/shared-images.sql has been applied, `active` stays false and the
 * memory album keeps working exactly as before.
 */
(() => {
 'use strict';
 const M=globalThis.WordvilleSharedModel;
 const client=globalThis.WordvilleSharingAllowed?.(globalThis.WordvilleCloudConfig?.url)?globalThis.WordvilleCloud:null;
 const BUCKET=globalThis.WordvilleCloudConfig?.sharedBucket||'wordville-shared';
 const TABLE='wordville_shared_photos';
 const COLUMNS='id,word_id,object_path,mime_type,byte_size,saved_at,source,source_url,license,author,is_primary,origin_id,checksum,deleted_at';
 const ENABLED_KEY='wordville.shared-gallery.enabled.v1',KNOWN_KEY='wordville.shared-gallery.known.v1';
 const DATABASE='wordville-shared-photos-v1';
 const PAGE=1000,SYNC_GAP=60000,RETRY_GAP=15000;
 // items includes deleted photos, which are never shown.
 let items=[],known={},enabled=false,nextSync=0,running=null,connection=null,pendingEvent=false;
 const downloads=new Map();
 try{enabled=localStorage.getItem(ENABLED_KEY)==='1';}catch{}
 // Device photos whose picture was already on the server under another id.
 try{known=JSON.parse(localStorage.getItem(KNOWN_KEY)||'{}')||{};}catch{}
 const knownKey=(id,size)=>id+'|'+size;
 function remember(meta,file,item){
  if(!meta.originId||item.originId===meta.originId)return;
  known[knownKey(meta.originId,file.size)]=item.sharedId;
  try{localStorage.setItem(KNOWN_KEY,JSON.stringify(known));}catch{}
 }
 const live=()=>items.filter(item=>!item.deleted);

 // Device cache: the photo list, and each image file once it has been viewed.
 function database(){
  if(connection)return connection;
  connection=new Promise((resolve,reject)=>{
   const request=indexedDB.open(DATABASE,1);
   request.onupgradeneeded=()=>{
    if(!request.result.objectStoreNames.contains('rows'))request.result.createObjectStore('rows',{keyPath:'id'});
    if(!request.result.objectStoreNames.contains('blobs'))request.result.createObjectStore('blobs');
   };
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error||new Error('공용 이미지 저장소를 열 수 없습니다.'));
  }).catch(error=>{connection=null;throw error;});
  return connection;
 }
 async function transaction(stores,mode,work){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);
   let result;
   work(tx,value=>{result=value;});
   tx.oncomplete=()=>resolve(result);
   tx.onerror=()=>reject(tx.error||new Error('공용 이미지 저장소 오류'));
   tx.onabort=()=>reject(tx.error||new Error('공용 이미지 저장소 작업이 취소되었습니다.'));
  });
 }
 const readRows=()=>transaction('rows','readonly',(tx,done)=>{
  const request=tx.objectStore('rows').getAll();request.onsuccess=()=>done(request.result||[]);
 });
 // Replace the list, and drop cached files of photos deleted on the server.
 const replaceRows=rows=>transaction(['rows','blobs'],'readwrite',tx=>{
  const list=tx.objectStore('rows'),files=tx.objectStore('blobs'),keep=new Set(rows.filter(row=>!row.deleted_at).map(row=>row.id));
  list.clear();
  for(const row of rows)list.put(row);
  const keys=files.getAllKeys();
  keys.onsuccess=()=>{for(const key of keys.result||[])if(!keep.has(key))files.delete(key);};
 });
 const putRow=(row,blob)=>transaction(['rows','blobs'],'readwrite',tx=>{
  tx.objectStore('rows').put(row);tx.objectStore('blobs').put(blob,row.id);
 });
 const readBlob=id=>transaction('blobs','readonly',(tx,done)=>{
  const request=tx.objectStore('blobs').get(id);request.onsuccess=()=>done(request.result);
 });
 const putBlob=(id,blob)=>transaction('blobs','readwrite',tx=>{tx.objectStore('blobs').put(blob,id);});

 const brief=error=>String(error?.message||'알 수 없는 오류').slice(0,120);
 // Several changes in a row (bulk publish) repaint the album once.
 function announce(){
  if(pendingEvent)return;
  pendingEvent=true;
  setTimeout(()=>{pendingEvent=false;document.dispatchEvent(new Event('wordville-shared-changed'));},0);
 }
 const canEdit=()=>enabled&&!!client;
 const sha256=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join('');

 // Photos already listed on this device show immediately, even offline.
 const ready=(async()=>{
  if(!enabled)return;
  try{items=M.index(await readRows());}catch{items=[];}
  announce();
 })();

 function sync(force=false){
  if(!client)return Promise.resolve(false);
  if(running)return running;
  if(!force&&Date.now()<nextSync)return Promise.resolve(false);
  running=(async()=>{
   try{
    await ready;
    const rows=[];
    for(let from=0;;from+=PAGE){
     const {data,error,status}=await client.from(TABLE).select(COLUMNS).order('id',{ascending:true}).range(from,from+PAGE-1);
     if(error||!Array.isArray(data)){
      // 404: the server feature is not set up yet, so ask again only rarely.
      nextSync=Date.now()+(status===404?SYNC_GAP*5:RETRY_GAP);
      return false;
     }
     rows.push(...data);
     if(data.length<PAGE)break;
    }
    const usable=rows.filter(row=>M.normalize(row));
    const next=M.index(usable);
    const changed=!enabled||!M.same(items,next);
    items=next;nextSync=Date.now()+SYNC_GAP;
    if(!enabled){enabled=true;try{localStorage.setItem(ENABLED_KEY,'1');}catch{}}
    try{await replaceRows(usable.map(row=>({...row,id:row.id.toLowerCase()})));}catch{}
    if(changed)announce();
    return changed;
   }catch{nextSync=Date.now()+RETRY_GAP;return false;}
   finally{running=null;}
  })();
  return running;
 }

 function blob(item){
  if(!item?.shared)return Promise.reject(new Error('공용 이미지가 아닙니다.'));
  const waiting=downloads.get(item.sharedId);
  if(waiting)return waiting;
  const job=(async()=>{
   try{
    const cached=await readBlob(item.sharedId);
    if(cached instanceof Blob&&cached.size===item.size)return cached;
   }catch{}
   if(!client)throw new Error('서버 연결 모듈을 불러오지 못했습니다.');
   const {data,error}=await client.storage.from(BUCKET).download(item.path);
   if(error||!(data instanceof Blob))throw new Error('공용 이미지를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
   if(data.size!==item.size)throw new Error('공용 이미지 파일이 목록과 일치하지 않습니다.');
   const file=data.type===item.type?data:new Blob([data],{type:item.type});
   try{await putBlob(item.sharedId,file);}catch{}
   return file;
  })().finally(()=>downloads.delete(item.sharedId));
  downloads.set(item.sharedId,job);
  return job;
 }

 // Deleting and bringing back are the only changes the server accepts.
 async function mark(item,deletedAt){
  const {data,error}=await client.from(TABLE).update({deleted_at:deletedAt}).eq('id',item.sharedId).select(COLUMNS);
  const next=error?null:M.normalize(data?.[0]);
  if(!next)throw new Error(error?brief(error):'서버에서 이미지를 찾지 못했습니다.');
  items=M.order([...items.filter(existing=>existing.id!==item.id),next]);
  try{await transaction(['rows','blobs'],'readwrite',tx=>{
   tx.objectStore('rows').put({...data[0],id:item.sharedId});
   if(next.deleted)tx.objectStore('blobs').delete(item.sharedId);
  });}catch{}
  announce();
  return next;
 }
 // The same picture is already listed. Copying a device photo never brings back
 // a deleted one; choosing the picture again does.
 async function reuse(item,file,meta){
  remember(meta,file,item);
  if(!item.deleted)return item;
  return meta.automatic?null:mark(item,null);
 }
 // Returns the listed photo, or null when it had been deleted on another device.
 async function add(word,file,meta={}){
  if(!canEdit())throw new Error('공용 보관함에 연결되지 않았습니다.');
  const id=crypto.randomUUID(),checksum=await sha256(file);
  const row=M.insertRow(id,word?.id,file,{...meta,checksum});
  const existing=M.twin(items,row.word_id,checksum);
  if(existing)return reuse(existing,file,meta);
  const uploaded=await client.storage.from(BUCKET).upload(row.object_path,file,{contentType:file.type,cacheControl:'31536000',upsert:false});
  if(uploaded.error)throw new Error('공용 보관함에 올리지 못했습니다: '+brief(uploaded.error));
  const saved=await client.from(TABLE).insert(row).select(COLUMNS);
  const item=saved.error?null:M.normalize(saved.data?.[0]);
  if(!item){
   if(saved.error?.code==='23505'){
    // Another device added the same picture a moment ago.
    await sync(true);
    const other=M.twin(items,row.word_id,checksum);
    if(other)return reuse(other,file,meta);
   }
   throw new Error('공용 보관함 목록에 기록하지 못했습니다: '+brief(saved.error));
  }
  items=M.order([...items.filter(existing=>existing.id!==item.id),item]);
  try{await putRow({...saved.data[0],id:item.sharedId},file);}catch{}
  announce();
  return item;
 }
 async function remove(item){
  if(!canEdit())throw new Error('공용 보관함에 연결되지 않았습니다.');
  if(!item?.shared)throw new Error('공용 이미지가 아닙니다.');
  try{await mark(item,new Date().toISOString());}
  catch(error){throw new Error('공용 보관함에서 삭제하지 못했습니다: '+error.message);}
 }

 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 sync(true);

 globalThis.WordvilleShared={
  ready,sync,blob,add,remove,
  get active(){return enabled;},
  get canEdit(){return canEdit();},
  get count(){return live().length;},
  list:wordIds=>wordIds?M.forWord(live(),wordIds):live(),
  isPublished:record=>{
   if(M.isPublished(items,record))return true;
   const id=known[knownKey(record?.id,record?.blob?.size)];
   return !!id&&items.some(item=>item.sharedId===id);
  }
 };
})();
