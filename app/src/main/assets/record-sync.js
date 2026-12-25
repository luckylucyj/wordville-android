/* The same learning records on every device, without signing in.
 * One shared document on the server (server/shared-images.sql) is combined with
 * this device's records by record-merge-model.js; nobody's changes are dropped.
 * Until that SQL has been applied, `active` stays false and records stay on the
 * device exactly as before. Photos travel through shared-gallery.js instead.
 */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const M=globalThis.WordvilleRecordMerge,backup=globalThis.WordvilleBackup,device=backup.device;
 const client=globalThis.WordvilleSharingAllowed?.(globalThis.WordvilleCloudConfig?.url)?globalThis.WordvilleCloud:null;
 const ENABLED_KEY='wordville.record-sync.enabled.v1',STATE='shared';
 const EMPTY=Object.freeze({learning:{},entries:[],events:[],deleted:{}});
 const CHANGE_DELAY=5000,RETRY_DELAY=60000,PROBE_GAP=300000;
 const panel=$('wv-sync-panel'),status=$('wv-sync-state'),button=$('wv-sync-now');
 let enabled=false,running=null,queued='',timer=null,dirty=false,nextProbe=0;
 try{enabled=localStorage.getItem(ENABLED_KEY)==='1';}catch{}

 const say=text=>{status.textContent=text;};
 const when=at=>new Date(at||Date.now()).toLocaleString('ko-KR');
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function present(){panel.hidden=!enabled;}

 // The database refuses NUL and half emoji (left by a length limit) in text.
 const BROKEN=/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]|\0/g;
 const storable=doc=>JSON.parse(JSON.stringify(doc),(_key,value)=>typeof value==='string'?value.replace(BROKEN,x=>x.length===2?x:''):value);
 async function call(name,values){
  const {data,error,status:code}=await client.rpc(name,values);
  if(error||!data||!Number.isSafeInteger(data.version)){
   const problem=new Error(String(error?.message||'서버 응답이 올바르지 않습니다.').slice(0,160));
   problem.missing=code===404;throw problem;
  }
  return data;
 }

 // reason: 'start' | 'resume' | 'change' | 'hidden' | 'manual'
 async function run(reason){
  await globalThis.WordvilleStudy?.ready;
  for(let i=0;device.busy&&i<100;i++)await wait(200);
  if(globalThis.WordvilleRestoring)return;
  const saved=await device.readState(STATE);
  const revision=device.revision,fields=device.fieldsNow();
  const snapshot=await backup.deviceSnapshot(false),local=device.cleanRecords(snapshot);
  // "sent": a save was started, but its answer never arrived.
  const certain=!!saved?.doc&&!saved.sent&&!saved.applying,known=certain&&!saved.pending?saved.version:0;
  // Merely turning a page is saved together with the next real change, or on leaving.
  if(reason==='change'&&certain&&M.difference(saved.doc,local)!=='records'&&!(saved.pending&&device.calm()))return;
  let head=await call('wordville_records_load',{known_version:known});
  const id=await device.deviceId(),agreed=device.agreedRecords(saved,head.doc,id);
  // A device without any records simply takes over everything, settings included,
  // also when its very first save went out before it could take them over.
  const unused=!saved?.doc&&!backup.hasRecords(snapshot),base=unused?local:agreed;
  if(!enabled){enabled=true;try{localStorage.setItem(ENABLED_KEY,'1');}catch{}}
  present();
  if(known&&head.version===known&&M.difference(base,local)==='none'){dirty=device.revision!==revision;say('모든 기록이 저장되어 있습니다 · '+when(head.saved_at));return;}
  let remote=head.doc?device.cleanRecords(head.doc):known&&head.version===known?base:EMPTY,merged,state={...saved};
  for(let attempt=0;;attempt++){
   merged=M.merge(base,{...local,deleted:base?.deleted},remote);
   if(head.version&&M.difference(merged,remote)==='none'&&M.same(merged.deleted,remote.deleted))break;
   const number=crypto.randomUUID();
   state={...state,sent:{id:number,doc:{...local,deleted:merged.deleted}}};
   await device.writeState(STATE,state);
   const answer=await call('wordville_records_save',{expected_version:head.version,new_doc:storable(device.signed(merged,head.doc,id,number))});
   if(answer.saved){head=answer;break;}
   // Another device saved first: combine with its version and try again.
   if(attempt>=5)throw new Error('다른 기기가 동시에 저장하고 있습니다.');
   head=answer;remote=answer.doc?device.cleanRecords(answer.doc):EMPTY;
  }
  const incoming=M.difference(local,merged),now={version:head.version,savedAt:head.saved_at};
  const untouched=()=>device.revision===revision&&device.fieldsNow()===fields&&!device.busy&&!globalThis.WordvilleRestoring;
  if(incoming==='records'&&untouched()&&(reason==='manual'||(document.visibilityState==='visible'&&device.calm(unused)&&device.mayReload()))){
   device.muted=true;
   let applied=false;
   try{
    const applying=crypto.randomUUID();
    await device.writeState(STATE,{...state,applying:{...merged,id:applying}});
    applied=await device.applyRecords(merged,local,{id:applying,fields});
    if(applied)await device.writeState(STATE,{...now,doc:merged,pending:false});
   }catch(error){
    device.muted=false;
    // Already written: opening again finishes it ("applying").
    if(globalThis.WordvilleRestoring)return device.reload();
    throw error;
   }
   if(applied){
    say('다른 기기의 기록을 불러왔습니다. 화면을 새로 불러옵니다.');
    device.reload();
    return;
   }
   device.muted=false;
  }
  // Still an unused device: try again shortly instead of treating what the app
  // itself has just stored as this person's choices.
  if(unused&&incoming==='records'){dirty=true;later(1000);return;}
  await device.writeState(STATE,{...now,doc:{...local,deleted:merged.deleted},pending:incoming!=='none'});
  dirty=device.revision!==revision||device.fieldsNow()!==fields;
  say(incoming==='records'?'저장했습니다 · 다른 기기의 새 기록은 앱을 다시 열거나 아래 버튼을 누르면 불러옵니다.':'모든 기록이 저장되어 있습니다 · '+when(head.saved_at));
 }

 function sync(reason='manual'){
  if(!client||!device)return Promise.resolve();
  if(!enabled&&reason!=='manual'&&Date.now()<nextProbe)return Promise.resolve();
  if(running){queued=reason==='manual'||!queued?reason:queued;return running;}
  if(timer){clearTimeout(timer);timer=null;}
  if(reason==='manual')say('저장하고 불러오는 중…');
  button.disabled=true;
  running=run(reason).catch(error=>{
   // Not set up on the server yet: ask again only now and then.
   if(error.missing&&!enabled){nextProbe=Date.now()+PROBE_GAP;return;}
   say('아직 저장하지 못했습니다. 기록은 이 기기에 있으며 자동으로 다시 시도합니다 · '+(navigator.onLine===false?'인터넷에 연결되어 있지 않습니다.':error.message));
   later(RETRY_DELAY);
  }).finally(()=>{
   running=null;button.disabled=false;
   if(globalThis.WordvilleRestoring)return;
   const next=queued;queued='';
   if(next)sync(next);
   else if(dirty&&!timer)later(CHANGE_DELAY);
  });
  return running;
 }
 function later(delay){
  if(timer)clearTimeout(timer);
  timer=setTimeout(()=>{timer=null;sync('change');},delay);
 }
 function changed(){
  if(globalThis.WordvilleRestoring)return;
  dirty=true;
  if(!running)later(CHANGE_DELAY);
 }
 for(const type of ['wordville-record-changed','wordville-language-changed','wordville-board-notices-changed'])document.addEventListener(type,changed);
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(dirty)sync('hidden');}
  else sync('resume');
 });
 window.addEventListener('online',()=>sync('resume'));
 button.addEventListener('click',()=>sync('manual'));
 present();
 if(enabled)say('기록을 확인하는 중…');
 sync('start');

 globalThis.WordvilleRecordSync={sync,get active(){return enabled;}};
})();
