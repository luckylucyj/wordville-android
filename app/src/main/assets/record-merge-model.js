/* Combines the records of two devices without losing either side.
 * Pure functions: no storage, network or screen access.
 *
 * Every merge takes three inputs: `base` (what this device and the server last
 * agreed on, or null the first time), `local` and `remote`. A value that only
 * one side changed since the base wins; when both changed it, the rule for that
 * kind of record decides. Counters such as XP add up what each side earned since
 * the base, and use the larger total when there is no base, so nothing is
 * counted twice.
 */
(function(root){
 'use strict';
 const DAY=86400000,INTERVALS=[1,3,7,14,30];
 const LEARNING='wordville.rebuilt.v1',WORD_TAB='wordville.word-tab.view.v1',LAST_TAB='wordville.last-learning-tab.v1';
 const SENTENCES='wordville.sentences.v1',SOLO='wordville.solo-learning.v1',SOCIAL='wordville.resident-social.v1';
 const ROOM='wordville_room_v1',QUEUE='wordville.canvas.queue.v1',VOCAB_OVERRIDES='wordville.vocab-overrides.v1';
 // What an unused device holds. Counting from zero is only right when the last
 // agreed state is known; otherwise the larger total is used.
 const UNUSED={[LEARNING]:'{"version":1,"xp":0,"coins":0,"reviews":{},"concepts":[]}',[SOLO]:'{"version":1,"earned":0}'};
 // Differences in these alone never interrupt someone who is using the app.
 const VIEW_KEYS=new Set([WORD_TAB,LAST_TAB,QUEUE]);

 const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 function canonical(v){
  if(Array.isArray(v))return '['+v.map(x=>canonical(x===undefined?null:x)).join(',')+']';
  if(plain(v))return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return v===undefined?'undefined':JSON.stringify(v);
 }
 const same=(a,b)=>a===b||canonical(a)===canonical(b);
 const parse=raw=>{if(typeof raw!=='string'||!raw)return undefined;try{return JSON.parse(raw);}catch{return undefined;}};
 const time=v=>{const t=typeof v==='number'?v:Date.parse(v||'');return Number.isFinite(t)?t:0;};
 const list=v=>Array.isArray(v)?v:[];
 const object=v=>plain(v)?v:{};
 const number=v=>Number.isFinite(v)?v:0;

 // The side that changed alone wins; otherwise `both` decides.
 function pick(base,local,remote,both){
  if(same(local,remote))return local;
  if(base!==undefined){
   if(same(local,base))return remote;
   if(same(remote,base))return local;
  }
  if(local===undefined)return remote;
  if(remote===undefined)return local;
  return both(base,local,remote);
 }
 const keepLocal=(_base,local)=>local;
 function byKey(base,local,remote,both){
  const result={};
  for(const key of new Set([...Object.keys(local),...Object.keys(remote)])){
   const value=pick(has(base,key)?base[key]:undefined,has(local,key)?local[key]:undefined,has(remote,key)?remote[key]:undefined,both);
   if(value!==undefined)result[key]=value;
  }
  return result;
 }
 // Settings-like JSON: nested objects merge key by key, anything else is one value.
 function generic(base,local,remote){
  if(plain(local)&&plain(remote))return byKey(object(base),local,remote,generic);
  return local;
 }
 function counter(base,local,remote){
  local=number(local);remote=number(remote);
  return Number.isFinite(base)?Math.max(0,local+remote-base):Math.max(local,remote);
 }
 // XP and the like only ever grow, so a smaller number is a damaged or old copy.
 function growing(base,local,remote){
  local=number(local);remote=number(remote);
  return Number.isFinite(base)?base+Math.max(0,local-base)+Math.max(0,remote-base):Math.max(local,remote);
 }
 // Lists of plain values (ids): keep additions from both sides, honour removals.
 function set(base,local,remote){
  const known=Array.isArray(base)?new Set(base.map(canonical)):null;
  const ours=new Set(list(local).map(canonical)),theirs=new Set(list(remote).map(canonical));
  const kept=list(local).filter(x=>theirs.has(canonical(x))||!known?.has(canonical(x)));
  return [...kept,...list(remote).filter(x=>!ours.has(canonical(x))&&!known?.has(canonical(x)))];
 }

 // `due` is "answered at + interval", so the moment of the answer can be recovered.
 function reviewedAt(review){
  if(!plain(review))return 0;
  if(review.correct===undefined)return number(review.due);
  const interval=review.correct?(INTERVALS[Math.min(Math.max(number(review.streak),1),5)-1])*DAY:600000;
  return number(review.due)-interval;
 }
 function review(base,local,remote){
  const newest=reviewedAt(remote)>reviewedAt(local)?remote:local;
  return {...newest,attempts:growing(base?.attempts,local.attempts,remote.attempts)};
 }
 const validLearning=s=>plain(s)&&s.version===1&&Number.isFinite(s.xp)&&s.xp>=0&&Number.isFinite(s.coins)&&s.coins>=0&&plain(s.reviews)&&Array.isArray(s.concepts);
 function learning(base,local,remote){
  const known=validLearning(base),before=known?base:{};
  const concepts=new Map();
  for(const item of [...local.concepts,...remote.concepts])if(item?.key&&!concepts.has(item.key))concepts.set(item.key,item);
  return {...generic(before,local,remote),version:1,
   xp:growing(before.xp,local.xp,remote.xp),coins:counter(before.coins,local.coins,remote.coins),
   reviews:byKey(object(before.reviews),local.reviews,remote.reviews,(b,l,r)=>review(b||(known?{attempts:0}:undefined),l,r)),concepts:[...concepts.values()]};
 }

 function sentences(base,local,remote,deleted){
  const before=new Map(list(base).filter(x=>x?.id).map(x=>[x.id,x]));
  const ours=new Map(list(local).filter(x=>x?.id).map(x=>[x.id,x])),theirs=new Map(list(remote).filter(x=>x?.id).map(x=>[x.id,x]));
  const result=[];
  for(const id of new Set([...ours.keys(),...theirs.keys()])){
   const item=pick(before.get(id),ours.get(id),theirs.get(id),(_b,l,r)=>time(r.updatedAt)>time(l.updatedAt)?r:l)||ours.get(id)||theirs.get(id);
   // An edit made after the deletion brings the sentence back.
   if(has(deleted,id)&&time(item.updatedAt)<=time(deleted[id]))continue;
   result.push(item);
  }
  return result.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,500);
 }

 function solo(base,local,remote){
  const before=object(base),zero=plain(base)?0:undefined;
  const stats=byKey(object(before.stats),object(local.stats),object(remote.stats),(b,l,r)=>({...generic(b,l,r),
   plays:growing(b?.plays??zero,l.plays,r.plays),correct:growing(b?.correct??zero,l.correct,r.correct),best:Math.max(number(l.best),number(r.best))}));
  const learned=set(before.learned,local.learned,remote.learned);
  const mistakes=byKey(object(before.mistakes),object(local.mistakes),object(remote.mistakes),(b,l,r)=>counter(b??zero,l,r));
  const today=(local.date||'')===(remote.date||'')?{
   date:local.date||'',
   dailyCorrect:counter(before.date===local.date?before.dailyCorrect:0,local.dailyCorrect,remote.dailyCorrect),
   dailyBonus:!!(local.dailyBonus||remote.dailyBonus)
  }:(local.date||'')>(remote.date||'')?
   {date:local.date,dailyCorrect:local.dailyCorrect,dailyBonus:local.dailyBonus}:
   {date:remote.date,dailyCorrect:remote.dailyCorrect,dailyBonus:remote.dailyBonus};
  return {...generic(before,local,remote),stats,learned,mistakes,
   frames:set(before.frames,local.frames,remote.frames).slice(-4),
   owned:set(before.owned,local.owned,remote.owned),placed:set(before.placed,local.placed,remote.placed),
   wallpapers:set(before.wallpapers,local.wallpapers,remote.wallpapers),
   earned:growing(before.earned,local.earned,remote.earned),...today};
 }
 function social(base,local,remote){
  const talks=new Map();
  for(const talk of [...list(remote.talks),...list(local.talks)])if(plain(talk))talks.set(canonical(talk),talk);
  const merged=generic(object(base),{...local,talks:0},{...remote,talks:0});
  // Stable sort: talks of one day keep the order in which they were recorded.
  merged.talks=[...talks.values()].sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))).slice(-120);
  return merged;
 }
 function room(base,local,remote){
  const unlocked=new Map();
  for(const item of [...list(local.unlocked),...list(remote.unlocked)])if(item?.id&&!unlocked.has(item.id))unlocked.set(item.id,item);
  return {...generic(object(base),local,remote),unlocked:[...unlocked.values()]};
 }
 // Opening the app saves the view too. Without a common past, that untouched view
 // is nobody's choice, however recent it is.
 const untouchedView=v=>!v.day&&!v.search&&!v.page&&!v.pdf&&(!v.status||v.status==='all');
 const wordView=(base,local,remote)=>{
  if(!base&&untouchedView(local)!==untouchedView(remote))return untouchedView(local)?remote:local;
  return number(remote.savedAt)>number(local.savedAt)?remote:local;
 };

 function vocabOverrides(base,local,remote){
  const b=object(base),l=object(local),r=object(remote);
  const removed={...object(b.removed)};
  for(const side of [object(l.removed),object(r.removed)]){
   for(const [id,ts] of Object.entries(side))if(number(ts)>number(removed[id]))removed[id]=number(ts);
  }
  const mergeMap=bucket=>{
   const bm=object(b[bucket]),lm=object(l[bucket]),rm=object(r[bucket]),out={};
   for(const id of new Set([...Object.keys(lm),...Object.keys(rm)])){
    const picked=pick(has(bm,id)?bm[id]:undefined,has(lm,id)?lm[id]:undefined,has(rm,id)?rm[id]:undefined,
     (_b,lv,rv)=>number(rv?.updatedAt)>number(lv?.updatedAt)?rv:lv);
    if(!picked)continue;
    if(has(removed,id)&&number(removed[id])>=number(picked.updatedAt))continue;
    out[id]=picked;
   }
   return out;
  };
  return {version:1,additions:mergeMap('additions'),edits:mergeMap('edits'),removed};
 }

 // One localStorage value. A missing value never erases the other side's.
 function setting(key,baseRaw,localRaw,remoteRaw,deleted){
  if(!remoteRaw||localRaw===remoteRaw&&!(key in UNUSED))return localRaw||remoteRaw||'';
  if(!localRaw)return remoteRaw;
  const base=parse(baseRaw),local=parse(localRaw),remote=parse(remoteRaw);
  if(remote===undefined||local===undefined){
   if(remote===undefined&&local===undefined)return baseRaw&&localRaw===baseRaw?remoteRaw:localRaw; // plain text settings
   return remote===undefined?localRaw:remoteRaw; // one side is damaged
  }
  let merged;
  if(key===SENTENCES)merged=sentences(base,local,remote,deleted);
  else if(key===VOCAB_OVERRIDES)merged=vocabOverrides(base,local,remote);
  else if(key===LEARNING){
   if(!validLearning(remote))return localRaw;
   if(!validLearning(local))return remoteRaw;
   // Not pick(): two equal totals can come from different gains.
   merged=learning(base,local,remote);
  }else{
   const rule={[SOLO]:solo,[SOCIAL]:social,[ROOM]:room,[WORD_TAB]:wordView}[key];
   const usable=rule&&plain(local)&&plain(remote)?rule:Array.isArray(local)&&Array.isArray(remote)?set:generic;
   merged=usable===solo?solo(base,local,remote):pick(base,local,remote,usable);
  }
  return same(merged,local)?localRaw:same(merged,remote)?remoteRaw:JSON.stringify(merged);
 }

 // Notes are never deleted by the app, so a missing note is only "not seen yet".
 const STATUS_FIELDS=['status','hasStatus','legacyStatus','statusChangedAt'];
 function note(base,local,remote){
  const newest=time(remote.updatedAt)>time(local.updatedAt)?remote:local;
  const latestStatus=time(remote.statusChangedAt)>time(local.statusChangedAt)?remote:local;
  const result={...newest};
  for(const field of new Set([...Object.keys(local),...Object.keys(remote)])){
   if(STATUS_FIELDS.includes(field))continue;
   result[field]=pick(base?.[field],local[field],remote[field],(_b,l,r)=>{
    // Written text beats an empty field; two texts: the note saved last.
    if(typeof l==='string'&&typeof r==='string'&&!l.trim()!==!r.trim())return l.trim()?l:r;
    return newest[field];
   });
  }
  const status=pick(base&&STATUS_FIELDS.map(f=>base[f]),STATUS_FIELDS.map(f=>local[f]),STATUS_FIELDS.map(f=>remote[f]),
   (_b,l,r)=>!!local.hasStatus!==!!remote.hasStatus?(local.hasStatus?l:r):latestStatus===local?l:r);
  STATUS_FIELDS.forEach((field,i)=>{if(status[i]!==undefined)result[field]=status[i];});
  result.updatedAt=time(remote.updatedAt)>time(local.updatedAt)?remote.updatedAt:local.updatedAt;
  return result;
 }
 function entries(base,local,remote){
  const index=items=>new Map(list(items).filter(x=>x?.key).map(x=>[x.key,x]));
  const before=index(base),ours=index(local),theirs=index(remote),result=[];
  for(const key of new Set([...ours.keys(),...theirs.keys()])){
   const l=ours.get(key),r=theirs.get(key);
   result.push(!l?r:!r?l:pick(before.get(key),l,r,note));
  }
  return result.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 }
 // The numeric id differs on every device, so an event is identified by its content.
 const eventKey=e=>[e.key,e.occurredAt,e.recordedAt||'',e.to].join('|');
 function events(local,remote){
  const result=new Map();
  for(const event of [...list(local),...list(remote)]){
   if(!event?.key)continue;
   const {id:_id,...content}=event,key=eventKey(event);
   if(!result.has(key))result.set(key,content);
  }
  return [...result.values()].sort((a,b)=>time(a.occurredAt)-time(b.occurredAt)||time(a.recordedAt)-time(b.recordedAt)||(eventKey(a)<eventKey(b)?-1:1));
 }

 // Deletions travel as "id → time", because a missing item may simply be unknown.
 function deletions(base,local,remote,now=Date.now()){
  const result={};
  for(const kind of ['sentences','photos']){
   const known={...object(base?.deleted?.[kind])};
   for(const side of [local,remote])
    for(const [id,at] of Object.entries(object(side?.deleted?.[kind])))if(time(at)>time(known[id]))known[id]=at;
   result[kind]=known;
  }
  const mark=(kind,before,current)=>{
   const present=new Set(current);
   // Everything gone at once is a cleared device, not many deletions.
   if(!present.size&&before.length>1)return;
   for(const id of before)if(!present.has(id)&&!has(result[kind],id))result[kind][id]=new Date(now).toISOString();
  };
  if(base){
   const ids=doc=>list(parse(doc.learning?.[SENTENCES])).map(x=>x?.id).filter(Boolean);
   mark('sentences',ids(base),ids(local));
   if(Array.isArray(local.photoIds))mark('photos',list(base.photoIds),local.photoIds);
  }
  for(const kind of Object.keys(result)){
   const recent=Object.entries(result[kind]).sort((a,b)=>time(b[1])-time(a[1])).slice(0,2000);
   result[kind]=Object.fromEntries(recent);
  }
  return result;
 }

 // Record document: {learning:{key:text}, entries, events, deleted}. Photo files
 // are handled by the caller; only their deletions are decided here.
 function merge(base,local,remote,now){
  // base.counters===false: the totals of this base are already counted elsewhere.
  const deleted=deletions(base,local,remote,now),unused=base&&base.counters!==false?UNUSED:{},merged={};
  const keys=new Set([...Object.keys(object(local.learning)),...Object.keys(object(remote.learning))]);
  for(const key of keys)merged[key]=setting(key,base?.learning?.[key]||unused[key],local.learning?.[key],remote.learning?.[key],deleted.sentences);
  return {learning:merged,entries:entries(base?.entries,local.entries,remote.entries),events:events(local.events,remote.events),deleted};
 }
 // Residents walk around and meet each other while the town is open. That is kept,
 // but it is not something this person did: it never interrupts anyone and does
 // not make a new device a used one.
 function ownSocial(value){
  const {pairs,talks,...rest}=object(value);
  const own=Object.fromEntries(Object.entries(rest).filter(([,v])=>!plain(v)||Object.keys(v).length>0));
  return {...own,talks:list(talks).filter(talk=>talk?.type!=='residents')};
 }
 function usedSocial(raw){const own=ownSocial(parse(raw));return Object.keys(own).length>1||own.talks.length>0;}
 const comparable=doc=>({
  learning:Object.fromEntries(Object.entries(object(doc?.learning)).filter(([,raw])=>raw).map(([key,raw])=>[key,parse(raw)??raw])),
  entries:entries(null,doc?.entries,[]),events:events(doc?.events,[])
 });
 // Which part of the records differ: 'none', 'view' (only what is on screen) or 'records'.
 function difference(a,b){
  const left=comparable(a),right=comparable(b);
  if(!same(left.entries,right.entries)||!same(left.events,right.events))return 'records';
  let view=false;
  for(const key of new Set([...Object.keys(left.learning),...Object.keys(right.learning)])){
   if(same(left.learning[key],right.learning[key]))continue;
   if(!VIEW_KEYS.has(key)&&!(key===SOCIAL&&same(ownSocial(left.learning[key]),ownSocial(right.learning[key]))))return 'records';
   view=true;
  }
  return view?'view':'none';
 }
 const missingEvents=(local,merged)=>{const known=new Set(list(local).map(eventKey));return list(merged).filter(e=>!known.has(eventKey(e)));};
 const changedEntries=(local,merged)=>{const known=new Map(list(local).map(e=>[e.key,e]));return list(merged).filter(e=>!same(known.get(e.key),e));};

 const api={VIEW_KEYS,canonical,same,merge,difference,usedSocial,missingEvents,changedEntries,validLearning,reviewedAt,eventKey};
 root.WordvilleRecordMerge=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
