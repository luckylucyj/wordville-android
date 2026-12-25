/* Pure rules for the shared memory-image library: no DOM, network or storage. */
(function(root){
 'use strict';
 const EXTENSIONS={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'};
 const MAX_BYTES=5*1024*1024;
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
 const SHA256=/^[0-9a-f]{64}$/;
 const text=(value,limit)=>typeof value==='string'?value.slice(0,limit):'';
 const isDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
 // "My device" describes the uploader's device, so other devices show the
 // neutral shared label instead. Attribution such as "Wikimedia Commons" is kept.
 const DEVICE_SOURCES=['내 기기','기기 이미지','기존 저장 이미지'];
 const SHARED_SOURCE='공용 이미지';
 const sharedSource=value=>{const source=text(value,200);return DEVICE_SOURCES.includes(source)?'':source;};
 function validFile(file){
  return !!file&&Object.hasOwn(EXTENSIONS,file.type)&&Number.isInteger(file.size)&&file.size>0&&file.size<=MAX_BYTES;
 }
 // One immutable file per photo: a replacement is always a new photo id.
 function objectPath(id,type){
  if(!UUID.test(id)||!Object.hasOwn(EXTENSIONS,type))throw new Error('공용 이미지 경로를 만들 수 없습니다.');
  return 'photos/'+id+'.'+EXTENSIONS[type];
 }
 // The list is readable by anyone, so a row is used only when every field fits.
 function normalize(row){
  if(!row||typeof row!=='object')return null;
  const id=typeof row.id==='string'?row.id.toLowerCase():'';
  if(!UUID.test(id)||!Object.hasOwn(EXTENSIONS,row.mime_type))return null;
  if(typeof row.word_id!=='string'||!row.word_id||row.word_id.length>200)return null;
  if(!Number.isInteger(row.byte_size)||row.byte_size<1||row.byte_size>MAX_BYTES)return null;
  if(row.object_path!==objectPath(id,row.mime_type))return null;
  return {
   id:'shared:'+id,sharedId:id,shared:true,wordId:row.word_id,
   path:row.object_path,type:row.mime_type,size:row.byte_size,
   savedAt:isDate(row.saved_at)?new Date(row.saved_at).toISOString():null,
   source:sharedSource(row.source)||SHARED_SOURCE,sourceUrl:text(row.source_url,2000),
   license:text(row.license,200),author:text(row.author,200),
   primary:row.is_primary===true,originId:text(row.origin_id,400),
   checksum:SHA256.test(row.checksum)?row.checksum:'',deleted:!!row.deleted_at
  };
 }
 // Newest first, photos without a known date last, and a stable order for ties.
 function order(items){
  return [...items].sort((a,b)=>(b.savedAt||'').localeCompare(a.savedAt||'')||a.id.localeCompare(b.id));
 }
 function index(rows){
  const items=[],seen=new Set();
  for(const row of Array.isArray(rows)?rows:[]){
   const item=normalize(row);
   if(item&&!seen.has(item.id)){seen.add(item.id);items.push(item);}
  }
  return order(items);
 }
 const same=(a,b)=>a.length===b.length&&a.every((item,i)=>item.id===b[i].id&&item.deleted===b[i].deleted);
 function forWord(items,wordIds){
  const wanted=new Set(wordIds);
  return items.filter(item=>wanted.has(item.wordId));
 }
 // The same picture of the same word, whichever device it came from.
 const twin=(items,wordId,checksum)=>checksum?items.find(item=>item.wordId===wordId&&item.checksum===checksum)||null:null;
 // A device photo that was already copied to the shared library is shown once.
 // Deleted photos count too, so that a leftover device copy does not come back.
 function isPublished(items,record){
  const size=record?.blob?.size;
  if(typeof record?.id!=='string'||!record.id||!Number.isInteger(size))return false;
  return items.some(item=>item.originId===record.id&&item.size===size);
 }
 // The photo a word card opens with.
 function preferred(sharedItems,localItems,primaryKey){
  return sharedItems.find(item=>item.primary)||sharedItems[0]||
   localItems.find(item=>item.id===primaryKey)||localItems[0]||null;
 }
 function insertRow(id,wordId,file,meta={}){
  if(typeof wordId!=='string'||!wordId||wordId.length>200)throw new Error('단어 정보가 올바르지 않습니다.');
  if(!validFile(file))throw new Error('5MB 이하 PNG·JPG·WebP·GIF 이미지만 올릴 수 있습니다.');
  // null keeps "date unknown" for photos saved before dates were recorded.
  const savedAt=meta.savedAt===null?null:isDate(meta.savedAt)?new Date(meta.savedAt).toISOString():new Date().toISOString();
  return {
   id,word_id:wordId,object_path:objectPath(id,file.type),mime_type:file.type,byte_size:file.size,
   saved_at:savedAt,source:sharedSource(meta.source),source_url:text(meta.sourceUrl,2000),
   license:text(meta.license,200),author:text(meta.author,200),
   is_primary:meta.primary===true,origin_id:text(meta.originId,400)||null,
   checksum:SHA256.test(meta.checksum)?meta.checksum:null
  };
 }
 const api={EXTENSIONS,MAX_BYTES,validFile,objectPath,normalize,order,index,same,forWord,twin,isPublished,preferred,insertRow};
 root.WordvilleSharedModel=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
