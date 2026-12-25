/* Shared memory images: one server library that every device shows, signed in
 * or not. Only accounts listed in wordville_editors can add or delete.
 * The private per-account image sync and the personal backup are unchanged.
 * Until server/shared-images.sql has been applied, `active` stays false and the
 * memory album keeps working exactly as before.
 */
(() => {
 'use strict';
 const M=globalThis.WordvilleSharedModel;
 const client=globalThis.WordvilleCloud;
 const BUCKET=globalThis.WordvilleCloudConfig?.sharedBucket||'wordville-shared';
 const TABLE='wordville_shared_photos',EDITORS='wordville_editors';
 const COLUMNS='id,word_id,object_path,mime_type,byte_size,saved_at,source,source_url,license,author,is_primary,origin_id';
 const ENABLED_KEY='wordville.shared-gallery.enabled.v1';
 const DATABASE='wordville-shared-photos-v1';
 const PAGE=1000,SYNC_GAP=60000,RETRY_GAP=15000;
 let items=[],enabled=false,userId='',editor=false,nextSync=0,running=null,connection=null,pendingEvent=false,authSerial=0;
 const downloads=new Map();
 try{enabled=localStorage.getItem(ENABLED_KEY)==='1';}catch{}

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
  const list=tx.objectStore('rows'),files=tx.objectStore('blobs'),keep=new Set(rows.map(row=>row.id));
  list.clear();
  for(const row of rows)list.put(row);
  const keys=files.getAllKeys();
  keys.onsuccess=()=>{for(const key of keys.result||[])if(!keep.has(key))files.delete(key);};
 });
 const putRow=(row,blob)=>transaction(['rows','blobs'],'readwrite',tx=>{
  tx.objectStore('rows').put(row);tx.objectStore('blobs').put(blob,row.id);
 });
 const dropRow=id=>transaction(['rows','blobs'],'readwrite',tx=>{
  tx.objectStore('rows').delete(id);tx.objectStore('blobs').delete(id);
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
 const canEdit=()=>enabled&&editor&&!!userId&&!!client;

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

 // Only the server decides who may write; this lookup just shapes the screen.
 async function identify(id){
  id=typeof id==='string'?id:'';
  if(id===userId)return;
  userId=id;
  const serial=++authSerial;
  editor=false;
  if(id&&client){
   try{
    const {data,error}=await client.from(EDITORS).select('user_id').eq('user_id',id).limit(1);
    if(serial!==authSerial)return;
    editor=!error&&Array.isArray(data)&&data.some(row=>row.user_id===id);
   }catch{if(serial!==authSerial)return;}
  }
  announce();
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

 // Returns the new photo, or null when another device already published it.
 async function add(word,file,meta={}){
  if(!canEdit())throw new Error('관리자 계정으로 로그인해야 공용 이미지를 추가할 수 있습니다.');
  const id=crypto.randomUUID();
  const row=M.insertRow(id,word?.id,file,meta);
  const storage=client.storage.from(BUCKET);
  const uploaded=await storage.upload(row.object_path,file,{contentType:file.type,cacheControl:'31536000',upsert:false});
  if(uploaded.error)throw new Error('공용 보관함에 올리지 못했습니다: '+brief(uploaded.error));
  const saved=await client.from(TABLE).insert(row).select(COLUMNS);
  const item=saved.error?null:M.normalize(saved.data?.[0]);
  if(!item){
   // Never leave a file behind that the list does not mention.
   try{await storage.remove([row.object_path]);}catch{}
   if(saved.error?.code==='23505'){await sync(true);return null;}
   throw new Error('공용 보관함 목록에 기록하지 못했습니다: '+brief(saved.error));
  }
  items=M.order([...items.filter(existing=>existing.id!==item.id),item]);
  try{await putRow({...saved.data[0],id:item.sharedId},file);}catch{}
  announce();
  return item;
 }

 async function remove(item){
  if(!canEdit())throw new Error('관리자 계정으로 로그인해야 공용 이미지를 삭제할 수 있습니다.');
  if(!item?.shared)throw new Error('공용 이미지가 아닙니다.');
  const {data,error}=await client.from(TABLE).delete().eq('id',item.sharedId).select('id');
  if(error)throw new Error('공용 보관함에서 삭제하지 못했습니다: '+brief(error));
  if(!Array.isArray(data)||!data.length){
   // The server silently skips rows this account may not delete.
   await sync(true);
   if(items.some(existing=>existing.id===item.id))throw new Error('삭제 권한이 없습니다. 관리자 계정인지 확인해 주세요.');
   return;
  }
  try{await client.storage.from(BUCKET).remove([item.path]);}catch{}
  items=items.filter(existing=>existing.id!==item.id);
  try{await dropRow(item.sharedId);}catch{}
  announce();
 }

 document.addEventListener('wordville-auth',event=>{identify(event.detail?.id);});
 client?.auth.getSession().then(({data})=>identify(data.session?.user?.id)).catch(()=>{});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 sync(true);

 globalThis.WordvilleShared={
  ready,sync,blob,add,remove,
  get active(){return enabled;},
  get canEdit(){return canEdit();},
  get count(){return items.length;},
  list:wordIds=>wordIds?M.forWord(items,wordIds):items.slice(),
  isPublished:record=>M.isPublished(items,record)
 };
})();
