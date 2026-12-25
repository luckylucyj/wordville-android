/* Multi-photo vocabulary memory album; independent of existing single-image storage.
 * When the shared library is set up on the server, the album shows the same
 * shared photos on every device, and photos that exist only on this device are
 * copied there automatically.
 */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const databaseName='wordville-memory-album-v1';
 const types=new Set(['image/png','image/jpeg','image/webp','image/gif']);
 const maximum=5*1024*1024;
 const searchPageSize=10,searchResultLimit=60,searchBatchSize=50,openversePageSize=20;
 const searchCache=new Map();
 let connection=null,selectedId=null,wordUrls=[],archiveUrls=[],queryResults=[],searchSerial=0,searchPage=0,archiveSerial=0;
 let returnToCard=null;
 const labels={
  ko:['← 단어 카드로 돌아가기','← 단어장으로 돌아가기'],
  en:['← Back to word card','← Back to words'],
  'zh-CN':['← 返回单词卡','← 返回单词列表'],
  ja:['← 単語カードに戻る','← 単語一覧に戻る']
 };
 function backLabel(){
  const lang=globalThis.WordvilleI18n?.language||'ko';
  const label=labels[lang]||labels.ko;
  const button=$('wv-gallery-back');
  if(button){button.textContent=label[returnToCard?0:1];button.setAttribute('aria-label',button.textContent);}
 }
 document.addEventListener('wordville-language-changed',backLabel);
 backLabel();

 function owner(){return cloudUser?.id||'';}
 function ownerKey(){return owner()||'local';}
 function key(w){return 'legacy:'+ownerKey()+':'+w.id;}
 function current(w){return active===w&&$('word-dialog').open;}
 // Shared library. While it is not set up on the server, sharedOn() is false
 // and every path below behaves exactly as it did before.
 const shared=globalThis.WordvilleShared,sharedModel=globalThis.WordvilleSharedModel;
 const sharedOn=()=>!!shared?.active;
 const canEdit=()=>!!shared?.canEdit;
 const hiddenLocally=item=>sharedOn()&&shared.isPublished(item);
 // Signed out, the album shows every photo that is on this device.
 const mine=item=>!owner()||item.ownerId===owner()||item.ownerId==='';
 // The app itself keeps undated copies of some photos (the old single image, and
 // once more per account). A photo and such copies are shown and deleted as one;
 // a picture that was added twice stays two photos.
 const looksOf=item=>item.blob?[item.wordId,item.blob.size,item.blob.type].join('|'):item.id;
 const samples=new Map();
 // Only photos of one word with equal size and type are compared, by a part of
 // their content: reading hundreds of whole photos would take too long.
 async function pictureOf(item){
  const name=item.id+'|'+looksOf(item);
  if(!samples.has(name)){
   const {blob}=item,middle=Math.floor(blob.size/2);
   const part=blob.size<=12288?blob:new Blob([blob.slice(0,4096),blob.slice(middle,middle+4096),blob.slice(-4096)]);
   let content;
   try{content=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await part.arrayBuffer()))).join();}catch{return name;}
   samples.set(name,looksOf(item)+'|'+content);
  }
  return samples.get(name);
 }
 async function distinct(items){
  const alike=new Map(),pictures=new Map();
  for(const item of items)alike.set(looksOf(item),(alike.get(looksOf(item))||0)+1);
  const names=await Promise.all(items.map(item=>alike.get(looksOf(item))>1?pictureOf(item):item.id));
  items.forEach((item,i)=>{if(!pictures.has(names[i]))pictures.set(names[i],[]);pictures.get(names[i]).push(item);});
  return [...pictures.values()].flatMap(group=>{
   const copies=group.filter(item=>!item.savedAt),dated=group.filter(item=>item.savedAt);
   if(!copies.length)return dated;
   // The main image of the word keeps its place, with the date of its photo.
   const main=copies.find(item=>item.id.startsWith('legacy:'+ownerKey()+':')),shown=main||dated[0]||copies[0];
   return [{...shown,savedAt:dated[0]?.savedAt||null,covers:[...copies,...dated.slice(0,1)].filter(item=>item!==shown).map(item=>item.id)},...dated.slice(1)];
  });
 }
 let aliasWords=null,aliasIndex=null,wordItems=[],wordSerial=0;
 // Shared photos keep the word id they were saved with, which may now be an alias.
 function wordOf(id){
  if(aliasWords!==words){
   aliasWords=words;aliasIndex=new Map();
   for(const w of words)for(const alias of Wordville.wordIds(w))if(!aliasIndex.has(alias))aliasIndex.set(alias,w);
  }
  return aliasIndex.get(id)||null;
 }
 function sharedPhotos(wordIds){
  return shared.list(wordIds).map(item=>{
   const w=wordOf(item.wordId);
   return {...item,word:w?.word||item.wordId,meaning:w?.meaning||''};
  });
 }
 const albumDb=()=>{
  if(connection)return connection;
  connection=new Promise((resolve,reject)=>{
   const request=indexedDB.open(databaseName,1);
   request.onupgradeneeded=()=>{
    if(!request.result.objectStoreNames.contains('photos'))request.result.createObjectStore('photos',{keyPath:'id'});
   };
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error||new Error('이미지 보관함을 열 수 없습니다.'));
   request.onblocked=()=>reject(new Error('다른 앱 창이 이미지 보관함을 사용 중입니다.'));
  }).catch(error=>{connection=null;throw error;});
  return connection;
 };
 async function query(mode,operation,value){
  const database=await albumDb();
  return new Promise((resolve,reject)=>{
   const transaction=database.transaction('photos',mode);
   const store=transaction.objectStore('photos');
   const request=operation==='all'?store.getAll():operation==='put'?store.put(value):store.delete(value);
   let result;
   request.onsuccess=()=>result=request.result;
   transaction.oncomplete=()=>resolve(result);
   transaction.onerror=()=>reject(transaction.error||new Error('이미지 저장을 완료하지 못했습니다.'));
   transaction.onabort=()=>reject(transaction.error||new Error('이미지 저장이 취소되었습니다.'));
  });
 }
 const all=()=>query('readonly','all');
 const put=async item=>{const result=await query('readwrite','put',item);document.dispatchEvent(new Event('wordville-record-changed'));return result;};
 const del=async id=>{const result=await query('readwrite','delete',id);document.dispatchEvent(new Event('wordville-record-changed'));return result;};
 // Shared photos download only when their card scrolls into view.
 const lazyJobs=new WeakMap(),lazyWaiting=new Map();
 const lazyObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue;
   lazyObserver.unobserve(entry.target);
   const job=lazyJobs.get(entry.target);lazyJobs.delete(entry.target);
   job?.();
  }
 },{rootMargin:'300px'}):null;
 function revoked(urls){
  for(const url of urls)URL.revokeObjectURL(url);urls.length=0;
  const waiting=lazyWaiting.get(urls);
  if(waiting){for(const img of waiting){lazyObserver?.unobserve(img);lazyJobs.delete(img);}waiting.clear();}
 }
 function lazyImage(img,item,urls,card){
  card.classList.add('wv-photo-loading');
  const load=async()=>{
   lazyWaiting.get(urls)?.delete(img);
   try{
    const blob=await shared.blob(item);
    if(!img.isConnected)return;
    const src=URL.createObjectURL(blob);urls.push(src);img.src=src;
   }catch{
    if(!img.isConnected)return;
    const failure=document.createElement('small');failure.className='wv-image-load-error';
    failure.textContent='이미지를 불러오지 못했습니다. 인터넷 연결을 확인하세요.';
    card.append(failure);
   }finally{card.classList.remove('wv-photo-loading');}
  };
  if(!lazyObserver){load();return;}
  if(!lazyWaiting.has(urls))lazyWaiting.set(urls,new Set());
  lazyWaiting.get(urls).add(img);lazyJobs.set(img,load);lazyObserver.observe(img);
 }
 function itemDate(item){
  if(!item.savedAt)return '';
  const date=new Date(item.savedAt);
  if(!Number.isFinite(date.getTime()))return '';
  const p=n=>String(n).padStart(2,'0');
  return [date.getFullYear(),p(date.getMonth()+1),p(date.getDate())].join('-');
 }
 const uid=()=>owner();
 function record(w,blob,meta={},id=null){
  return {
   id:id||'photo:'+ownerKey()+':'+w.id+':'+Date.now()+':'+crypto.randomUUID(),
   ownerId:owner(),wordId:w.id,word:w.word,meaning:w.meaning,
   savedAt:meta.savedAt===undefined?new Date().toISOString():meta.savedAt,
   blob,source:meta.source||'기기 이미지',sourceUrl:meta.sourceUrl||'',
   license:meta.license||'',author:meta.author||''
  };
 }
 async function ensurePrimary(w,blob){
  if(!blob)return;
  const items=await all();
  if(!items.some(x=>x.id===key(w))){
   // Old images had no timestamp; do not invent one during migration.
   await put(record(w,blob,{source:'기존 저장 이미지',savedAt:null},key(w)));
  }
 }
 function safeLink(url){
  try{const parsed=new URL(url);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.href:null;}catch{return null;}
 }
 function photoCard(item,urls,action){
  const article=document.createElement('article');article.className='wv-photo-card';
  const button=document.createElement('button');button.type='button';button.className='wv-photo-choice';
  const img=document.createElement('img');
  img.alt=item.word+' 기억 이미지';img.loading='lazy';
  if(item.blob){const src=URL.createObjectURL(item.blob);urls.push(src);img.src=src;}
  else lazyImage(img,item,urls,article);
  button.append(img);
  button.addEventListener('click',()=>action(item));
  const description=document.createElement('div');description.className='wv-photo-meta';
  const word=document.createElement('strong');word.textContent=item.word;
  const date=document.createElement('small');date.textContent=itemDate(item)||'저장 날짜 미상';
  const source=document.createElement('small');source.textContent=item.source+(item.license?' · '+item.license:'');
  description.append(word,date,source);
  if(sharedOn()&&!item.shared){
   const only=document.createElement('small');only.className='wv-photo-device-only';
   only.textContent='이 기기에만 있음';description.append(only);
  }
  if(item.author){const credit=document.createElement('small');credit.textContent='업로더: '+item.author;description.append(credit);}
  article.append(button,description);
  const url=safeLink(item.sourceUrl);
  if(url){const link=document.createElement('a');link.href=url;link.rel='noopener noreferrer';link.textContent='이미지 출처';article.append(link);}
  return article;
 }
 async function wordPhotos(w){
  const local=(await distinct((await all()).filter(x=>mine(x)&&x.wordId===w.id&&!hiddenLocally(x))))
   .sort((a,b)=>(b.savedAt||'').localeCompare(a.savedAt||''));
  // Shared photos first: they are what every other device shows too.
  return sharedOn()?[...sharedPhotos(Wordville.wordIds(w)),...local]:local;
 }
 function firstChoice(w,items){
  if(!sharedOn())return items.find(x=>x.id===key(w))||items[0]||null;
  return sharedModel.preferred(items.filter(x=>x.shared),items.filter(x=>!x.shared),key(w));
 }
 // A shared photo is read from this device's cache, or downloaded once.
 async function display(w,item){
  if(!item?.shared){showImage(item?.blob||null);return;}
  showImage(null);
  try{
   const blob=await shared.blob(item);
   if(current(w)&&selectedId===item.id)showImage(blob);
  }catch(error){
   if(current(w)&&selectedId===item.id)$('detail-status').textContent=error.message;
  }
 }
 // Which actions fit the selected photo.
 function controls(w){
  const on=sharedOn(),edit=canEdit();
  const selected=wordItems.find(x=>x.id===selectedId)||null;
  $('remove-image').hidden=!selectedId;
  $('sync-image').hidden=!cloudUser||selectedId!==key(w)||on;
  $('wv-shared-publish-one').hidden=!(edit&&selected&&!selected.shared);
  $('wv-shared-note').hidden=!on;
  $('wv-shared-device-note').hidden=!on||!wordItems.some(x=>!x.shared);
  $('wv-memory-local-caution').hidden=on;
 }
 async function showSelected(w,item){
  if(!current(w))return;
  selectedId=item?.id||null;
  await renderWord(w);
  await display(w,item);
  if(current(w))controls(w);
 }
 async function renderWord(w){
  if(!current(w))return;
  const serial=++wordSerial;
  const list=$('wv-memory-photo-list');revoked(wordUrls);list.replaceChildren();
  const items=await wordPhotos(w);if(!current(w)||serial!==wordSerial)return;
  wordItems=items;
  $('wv-memory-count').textContent='저장된 기억 이미지 '+items.length+'장 · 최대 5MB/장';
  for(const item of items){
   const article=photoCard(item,wordUrls,async x=>{await showSelected(w,x);});
   if(item.id===selectedId)article.classList.add('wv-photo-selected');
   list.append(article);
  }
  controls(w);
 }
 async function mount(w,legacyBlob){
  selectedId=null;wordItems=[];queryResults=[];searchSerial++;revoked(wordUrls);
  $('wv-memory-search-results').replaceChildren();
  $('wv-memory-search-panel').hidden=true;
  $('wv-memory-search-query').value=suggestImageQuery(w);
  $('wv-memory-search-status').textContent='';
  try{
   await shared?.ready;
   await ensurePrimary(w,legacyBlob);
   if(!current(w))return;
   await showSelected(w,firstChoice(w,await wordPhotos(w)));
   shared?.sync();
  }catch(error){
   if(current(w)){
    showImage(legacyBlob||null);
    $('detail-status').textContent='기존 이미지는 유지됩니다. 새 이미지 보관함 오류: '+error.message;
   }
  }
 }
 function valid(file){
  return file&&types.has(file.type)&&file.size>0&&file.size<=maximum;
 }
 async function addLocal(accepted,w,uploadOwner){
  const acceptedRecords=[];
  // Preserve pre-existing one-image saves before adding the new collection.
  let original=null;
  for(const alias of Wordville.wordIds(w)){
   original=await imageAction('get',localImageKey(alias,uploadOwner));if(original)break;
  }
  if(original)await ensurePrimary(w,original);
  for(const file of accepted){
   if(owner()!==uploadOwner)throw new Error('로그인 계정이 변경되었습니다.');
   // With the shared library on, this is only a waiting copy, not the one main image.
   const primary=!original&&!sharedOn();
   const item=record(w,file,{source:file.source||'내 기기',sourceUrl:file.sourceUrl,license:file.license,author:file.author},primary?key(w):null);
   if(primary){await imageAction('put',localImageKey(w.id,uploadOwner),file);original=file;}
   await put(item);acceptedRecords.push(item);
  }
  return acceptedRecords;
 }
 async function addFiles(files,w=active){
  if(!w||imageBusy)return;
  const selected=Array.from(files||[]);
  if(!selected.length)return;
  const invalid=selected.filter(file=>!valid(file));
  const accepted=selected.filter(valid);
  if(!accepted.length){$('detail-status').textContent='5MB 이하 PNG·JPG·WebP·GIF 이미지를 선택해 주세요.';return;}
  const uploadOwner=owner(),toShared=sharedOn();
  imageLock(true);
  $('detail-status').textContent=accepted.length+'장 저장 중…';
  try{
   let rest=accepted,reason='';
   const published=[];
   if(toShared){
    rest=[];
    let first=!(await wordPhotos(w)).length;
    for(const file of accepted){
     try{
      const item=await shared.add(w,file,{source:file.source||'내 기기',sourceUrl:file.sourceUrl,license:file.license,author:file.author,primary:first});
      if(item){published.push(item);first=false;}
     }catch(error){rest.push(file);reason=error.message;}
    }
   }
   // An upload that fails (offline, for example) is kept on this device, not lost.
   const acceptedRecords=rest.length?await addLocal(rest,w,uploadOwner):[];
   if(current(w)){
    await showSelected(w,acceptedRecords[acceptedRecords.length-1]||published[published.length-1]||null);
    const skipped=invalid.length?' · '+invalid.length+'장 제외(형식/용량)':'';
    $('detail-status').textContent=!toShared?
     acceptedRecords.length+'장 저장 완료'+skipped+'. 기기에 저장했습니다.':
     !rest.length?
      published.length+'장을 공용 보관함에 저장했습니다'+skipped+'. 모든 기기에서 보입니다.':
      '공용 보관함 '+published.length+'장 저장'+skipped+' · '+rest.length+'장은 올리지 못해 이 기기에만 저장했습니다 ('+reason+'). 연결되면 자동으로 올라갑니다.';
   }
   await renderArchive();
  }catch(error){if(current(w))$('detail-status').textContent='이미지 저장 오류: '+error.message;}
  finally{imageLock(false);$('image-input').value='';}
 }
 // Copies device photos to the shared library; the device originals stay.
 async function publish(records,automatic=false){
  let done=0,failed=0,skipped=0,reason='';
  for(const item of records){
   if(!canEdit())break;
   const word=wordOf(item.wordId);
   if(!word||!valid(item.blob)){skipped++;continue;}
   try{
    const listed=await shared.add(word,item.blob,{
     savedAt:item.savedAt??null,source:item.source,sourceUrl:item.sourceUrl,license:item.license,author:item.author,
     originId:item.id,primary:item.id.startsWith('legacy:'),automatic
    });
    if(listed)done++;
   }catch(error){
    failed++;reason=error.message;
    if(failed>=3&&!done)break;
   }
  }
  return {done,failed,skipped,reason};
 }
 // Photos saved before the library existed, while offline, or in the account's
 // own backup become visible on every device. The originals stay where they are.
 let publishing=null;
 function publishDevicePhotos(){
  if(publishing)return publishing;
  publishing=(async()=>{
   for(let i=0;!words.length&&i<150;i++)await new Promise(resolve=>setTimeout(resolve,200));
   if(!canEdit()||imageBusy)return;
   await discoverLegacy();
   const records=(await all()).filter(x=>mine(x)&&valid(x.blob)&&wordOf(x.wordId)&&!shared.isPublished(x));
   if(!records.length)return;
   sharedMessage.textContent='이 기기의 이미지 '+records.length+'장을 공용 보관함에 올리는 중…';
   const result=await publish(records,true);
   sharedMessage.textContent=result.failed?
    '이미지 '+result.failed+'장은 아직 올리지 못했습니다 ('+result.reason+'). 자동으로 다시 시도합니다.':
    result.done?'이 기기의 이미지 '+result.done+'장을 공용 보관함에 올렸습니다. 모든 기기에서 보입니다.':'';
  })().catch(error=>{sharedMessage.textContent='공용 보관함에 올리지 못했습니다: '+error.message;}).finally(()=>{publishing=null;});
  return publishing;
 }
 // The device copy a shared photo was published from would otherwise come
 // back as a "device only" photo right after the shared one is deleted.
 async function forgetOriginal(w,item){
  if(!item.originId)return;
  const original=(await all()).find(x=>x.id===item.originId&&x.blob?.size===item.size);
  if(original)await forget(w,original);
 }
 // Deletes one stored copy, including the old single image it was made from.
 async function forget(w,original){
  const legacy=/^legacy:([^:]+):/.exec(original.id);
  if(legacy){
   const scope=legacy[1]==='local'?'':legacy[1];
   if(scope&&scope===owner()&&cloud){
    try{await cloud.storage.from(bucket).remove(Wordville.wordIds(w).map(alias=>cloudPath(alias,scope)));}catch{}
   }
   for(const alias of Wordville.wordIds(w)){
    try{await imageAction('delete',localImageKey(alias,scope));}catch{}
   }
  }
  await del(original.id);
 }
 async function removeShared(w,item){
  if(!confirm('공용 보관함에서 삭제하면 모든 기기에서 이 이미지가 사라집니다. 삭제할까요?'))return;
  imageLock(true);
  try{
   await shared.remove(item);
   await forgetOriginal(w,item);
   if(current(w)){
    await showSelected(w,firstChoice(w,await wordPhotos(w)));
    $('detail-status').textContent='공용 보관함에서 삭제했습니다. 모든 기기에서 사라집니다.';
   }
   await renderArchive();
  }catch(error){if(current(w))$('detail-status').textContent=error.message;}
  finally{imageLock(false);}
 }
 async function removeCurrent(w=active){
  if(!w||imageBusy)return;
  const id=selectedId,wasPrimary=id===key(w);
  if(!id&&$('memory-image').hidden)return;
  const picked=wordItems.find(x=>x.id===id);
  if(picked?.shared){await removeShared(w,picked);return;}
  imageLock(true);
  try{
   if(wasPrimary||!id){
    const user=owner();
    if(user&&cloud){
     const {error}=await cloud.storage.from(bucket).remove(Wordville.wordIds(w).map(alias=>cloudPath(alias,user)));
     if(error)throw new Error('서버 기본 이미지 삭제에 실패했습니다. 다시 시도해 주세요.');
    }
    for(const alias of Wordville.wordIds(w))await imageAction('delete',localImageKey(alias,user));
   }
   if(id)await del(id);
   if(picked?.covers?.length)for(const copy of await all())if(picked.covers.includes(copy.id))await forget(w,copy);
   if(current(w)){
    const items=await wordPhotos(w);
    await showSelected(w,items[0]||null);
    $('detail-status').textContent='선택한 기억 이미지를 삭제했습니다.';
   }
   await renderArchive();
  }catch(error){if(current(w))$('detail-status').textContent=error.message;}
  finally{imageLock(false);}
 }
 // Import legacy one-image records when the album is first opened, without
 // deleting the old IndexedDB contents or inventing original save dates.
 async function discoverLegacy(){
  if(!db)return;
  const found=await new Promise((resolve,reject)=>{
   const request=db.transaction('images','readonly').objectStore('images').getAllKeys();
   request.onsuccess=()=>resolve(request.result||[]);
   request.onerror=()=>reject(request.error||new Error('기존 이미지 목록을 읽지 못했습니다.'));
  });
  const existing=new Set((await all()).map(item=>item.id));
  for(const storedKey of found){
   if(typeof storedKey!=='string')continue;
   const username=owner(),slash=storedKey.indexOf('/'),scope=slash<0?'':storedKey.slice(0,slash);
   if(username&&scope!==username)continue;
   const wordId=storedKey.slice(slash+1);
   const word=words.find(w=>Wordville.wordIds(w).includes(wordId)),id=word&&'legacy:'+(scope||'local')+':'+word.id;
   if(!word||existing.has(id))continue;
   const blob=await imageAction('get',storedKey);
   if(!blob)continue;
   await put({...record(word,blob,{savedAt:null,source:'기존 저장 이미지'},id),ownerId:scope});
   existing.add(id);
  }
 }
 async function renderArchive(){
  const serial=++archiveSerial;
  const view=$('wv-gallery-view');if(!view)return;
  const destination=$('wv-gallery-archive-list'),selection=$('wv-gallery-date');
  const previous=selection.value||'all';
  revoked(archiveUrls);destination.replaceChildren();
  let items;
  try{
   await shared?.ready;await discoverLegacy();
   items=await distinct((await all()).filter(x=>mine(x)&&!hiddenLocally(x)));
   if(sharedOn())items=[...sharedPhotos(),...items];
  }
  catch(e){$('wv-gallery-total').textContent='보관함을 열지 못했습니다: '+e.message;return;}
  if(serial!==archiveSerial)return;
  $('wv-gallery-shared-note').hidden=!sharedOn();
  shared?.sync();
  items.sort((a,b)=>(b.savedAt||'').localeCompare(a.savedAt||''));
  const dates=[...new Set(items.map(itemDate))].filter(Boolean).sort().reverse();
  selection.replaceChildren(new Option('전체 날짜','all'),...dates.map(d=>new Option(d,d)));
  selection.value=dates.includes(previous)?previous:'all';
  $('wv-gallery-total').textContent='보관된 이미지 '+items.length+'장 · '+dates.length+'일';
  const shown=items.filter(x=>selection.value==='all'||itemDate(x)===selection.value);
  if(!shown.length){const p=document.createElement('p');p.textContent='이 날짜에 저장한 이미지가 없습니다.';destination.append(p);return;}
  const groups=new Map();
  for(const item of shown){const day=itemDate(item)||'저장 날짜 미상';if(!groups.has(day))groups.set(day,[]);groups.get(day).push(item);}
  for(const [day,photos] of groups){
   const section=document.createElement('section');section.className='wv-gallery-day';
   const title=document.createElement('h3');title.textContent=day+' · '+photos.length+'장';
   const grid=document.createElement('div');grid.className='wv-memory-grid';
   for(const item of photos)grid.append(photoCard(item,archiveUrls,async photo=>{
    const word=photo.shared?wordOf(photo.wordId):words.find(w=>w.id===photo.wordId);
    if(!word){$('wv-gallery-total').textContent='현재 단어장에 없는 이미지입니다.';return;}
    await openWord(word);
    if(current(word)){const candidate=(await wordPhotos(word)).find(x=>x.id===photo.id);if(candidate)await showSelected(word,candidate);}
   }));
   section.append(title,grid);destination.append(section);
  }
 }
 function cleanMeta(text){
  const temporary=document.createElement('div');
  temporary.textContent=String(text||'');return temporary.textContent.slice(0,150);
 }

 function approvedMediaUrl(href){
  try{
   const u=new URL(href);
   if(u.protocol!=='https:')return null;
   if(['thumb.wikimedia.org','upload.wikimedia.org'].includes(u.hostname)&&u.pathname.startsWith('/wikipedia/commons/'))return u;
   if(u.hostname==='api.openverse.org'&&/^\/v1\/images\/[0-9a-f-]{36}\/thumb\/?$/.test(u.pathname))return u;
   if(u.hostname==='cdn.pixabay.com'&&u.pathname.startsWith('/photo/'))return u;
   if(u.hostname==='pixabay.com'&&u.pathname.startsWith('/get/'))return u;
   if(u.hostname==='images.unsplash.com'&&/^\/photo-[A-Za-z0-9_-]+/.test(u.pathname))return u;
   if(u.hostname==='images.pexels.com'&&/^\/photos\/\d+\//.test(u.pathname))return u;
   return null;
  }catch{return null;}
 }
 function imageSources(result){
  const original=approvedMediaUrl(result.thumbnail);if(!original)return [];
  const sources=[original.href];
  if(original.pathname.includes('/thumb/')&&original.hostname.endsWith('wikimedia.org')){
   const backup=new URL(original.href);
   backup.hostname=original.hostname==='thumb.wikimedia.org'?'upload.wikimedia.org':'thumb.wikimedia.org';
   sources.push(backup.href);
  }
  return [...new Set(sources)];
 }
 async function fetchImage(result){
  const urls=imageSources(result);
  if(!urls.length)throw new Error('지원하지 않는 이미지 주소입니다.');
  // Unsplash requires download tracking when the user adds an image to the album.
  // Use the official API endpoint, never an arbitrary URL from a search result.
  if(result.source==='Unsplash'){
   const key=$('wv-memory-unsplash-key').value.trim();
   let endpoint;
   try{endpoint=new URL(result.downloadLocation);}catch{throw Error('Unsplash 다운로드 정보가 없습니다.');}
   if(endpoint.protocol!=='https:'||endpoint.hostname!=='api.unsplash.com'||
      !/^\/photos\/[A-Za-z0-9_-]+\/download\/?$/.test(endpoint.pathname))
    throw Error('Unsplash 다운로드 주소가 올바르지 않습니다.');
   if(!key)throw Error('Unsplash API 키가 필요합니다.');
   const track=await fetch(endpoint.href,{credentials:'omit',headers:{Authorization:'Client-ID '+key}});
   if(!track.ok)throw Error('Unsplash 다운로드 기록 실패 (HTTP '+track.status+').');
  }
  let problem='';
  for(const url of urls){
   try{
    const response=await fetch(url,{credentials:'omit',cache:'default'});
    if(!response.ok){problem='이미지 서버 응답 '+response.status;continue;}
    if(Number(response.headers.get('content-length')||0)>maximum)throw Error('이미지가 5MB를 초과합니다.');
    const blob=await response.blob();
    if(valid(blob))return blob;
    problem='이미지 형식 또는 용량이 지원되지 않습니다.';
   }catch(e){problem=e.message||'이미지 네트워크 오류';}
  }
  throw new Error(problem||'이미지 가져오기 실패. 원본 사이트에서 파일을 저장한 뒤 첨부해 주세요.');
 }

 function renderResults(w,results){
  const destination=$('wv-memory-search-results');destination.replaceChildren();
  if(!results.length){
   const message=document.createElement('p');
   message.className='wv-search-empty';message.textContent='검색 결과가 없습니다. 다른 단어로 검색해 주세요.';
   destination.append(message);return;
  }
  const pageCount=Math.ceil(results.length/searchPageSize);
  searchPage=Math.max(0,Math.min(searchPage,pageCount-1));
  const first=searchPage*searchPageSize;
  const shown=results.slice(first,first+searchPageSize);
  const turnPage=delta=>{
   if(!current(w))return;
   const next=Math.max(0,Math.min(pageCount-1,searchPage+delta));
   if(next===searchPage)return;
   searchPage=next;renderResults(w,queryResults);
   destination.scrollIntoView({block:'start',behavior:'smooth'});
  };
  function pagination(){
   const nav=document.createElement('nav');nav.className='wv-search-pagination';
   nav.setAttribute('aria-label','이미지 검색 결과 페이지 이동');
   const previous=document.createElement('button');previous.type='button';previous.textContent='← 이전';
   previous.disabled=searchPage===0;previous.addEventListener('click',()=>turnPage(-1));
   const indicator=document.createElement('span');indicator.className='wv-search-page-number';
   indicator.textContent=(searchPage+1)+' / '+pageCount+' 페이지';
   const next=document.createElement('button');next.type='button';next.textContent='다음 →';
   next.disabled=searchPage===pageCount-1;next.addEventListener('click',()=>turnPage(1));
   nav.append(previous,indicator,next);return nav;
  }
  $('wv-memory-search-status').textContent=results.length+'개 이미지 · '+(searchPage+1)+'/'+pageCount+' 페이지 · 각 이미지의 이용 허가를 확인하세요.';
  destination.append(pagination());
  for(const result of shown){
   const article=document.createElement('article');article.className='wv-search-result';
   const img=document.createElement('img');
   const sources=imageSources(result);let index=0;
   img.alt='검색된 이미지 미리보기';img.loading='lazy';
   img.onerror=()=>{
    if(index+1<sources.length){img.src=sources[++index];return;}
    img.hidden=true;
    const failure=document.createElement('small');
    failure.className='wv-image-load-error';
    failure.textContent='미리보기를 불러오지 못했습니다. 네트워크 연결을 확인하세요.';
    article.insertBefore(failure,article.firstChild);
   };
   if(sources.length)img.src=sources[0];
   else{img.hidden=true;const failure=document.createElement('small');failure.textContent='이미지 주소가 지원되지 않습니다.';article.append(failure);}
   const site=document.createElement('span');site.className='wv-image-source-badge';
   site.textContent='출처: '+(result.source||'출처 미상')+(result.originSite?' · 원본 '+result.originSite:'');
   const rights=document.createElement('small');rights.className='wv-search-license';
   rights.textContent=(result.license||'라이선스 정보 확인 필요')+(result.author?' · 업로더 '+result.author:'');
   const save=document.createElement('button');save.type='button';save.textContent='이 이미지 저장';
   save.addEventListener('click',async()=>{
    if(!current(w)||imageBusy)return;
    save.disabled=true;$('wv-memory-search-status').textContent='이미지 파일을 가져오는 중…';
    try{
     const blob=await fetchImage(result);
     const image=new File([blob],result.title.replace(/^File:/,'').slice(0,100),{type:blob.type});
     image.source=(result.source||'Wikimedia Commons')+(result.originSite?' · 원본 '+result.originSite:'');image.sourceUrl=result.sourceUrl;image.license=result.license;image.author=result.author;
     await addFiles([image],w);
     $('wv-memory-search-status').textContent='기억 이미지로 저장했습니다.';
    }catch(error){$('wv-memory-search-status').textContent='저장하지 못했습니다: '+error.message;}
    finally{save.disabled=false;}
   });
   
   const origin=document.createElement('a');origin.className='wv-search-credit';origin.textContent='출처·라이선스 확인';
   const href=safeLink(result.sourceUrl);origin.hidden=!href;
   if(href){origin.href=href;origin.rel='noopener noreferrer';}
   article.append(img,site,rights,origin,save);destination.append(article);
  }
  destination.append(pagination());
 }

 const senseHints={
  bank:[[/강둑|강가|제방/,'river bank'],[/은행|금융/,'bank building']],
  bat:[[/박쥐/,'bat animal'],[/방망이|야구/,'baseball bat']],
  bark:[[/수피|나무껍질/,'tree bark'],[/짖/,'barking dog']],
  spring:[[/봄/,'spring flowers'],[/용수철|스프링/,'metal coil spring']],
  seal:[[/바다표범|물개/,'seal animal'],[/도장|봉인/,'wax seal']],
  match:[[/성냥/,'matchsticks'],[/경기|시합/,'sports match']],
  plant:[[/공장/,'industrial plant'],[/식물/,'green plant']]
 };
 function suggestImageQuery(w){
  const word=String(w.word||'').trim();
  const meaning=String(w.meaning||'');
  return senseHints[word.toLowerCase()]?.find(([re])=>re.test(meaning))?.[1]||word;
 }
 const pixabayKey=$('wv-memory-pixabay-key');
 const pixabayStatus=$('wv-memory-pixabay-status');
 const rememberPixabay=$('wv-memory-pixabay-remember');
 const pixabaySecure=location.origin==='https://appassets.androidplatform.net'
  && typeof globalThis.WordvillePixabaySecure?.getSavedKey==='function'
  ? globalThis.WordvillePixabaySecure:null;
 function restorePixabayKey(){
  if(!pixabaySecure){
   rememberPixabay.checked=false;rememberPixabay.disabled=true;
   pixabayStatus.textContent='이 환경에서는 암호화 자동 저장을 사용할 수 없습니다. 현재 실행 중에는 입력한 키로 검색할 수 있습니다.';
   return;
  }
  try{
   const saved=pixabaySecure.getSavedKey();
   if(saved){
    pixabayKey.value=saved;
    pixabayStatus.textContent='저장된 Pixabay 키를 자동으로 불러왔습니다. 다시 입력하지 않아도 검색할 수 있습니다.';
   }
  }catch(error){
   pixabayStatus.textContent='저장된 키를 불러오지 못했습니다. 연결 테스트 후 다시 저장해 주세요.';
  }
 }
 restorePixabayKey();
 rememberPixabay.addEventListener('change',()=>{
  if(rememberPixabay.checked){
   pixabayStatus.textContent='연결 테스트에 성공하면 키가 이 기기에 암호화 저장됩니다.';
   return;
  }
  if(!pixabaySecure)return;
  try{
   if(!pixabaySecure.clearSavedKey())throw Error('delete failed');
   pixabayStatus.textContent='저장된 키를 삭제했습니다. 현재 입력창의 키는 앱을 닫을 때까지 사용할 수 있습니다.';
  }catch(error){
   rememberPixabay.checked=true;
   pixabayStatus.textContent='키 삭제에 실패했습니다. 저장된 키 삭제 버튼을 다시 눌러주세요.';
  }
 });
 $('wv-memory-pixabay-clear').addEventListener('click',()=>{
  if(pixabaySecure){
   try{
    if(!pixabaySecure.clearSavedKey())throw Error('delete failed');
   }catch(error){pixabayStatus.textContent='키를 삭제하지 못했습니다. 다시 시도해 주세요.';return;}
  }
  pixabayKey.value='';rememberPixabay.checked=!!pixabaySecure;
  pixabayStatus.textContent='이 기기에 저장된 Pixabay 키와 현재 입력한 키를 삭제했습니다.';
 });
 function pixabayApiError(status){
  if(status===400||status===401||status===403)return 'Pixabay API 키를 확인하세요 (HTTP '+status+').';
  if(status===429)return 'Pixabay 요청 한도를 초과했습니다 (HTTP 429).';
  return 'Pixabay 서버 응답 '+status;
 }
 $('wv-memory-pixabay-test').addEventListener('click',async()=>{
  const status=pixabayStatus,button=$('wv-memory-pixabay-test');
  const key=pixabayKey.value.trim();
  if(!key){status.textContent='Pixabay API 키를 먼저 입력해 주세요.';pixabayKey.focus();return;}
  button.disabled=true;status.textContent='Pixabay 연결을 확인하는 중…';
  try{
   const params=new URLSearchParams({key,q:'flower',per_page:'3',safesearch:'true'});
   const response=await fetch('https://pixabay.com/api/?'+params,{credentials:'omit'});
   if(!response.ok)throw Error(pixabayApiError(response.status));
   const data=await response.json();
   if(!Array.isArray(data.hits))throw Error('Pixabay 응답 형식이 올바르지 않습니다.');
   if(rememberPixabay.checked&&pixabaySecure){
    let saved=false;
    try{saved=pixabaySecure.saveKey(key);}catch(error){saved=false;}
    status.textContent=saved?
     'Pixabay 연결 성공. API 키를 암호화 저장했습니다. 다음에 앱을 실행하면 자동 연결됩니다.':
     'Pixabay 연결 성공. 하지만 암호화 저장에 실패했습니다. 다시 시도해 주세요.';
   }else{
    status.textContent='Pixabay 연결 성공. 키는 저장되지 않았고 현재 실행 중에만 사용할 수 있습니다.';
   }
  }catch(error){
   status.textContent='연결 실패: '+(error.message||'네트워크 오류')+' · 키 또는 네트워크 연결을 확인하세요. 실패한 키는 저장하지 않았습니다.';
  }finally{button.disabled=false;}
 });
 // Each account's key stays in RAM or Android Keystore, never in localStorage or GitHub.
 const providerSecure=pixabaySecure&&typeof pixabaySecure.getProviderKey==='function'?pixabaySecure:null;
 function configurePhotoProvider(provider,label){
  const field=$('wv-memory-'+provider+'-key');
  const remember=$('wv-memory-'+provider+'-remember');
  const status=$('wv-memory-'+provider+'-status');
  const button=$('wv-memory-'+provider+'-test');
  const header=key=>({Authorization:provider==='unsplash'?'Client-ID '+key:key});
  const apiUrl=provider==='unsplash'?
   'https://api.unsplash.com/search/photos?query=flower&per_page=1':
   'https://api.pexels.com/v1/search?query=flower&per_page=1';
  if(!providerSecure){
   remember.checked=false;remember.disabled=true;
   status.textContent='이 환경에서는 키 자동 저장이 지원되지 않습니다. 현재 실행 중에는 입력한 키를 사용할 수 있습니다.';
  }else{
   try{
    const saved=providerSecure.getProviderKey(provider);
    if(saved){field.value=saved;status.textContent='저장된 '+label+' API 키를 자동으로 불러왔습니다.';}
   }catch{status.textContent=label+' API 키를 불러오지 못했습니다.';}
  }
  field.addEventListener('input',()=>searchCache.clear());
  remember.addEventListener('change',()=>{
   if(remember.checked){status.textContent='연결 테스트에 성공하면 키를 기기에 암호화 저장합니다.';return;}
   if(providerSecure&&!providerSecure.clearProviderKey(provider)){
    remember.checked=true;status.textContent='저장된 키를 삭제하지 못했습니다.';
   }else{status.textContent='저장된 키를 삭제했습니다. 현재 입력한 키는 계속 사용할 수 있습니다.';}
   searchCache.clear();
  });
  $('wv-memory-'+provider+'-clear').addEventListener('click',()=>{
   if(providerSecure&&!providerSecure.clearProviderKey(provider)){
    status.textContent='저장된 키를 삭제하지 못했습니다.';return;
   }
   field.value='';searchCache.clear();
   status.textContent=label+' API 키를 삭제했습니다.';
  });
  button.addEventListener('click',async()=>{
   const key=field.value.trim();
   if(!key){status.textContent=label+' API 키를 입력하세요.';field.focus();return;}
   button.disabled=true;status.textContent=label+' 연결 확인 중…';
   try{
    const response=await fetch(apiUrl,{credentials:'omit',headers:header(key)});
    if(!response.ok)throw Error(label+' 응답 '+response.status);
    const data=await response.json();
    if(!Array.isArray(provider==='unsplash'?data.results:data.photos))throw Error('응답 형식 오류');
    if(remember.checked&&providerSecure){
     if(!providerSecure.saveProviderKey(provider,key))throw Error('암호화 저장 실패');
     status.textContent=label+' 연결 성공. 이 기기에 암호화 저장하여 다음 실행부터 자동 연결합니다.';
    }else status.textContent=label+' 연결 성공. 현재 실행 중에만 사용합니다.';
    searchCache.clear();
   }catch(error){status.textContent='연결 실패: '+error.message+' · API 키와 네트워크를 확인하세요. 실패한 키는 저장하지 않았습니다.';}
   finally{button.disabled=false;}
  });
 }
 configurePhotoProvider('unsplash','Unsplash');
 configurePhotoProvider('pexels','Pexels');

 async function openverseResults(query,signal){
  // Anonymous access: send only the search term. Extra privileged parameters can
  // cause HTTP 401; 401 can also occur when Openverse rejects anonymous traffic.
  const params=new URLSearchParams({q:query});
  const response=await fetch('https://api.openverse.org/v1/images/?'+params,{signal,credentials:'omit'});
  if(!response.ok)throw Error(response.status===401?
   'Openverse 익명 검색 인증 거부 (HTTP 401)': 'Openverse 응답 '+response.status);
  const data=await response.json();
  if(!Array.isArray(data.results))throw Error('Openverse 검색 형식 오류');
  return data.results.filter(x=>!x.mature&&/^[a-f0-9-]{36}$/i.test(x.id||''))
   .slice(0,openversePageSize).map(x=>({
    id:x.id,title:x.title||query,
    thumbnail:'https://api.openverse.org/v1/images/'+x.id+'/thumb/',
    sourceUrl:safeLink(x.foreign_landing_url)||'https://openverse.org/image/'+x.id,
    license:[x.license?.toUpperCase(),x.license_version].filter(Boolean).join(' '),
    author:String(x.creator||'').slice(0,120),source:'Openverse',
    originSite:String(x.source||'').slice(0,70)
   }));
  }
 async function commonsResults(query,signal){
  const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
   gsrsearch:query,gsrnamespace:'6',gsrlimit:String(searchBatchSize),gsrsort:'relevance',
   prop:'imageinfo',iiprop:'url|mime|extmetadata|user',iiurlwidth:'800',origin:'*'});
  const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{signal,credentials:'omit'});
  if(!response.ok)throw Error('Commons 응답 '+response.status);
  const data=await response.json();
  if(data.error)throw Error(data.error.info||'Commons 검색 오류');
  return (Array.isArray(data.query?.pages)?data.query.pages:[])
   .sort((x,y)=>(x.index??0)-(y.index??0))
   .filter(x=>x.title&&types.has(x.imageinfo?.[0]?.mime)&&approvedMediaUrl(x.imageinfo?.[0]?.thumburl))
   .map(x=>({title:x.title,thumbnail:x.imageinfo[0].thumburl,
     sourceUrl:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(x.title.replace(/ /g,'_')),
     license:cleanMeta(x.imageinfo[0].extmetadata?.LicenseShortName?.value),
     author:cleanMeta(x.imageinfo[0].user),source:'Wikimedia Commons'}));
 }
 async function pixabayResults(query,signal){
  const key=pixabayKey.value.trim();
  if(!key)throw Error('Pixabay API 키가 등록되지 않았습니다.');
  const params=new URLSearchParams({key,q:query,image_type:'all',safesearch:'true',per_page:String(searchBatchSize)});
  const response=await fetch('https://pixabay.com/api/?'+params,{signal,credentials:'omit'});
  if(!response.ok)throw Error(pixabayApiError(response.status));
  const data=await response.json();
  return (Array.isArray(data.hits)?data.hits:[])
   .filter(x=>approvedMediaUrl(x.webformatURL)||approvedMediaUrl(x.previewURL))
   .map(x=>({title:x.tags||query,thumbnail:approvedMediaUrl(x.webformatURL)?x.webformatURL:x.previewURL,
     sourceUrl:'https://pixabay.com/photos/id-'+x.id+'/',
     license:'Pixabay Content License',author:String(x.user||''),source:'Pixabay'}));
 }
 async function unsplashResults(query,signal){
  const key=$('wv-memory-unsplash-key').value.trim();
  if(!key)throw Error('Unsplash API 키를 입력하세요.');
  const params=new URLSearchParams({query,per_page:'30',content_filter:'high'});
  const response=await fetch('https://api.unsplash.com/search/photos?'+params,
   {signal,credentials:'omit',headers:{Authorization:'Client-ID '+key}});
  if(!response.ok)throw Error('Unsplash 응답 '+response.status);
  const data=await response.json();
  if(!Array.isArray(data.results))throw Error('Unsplash 검색 형식 오류');
  return data.results.filter(x=>approvedMediaUrl(x.urls?.small||x.urls?.regular)
   &&safeLink(x.links?.html)&&x.links?.download_location)
   .slice(0,searchResultLimit).map(x=>({
    id:x.id,title:String(x.alt_description||x.description||query).slice(0,120),
    thumbnail:approvedMediaUrl(x.urls?.small)?x.urls.small:x.urls.regular,
    sourceUrl:safeLink(x.links.html),downloadLocation:x.links.download_location,
    license:'Unsplash License',author:String(x.user?.name||'').slice(0,120),source:'Unsplash'
   }));
 }
 async function pexelsResults(query,signal){
  const key=$('wv-memory-pexels-key').value.trim();
  if(!key)throw Error('Pexels API 키를 입력하세요.');
  const params=new URLSearchParams({query,per_page:'50'});
  const response=await fetch('https://api.pexels.com/v1/search?'+params,
   {signal,credentials:'omit',headers:{Authorization:key}});
  if(!response.ok)throw Error('Pexels 응답 '+response.status);
  const data=await response.json();
  if(!Array.isArray(data.photos))throw Error('Pexels 검색 형식 오류');
  return data.photos.filter(x=>approvedMediaUrl(x.src?.large||x.src?.medium)&&safeLink(x.url))
   .slice(0,searchResultLimit).map(x=>({
    id:x.id,title:String(x.alt||query).slice(0,120),
    thumbnail:approvedMediaUrl(x.src?.large)?x.src.large:x.src.medium,
    sourceUrl:safeLink(x.url),license:'Pexels License',
    author:String(x.photographer||'').slice(0,120),source:'Pexels'
   }));
 }
 let imageSearchController=null;
 // All providers run concurrently. One failing or a missing optional key
 // must never hide images returned by other websites.
 async function unifiedResults(query,signal){
  const jobs=[
   {name:'Openverse',load:()=>openverseResults(query,signal)},
   {name:'Wikimedia Commons',load:()=>commonsResults(query,signal)}
  ];
  const missing=[];
  const authenticated=[
   {id:'unsplash',name:'Unsplash',load:()=>unsplashResults(query,signal)},
   {id:'pexels',name:'Pexels',load:()=>pexelsResults(query,signal)},
   {id:'pixabay',name:'Pixabay',load:()=>pixabayResults(query,signal)}
  ];
  for(const provider of authenticated){
   if($('wv-memory-'+provider.id+'-key').value.trim())jobs.push(provider);
   else missing.push(provider.name+' 키 미등록');
  }
  const outcomes=await Promise.allSettled(jobs.map(job=>job.load()));
  if(signal.aborted)throw new DOMException('검색 취소됨','AbortError');
  const batches=[],details=[];
  for(let i=0;i<jobs.length;i++){
   const result=outcomes[i],name=jobs[i].name;
   if(result.status==='fulfilled'&&Array.isArray(result.value)){
    const list=result.value.filter(item=>item&&approvedMediaUrl(item.thumbnail));
    batches.push(list);details.push(name+' '+list.length+'장');
   }else{
    batches.push([]);
    const error=result.status==='rejected'?result.reason:null;
    const why=String(error?.message||'검색 실패').slice(0,95);
    details.push(name+' 오류 ('+why+')');
   }
  }
  details.push(...missing);
  const merged=[],used=new Set(),length=Math.max(0,...batches.map(batch=>batch.length));
  // Interleave providers so every source appears near the start of results.
  for(let i=0;i<length;i++){
   for(const batch of batches){
    const item=batch[i];if(!item)continue;
    const key=(safeLink(item.sourceUrl)||item.thumbnail).toLowerCase();
    if(used.has(key))continue;
    used.add(key);merged.push(item);
   }
  }
  return {results:merged,details};
 }
 async function search(w=active){
  if(!w)return;
  const query=$('wv-memory-search-query').value.trim().slice(0,120);
  if(!query){$('wv-memory-search-status').textContent='검색어를 입력하세요.';return;}
  const serial=++searchSerial,button=$('wv-memory-search-submit');
  imageSearchController?.abort();
  const controller=new AbortController();imageSearchController=controller;
  button.disabled=true;searchPage=0;queryResults=[];
  $('wv-memory-source-breakdown').textContent='';
  $('wv-memory-search-status').textContent='Openverse · Commons · 연결된 사진 사이트를 동시에 검색 중…';
  $('wv-memory-search-results').replaceChildren();
  try{
   const combined=await unifiedResults(query,controller.signal);
   if(serial!==searchSerial||!current(w))return;
   queryResults=combined.results;renderResults(w,combined.results);
   $('wv-memory-source-breakdown').textContent=combined.details.join(' · ');
   if(!combined.results.length)
    $('wv-memory-search-status').textContent='조회된 이미지가 없습니다. 검색어를 바꾸거나 이미지 사이트 API 키 등록 상태를 확인하세요.';
  }catch(error){
   if(serial===searchSerial&&current(w)&&error.name!=='AbortError')
    $('wv-memory-search-status').textContent='이미지 통합 검색 오류: '+error.message+' · 검색어 또는 인터넷 연결을 확인하세요.';
  }finally{
   if(serial===searchSerial){button.disabled=false;imageSearchController=null;}
  }
 }

 $('wv-memory-search-toggle').addEventListener('click',()=>{
  const panel=$('wv-memory-search-panel');panel.hidden=!panel.hidden;
  $('wv-memory-search-toggle').setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden)$('wv-memory-search-query').focus();
 });
 $('wv-memory-search-form').addEventListener('submit',event=>{event.preventDefault();search();});
 $('wv-memory-open-archive').addEventListener('click',()=>{
  const modal=$('word-dialog');
  returnToCard=active?{
   id:active.id, scrollTop:modal.scrollTop,
   meaningShown:!$('detail-meaning').hidden,
   examplesOpen:!!$('word-examples-details')?.open,
   usageOpen:!!$('wv-word-usage')?.open,
   dictionaryOpen:!$('wv-dictionary-editor')?.hidden
  }:null;
  backLabel();
  modal.close();active=null;clear();showImage(null);
  globalThis.WordvilleShell?.activate('gallery');
 });
 $('wv-gallery-back').addEventListener('click',async()=>{
  const state=returnToCard;
  returnToCard=null;
  globalThis.WordvilleShell?.activate('learn');
  if(state){
   const word=words.find(w=>w.id===state.id);
   if(word){
    await openWord(word);
    if(state.meaningShown&&$('detail-meaning').hidden)$('reveal').click();
    if($('word-examples-details'))$('word-examples-details').open=state.examplesOpen;
    if($('wv-word-usage'))$('wv-word-usage').open=state.usageOpen;
    if(state.dictionaryOpen&&$('wv-dictionary-editor')?.hidden)
     $('wv-dictionary-toggle')?.click();
    $('word-dialog').scrollTop=state.scrollTop;
    $('wv-memory-open-archive').focus({preventScroll:true});
    return;
   }
  }
  $('search')?.focus({preventScroll:true});
 });
 $('wv-gallery-date').addEventListener('change',renderArchive);
 // Refresh also asks the server for the latest shared list right away.
 $('wv-gallery-refresh').addEventListener('click',()=>{shared?.sync(true);renderArchive();});
 function clear(){
  searchSerial++;imageSearchController?.abort();selectedId=null;wordItems=[];queryResults=[];searchPage=0;
  revoked(wordUrls);
  $('wv-memory-photo-list').replaceChildren();
  $('wv-memory-search-results').replaceChildren();
 }

 // Shared library: account panel summary and the retry button of one photo.
 const publishOne=$('wv-shared-publish-one');
 const sharedState=$('wv-shared-state'),sharedMessage=$('wv-shared-message');
 function describeAccount(){
  const on=sharedOn();
  sharedState.hidden=!on;$('wv-cloud-intro').hidden=on;
  if(!on)return;
  sharedState.textContent='공용 이미지 '+shared.count+'장 · 모든 기기에서 로그인 없이 같은 이미지를 봅니다.';
  $('cloud-status').textContent=cloudUser?'로그인됨 · 모든 기기에서 공유 중':'로그인 없이 모든 기기에서 공유 중';
 }
 publishOne.addEventListener('click',async()=>{
  const w=active,item=wordItems.find(x=>x.id===selectedId);
  if(!w||!item||item.shared||imageBusy||!canEdit())return;
  imageLock(true);publishOne.disabled=true;
  $('detail-status').textContent='공용 보관함에 올리는 중…';
  try{
   const result=await publish([item]);
   if(current(w)){
    if(result.done){
     const copy=(await wordPhotos(w)).find(x=>x.shared&&x.originId===item.id);
     await showSelected(w,copy||firstChoice(w,await wordPhotos(w)));
     $('detail-status').textContent='공용 보관함에 올렸습니다. 모든 기기에서 보입니다.';
    }else $('detail-status').textContent='공용 보관함에 올리지 못했습니다'+(result.reason?': '+result.reason:'.');
   }
   await renderArchive();
  }catch(error){if(current(w))$('detail-status').textContent=error.message;}
  finally{imageLock(false);publishOne.disabled=false;}
 });
 document.addEventListener('wordville-auth',describeAccount);
 // Photos of the account were just saved on this device.
 document.addEventListener('wordville-photos-arrived',()=>{if(!$('wv-gallery-view').hidden)renderArchive();});
 window.addEventListener('online',()=>{shared?.sync(true);publishDevicePhotos();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)publishDevicePhotos();});
 // The shared list changed: repaint what is on screen.
 document.addEventListener('wordville-shared-changed',async()=>{
  describeAccount();publishDevicePhotos();
  const w=active;
  if(w&&current(w)&&!imageBusy){
   const items=await wordPhotos(w);
   if(current(w)&&!imageBusy){
    if(selectedId&&items.some(x=>x.id===selectedId))await renderWord(w);
    else await showSelected(w,firstChoice(w,items));
   }
  }
  if(!$('wv-gallery-view').hidden)await renderArchive();
 });
 describeAccount();

 globalThis.WordvilleGallery={mount,addFiles,removeCurrent,clear,renderArchive,
  // The private single-image sync button is not needed with the shared library.
  isPrimarySelected:()=>!!active&&selectedId===key(active)&&!sharedOn(),
  get selectedId(){return selectedId;},
  getAll:all};
})();
