/* Pure PDF vocabulary audit, OCR line parser, diff engine, and override model.
 * No DOM, storage, or network side effects so every rule is unit-testable.
 * Existing bundled word IDs and user learning records are never altered.
 */
(function(root){
 'use strict';
 const STORAGE_KEY='wordville.vocab-overrides.v1';
 const MAX_WORD_LEN=120;
 const MAX_MEANING_LEN=400;

 const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);

 function senseKey(text){
  return String(text||'').normalize('NFKC')
   .replace(/^~\s*[을를이가에와과의]?\s*/,'')
   .replace(/[\s·~]/g,'');
 }

 function splitSenses(text){
  const normalized=String(text||'').normalize('NFKC')
   .replace(/[•■□▪▫●○◦]/g,'·')
   .replace(/\b(?:adj|adv|phr|prep|conj|pron|n|v)\.(?=\s|$)/gi,' ')
   .replace(/\[[^\]\n]{1,40}\]/g,' ')
   .replace(/\s+/g,' ')
   .trim()
   .replace(/^\·+/,'')
   .replace(/\.+$/,'');
  if(!normalized)return [];
  const parts=[];
  let part='',depth=0;
  for(const ch of normalized){
   if(ch==='(')depth++;
   else if(ch===')'&&depth>0)depth--;
   if((ch===','||ch===';')&&depth===0){
    const cleaned=part.trim().replace(/^[,;\s]+|[,;\s]+$/g,'');
    if(cleaned)parts.push(cleaned);
    part='';
   }else{
    part+=ch;
   }
  }
  const tail=part.trim().replace(/^[,;\s]+|[,;\s]+$/g,'');
  if(tail)parts.push(tail);
  const out=[],seen=new Set();
  for(const raw of parts){
   const item=balanceParens(raw.replace(/\s+/g,' ').trim());
   if(!item)continue;
   const key=senseKey(item);
   if(!key||seen.has(key))continue;
   seen.add(key);
   out.push(item);
  }
  return out;
 }

 function balanceParens(text){
  let open=0,out='';
  for(const ch of String(text||'')){
   if(ch==='('){open++;out+=ch;}
   else if(ch===')'){
    if(open>0){open--;out+=ch;}
   }else out+=ch;
  }
  if(open>0)out+=')'.repeat(open);
  return out.trim();
 }

 function normalizeWord(raw){
  let s=String(raw||'').normalize('NFKC')
   .replace(/[‘’`´]/g,"'")
   .replace(/[–—]/g,'-')
   .replace(/^[\s\d.,:;•■□▪▫●○◦★☆▶▷►✓✔☐☑\-\)\(]+/,'')
   .replace(/\[[^\]\n]{1,40}\]/g,' ')
   .replace(/\/[^\/\n]{1,32}\//g,' ')
   .replace(/\s*\b(?:n|v|adj|adv|prep|conj|phr|vi|vt|pl)\.(?=\s|$)/gi,' ')
   .replace(/\s+/g,' ')
   .trim()
   .replace(/^['"\-.,;:]+|['".,;:]+$/g,'')
   .trim();
  if(!s||s.length>MAX_WORD_LEN)return '';
  if(/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(s))return '';
  if(!/[A-Za-z]/.test(s))return '';
  return s;
 }

 function canonicalWordKey(word){
  return String(word||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
 }

 function compactWordKey(word){
  return canonicalWordKey(word).replace(/[\s\-']/g,'');
 }

 function makeWordId(word,existingIds){
  const used=existingIds instanceof Set?existingIds:new Set(existingIds||[]);
  const slug=canonicalWordKey(word)
   .replace(/[^a-z0-9]+/g,'-')
   .replace(/^-+|-+$/g,'')
   .slice(0,160)||'word';
  let id='voca-'+slug;
  if(!used.has(id))return id;
  let n=2;
  while(used.has(`${id}-${n}`))n++;
  return `${id}-${n}`;
 }

 function normalizeIntList(values,min,max){
  const list=Array.isArray(values)?values:[values];
  const out=[];
  for(const v of list){
   const n=Number(v);
   if(Number.isInteger(n)&&n>=min&&n<=max&&!out.includes(n))out.push(n);
  }
  return out.sort((a,b)=>a-b);
 }

 function emptyStore(){
  return {version:1,additions:{},edits:{},removed:{}};
 }

 function sanitizeAddition(entry,idHint){
  if(!plain(entry))return null;
  const word=normalizeWord(entry.word);
  const meanings=splitSenses(Array.isArray(entry.meanings)?entry.meanings.join('; '):entry.meaning);
  const days=normalizeIntList(entry.days,0,30);
  if(!word||!meanings.length||!days.length)return null;
  const id=typeof entry.id==='string'&&/^[a-z0-9][a-z0-9-]{0,179}$/.test(entry.id)?entry.id:
   (typeof idHint==='string'&&/^[a-z0-9][a-z0-9-]{0,179}$/.test(idHint)?idHint:makeWordId(word));
  const pdfPages=normalizeIntList(entry.pdfPages,1,2000);
  const sourceTypes=Array.isArray(entry.sourceTypes)&&entry.sourceTypes.length
   ?entry.sourceTypes.map(x=>String(x).trim()).filter(Boolean).slice(0,4)
   :[days.includes(0)?'이디엄':'완성'];
  const meaning=meanings.join('; ').slice(0,MAX_MEANING_LEN);
  const updatedAt=Number.isFinite(entry.updatedAt)&&entry.updatedAt>0?Math.floor(entry.updatedAt):Date.now();
  return {id,word,meanings:splitSenses(meaning),meaning:splitSenses(meaning).join('; '),days,pdfPages,sourceTypes,updatedAt};
 }

 function sanitizeEdit(entry){
  if(!plain(entry))return null;
  const out={};
  if(entry.word!==undefined){
   const w=normalizeWord(entry.word);
   if(w)out.word=w;
  }
  if(entry.meanings!==undefined||entry.meaning!==undefined){
   const m=splitSenses(Array.isArray(entry.meanings)?entry.meanings.join('; '):entry.meaning);
   if(m.length){
    const joined=m.join('; ').slice(0,MAX_MEANING_LEN);
    out.meanings=splitSenses(joined);
    out.meaning=out.meanings.join('; ');
   }
  }
  if(entry.days!==undefined){
   const d=normalizeIntList(entry.days,0,30);
   if(d.length)out.days=d;
  }
  if(entry.pdfPages!==undefined){
   const p=normalizeIntList(entry.pdfPages,1,2000);
   if(p.length)out.pdfPages=p;
  }
  if(!Object.keys(out).length)return null;
  out.updatedAt=Number.isFinite(entry.updatedAt)&&entry.updatedAt>0?Math.floor(entry.updatedAt):Date.now();
  return out;
 }

 function parseStore(raw){
  if(!raw)return emptyStore();
  let parsed=raw;
  if(typeof raw==='string'){
   try{parsed=JSON.parse(raw);}catch{return emptyStore();}
  }
  if(!plain(parsed)||parsed.version!==1)return emptyStore();
  const store=emptyStore();
  if(plain(parsed.additions)){
   for(const [id,val] of Object.entries(parsed.additions)){
    const clean=sanitizeAddition(val,id);
    if(clean)store.additions[clean.id]=clean;
   }
  }
  if(plain(parsed.edits)){
   for(const [id,val] of Object.entries(parsed.edits)){
    if(!/^[a-z0-9][a-z0-9-]{0,179}$/.test(id))continue;
    const clean=sanitizeEdit(val);
    if(clean)store.edits[id]=clean;
   }
  }
  if(plain(parsed.removed)){
   for(const [id,ts] of Object.entries(parsed.removed)){
    if(/^[a-z0-9][a-z0-9-]{0,179}$/.test(id)&&Number.isFinite(ts)&&ts>0)store.removed[id]=Math.floor(ts);
   }
  }
  return store;
 }

 function serializeStore(store){
  return JSON.stringify(parseStore(store));
 }

 function hasOverrides(store){
  const s=parseStore(store);
  return Object.keys(s.additions).length>0||Object.keys(s.edits).length>0;
 }

 function applyOverrides(baseWords,store){
  const s=parseStore(store);
  const base=Array.isArray(baseWords)?baseWords:[];
  const usedIds=new Set();
  const usedKeys=new Set();
  const result=base.map(orig=>{
   const edit=has(s.edits,orig.id)?s.edits[orig.id]:null;
   const merged=edit?{
    ...orig,
    word:edit.word||orig.word,
    meanings:edit.meanings?edit.meanings.slice():(orig.meanings||[]).slice(),
    meaning:edit.meaning||orig.meaning,
    days:edit.days?edit.days.slice():(orig.days||[]).slice(),
    pdfPages:edit.pdfPages?edit.pdfPages.slice():(orig.pdfPages||[]).slice(),
    userEdited:true
   }:{...orig};
   usedIds.add(merged.id);
   if(Array.isArray(merged.aliases))for(const a of merged.aliases)usedIds.add(a);
   usedKeys.add(canonicalWordKey(merged.word));
   return merged;
  });
  const additions=Object.values(s.additions)
   .filter(item=>!(has(s.removed,item.id)&&s.removed[item.id]>=item.updatedAt))
   .sort((a,b)=>(a.updatedAt||0)-(b.updatedAt||0)||a.id.localeCompare(b.id));
  for(const item of additions){
   const key=canonicalWordKey(item.word);
   if(usedIds.has(item.id)||usedKeys.has(key))continue;
   usedIds.add(item.id);
   usedKeys.add(key);
   result.push({
    id:item.id,
    word:item.word,
    meanings:item.meanings.slice(),
    meaning:item.meaning,
    days:item.days.slice(),
    pdfPages:item.pdfPages.slice(),
    sourceTypes:item.sourceTypes.slice(),
    userAdded:true
   });
  }
  return result;
 }

 function upsertAddition(store,entry,existingWords,now=Date.now()){
  const s=parseStore(store);
  const usedIds=new Set((existingWords||[]).flatMap(w=>[w.id,...(w.aliases||[])]));
  for(const id of Object.keys(s.additions))usedIds.add(id);
  const word=normalizeWord(entry.word);
  const meanings=splitSenses(Array.isArray(entry.meanings)?entry.meanings.join('; '):entry.meaning);
  const days=normalizeIntList(entry.days,0,30);
  if(!word)throw new Error('영문 단어를 입력해 주세요.');
  if(!meanings.length)throw new Error('한국어 뜻을 하나 이상 입력해 주세요.');
  if(!days.length)throw new Error('Day를 선택해 주세요.');
  // If an existing addition already matches this word, update it in place.
  const key=canonicalWordKey(word);
  const existingAdd=Object.values(s.additions).find(a=>canonicalWordKey(a.word)===key);
  const id=entry.id&&has(s.additions,entry.id)?entry.id:(existingAdd?existingAdd.id:makeWordId(word,usedIds));
  const mergedDays=existingAdd?normalizeIntList([...existingAdd.days,...days],0,30):days;
  const mergedPages=normalizeIntList([...(existingAdd?.pdfPages||[]),...(entry.pdfPages||[])],1,2000);
  const clean=sanitizeAddition({
   id,
   word,
   meanings,
   meaning:meanings.join('; '),
   days:mergedDays,
   pdfPages:mergedPages,
   sourceTypes:entry.sourceTypes||existingAdd?.sourceTypes||[mergedDays.includes(0)?'이디엄':'완성'],
   updatedAt:now
  },id);
  if(!clean)throw new Error('단어 형식을 확인해 주세요.');
  s.additions[clean.id]=clean;
  if(has(s.removed,clean.id))delete s.removed[clean.id];
  return {store:s,entry:clean};
 }

 function upsertEdit(store,wordId,patch,baseWord,now=Date.now()){
  const s=parseStore(store);
  if(!wordId||!/^[a-z0-9][a-z0-9-]{0,179}$/.test(wordId))throw new Error('수정할 단어 ID가 올바르지 않습니다.');
  const prev=s.edits[wordId]||{};
  const next={
   word:patch.word!==undefined?patch.word:(prev.word??baseWord?.word),
   meanings:patch.meanings!==undefined?patch.meanings:(patch.meaning!==undefined?splitSenses(patch.meaning):(prev.meanings??baseWord?.meanings)),
   days:patch.days!==undefined?patch.days:(prev.days??baseWord?.days),
   pdfPages:patch.pdfPages!==undefined?patch.pdfPages:(prev.pdfPages??baseWord?.pdfPages),
   updatedAt:now
  };
  const clean=sanitizeEdit(next);
  if(!clean)throw new Error('수정할 내용을 입력해 주세요.');
  s.edits[wordId]=clean;
  return {store:s,entry:clean};
 }

 function revertOverride(store,wordId,now=Date.now()){
  const s=parseStore(store);
  let changed=false;
  if(has(s.additions,wordId)){
   delete s.additions[wordId];
   s.removed[wordId]=now;
   changed=true;
  }
  if(has(s.edits,wordId)){
   delete s.edits[wordId];
   s.removed[wordId]=now;
   changed=true;
  }
  return {store:s,changed};
 }

 function mergeOverrides(base,local,remote){
  const b=parseStore(base),l=parseStore(local),r=parseStore(remote);
  const out=emptyStore();
  const removed={...b.removed};
  for(const src of [l.removed,r.removed]){
   for(const [id,ts] of Object.entries(src)){
    if(!has(removed,id)||ts>removed[id])removed[id]=ts;
   }
  }
  out.removed=removed;
  for(const bucket of ['additions','edits']){
   const ids=new Set([...Object.keys(l[bucket]),...Object.keys(r[bucket])]);
   for(const id of ids){
    const lv=l[bucket][id],rv=r[bucket][id],bv=b[bucket][id];
    let picked=null;
    if(lv&&rv){
     if(bv&&JSON.stringify(lv)===JSON.stringify(bv))picked=rv;
     else if(bv&&JSON.stringify(rv)===JSON.stringify(bv))picked=lv;
     else picked=(rv.updatedAt||0)>(lv.updatedAt||0)?rv:lv;
    }else{
     const one=lv||rv;
     // Honour explicit deletion if it happened after the edit.
     if(has(removed,id)&&removed[id]>=(one.updatedAt||0))picked=null;
     else picked=one;
    }
    if(picked&&!(has(removed,id)&&removed[id]>=(picked.updatedAt||0))){
     out[bucket][id]=picked;
    }
   }
  }
  return out;
 }

 function computeDayPageRanges(words){
  const ranges={};
  const list=Array.isArray(words)?words:[];
  for(let day=0;day<=30;day++){
   // Prefer words exclusive to this Day so cross-referenced pages do not skew the span.
   let pages=[];
   for(const w of list){
    if(Array.isArray(w.days)&&w.days.length===1&&w.days[0]===day){
     for(const p of (w.pdfPages||[]))if(Number.isInteger(p))pages.push(p);
    }
   }
   if(!pages.length){
    for(const w of list){
     if(Array.isArray(w.days)&&w.days.includes(day)){
      for(const p of (w.pdfPages||[]))if(Number.isInteger(p))pages.push(p);
     }
    }
   }
   if(pages.length){
    pages=[...new Set(pages)].sort((a,b)=>a-b);
    ranges[day]={day,start:pages[0],end:pages[pages.length-1],pages};
   }
  }
  return ranges;
 }

 function inferDayForPage(page,ranges){
  const p=Number(page);
  if(!Number.isInteger(p)||!plain(ranges))return null;
  for(let day=1;day<=30;day++){
   const r=ranges[day];
   if(r&&p>=r.start&&p<=r.end)return day;
  }
  if(ranges[0]&&p>=ranges[0].start&&p<=ranges[0].end)return 0;
  return null;
 }

 // --- OCR & plain-text vocabulary candidate extraction ---
 const NOISE_PATTERNS=[
  /^day\s*\d+/i,
  /^part\s*\d+/i,
  /^(?:hackers|toeic|vocabulary|check[\s-]*up|quiz|test|review|answers?|idioms?)\b/i,
  /^(?:해커스|토익|기출|보카|핵심\s*단어|기초\s*단어|완성\s*단어|이디엄|출제|포인트|동의어|반의어|파생어|정답|해설|목표)/,
  /^(?:800|900|600|700)\s*점/,
  /^\d{1,4}$/
 ];

 const SENTENCE_STARTERS=/^(?:the|a|an|this|that|these|those|he|she|it|we|they|i|you|mr\.|ms\.|mrs\.|dr\.|please|all|our|my|your|his|her|their|if|when|while|because|although|after|before|there|here|each|every|many|some|most)\s+/i;

 function isNoiseLine(text){
  const s=String(text||'').trim();
  if(!s||s.length<2)return true;
  return NOISE_PATTERNS.some(re=>re.test(s));
 }

 function looksLikeHeadword(raw){
  const cleaned=normalizeWord(raw);
  if(!cleaned||cleaned.length<2||cleaned.length>48)return false;
  if(/[?!]/.test(cleaned))return false;
  if(/\.$/.test(raw.trim())&&cleaned.split(/\s+/).length>=5)return false;
  const tokens=cleaned.split(/\s+/);
  if(tokens.length>6)return false;
  if(tokens.length>=4&&SENTENCE_STARTERS.test(cleaned))return false;
  // Reject strings that are mostly numbers or punctuation
  const letters=(cleaned.match(/[A-Za-z]/g)||[]).length;
  if(letters<2||letters/cleaned.length<0.55)return false;
  // Reject all-caps short headings like "TOEIC", "LC", "RC", "TIP", "NOTE", "DAY"
  if(/^[A-Z0-9\s\-]+$/.test(cleaned)&&cleaned.length<=12&&!/\s/.test(cleaned))return false;
  return true;
 }

 function looksLikeKoreanMeaning(raw){
  const s=String(raw||'').trim();
  if(!s||s.length>120)return false;
  const hangul=(s.match(/[가-힣]/g)||[]).length;
  if(hangul<1)return false;
  // Exclude long Korean example translations (full sentences ending in 다./요./니다.)
  if(s.length>48&&/(?:습니다|합니다|입니다|세요|했어요|됩니다|있다|없다)\.?$/.test(s))return false;
  if(isNoiseLine(s))return false;
  return true;
 }

 function splitInlineEntry(lineText){
  const text=String(lineText||'').normalize('NFKC').trim();
  if(!text||isNoiseLine(text))return null;
  // Explicit tab or pipe delimiter: "across from\t~의 맞은편에" or "across from | ~의 맞은편에"
  const delim=text.match(/^([^\t|]+?)[\t|]+(.+)$/);
  if(delim){
   const w=normalizeWord(delim[1]);
   const m=splitSenses(delim[2]);
   if(w&&looksLikeHeadword(w)&&m.length)return {word:w,meanings:m,meaning:m.join('; ')};
  }
  // English prefix followed by Korean meaning (optionally separated by POS tag or brackets or ~)
  const match=text.match(/^[\s\d.,•■□▪▫●○◦★☆▶▷►✓✔☐☑\-]*([A-Za-z][A-Za-z0-9'\-\s\/()]{0,52}?)\s*(?:\[[^\]]{1,40}\]\s*)?(?:\b(?:n|v|adj|adv|prep|conj|phr|vi|vt)\.\s*)?((?:~|\([^)]*\)\s*)?[가-힣].*)$/);
  if(match){
   const w=normalizeWord(match[1]);
   const mText=match[2].trim();
   if(w&&looksLikeHeadword(w)&&looksLikeKoreanMeaning(mText)){
    const m=splitSenses(mText);
    if(m.length)return {word:w,meanings:m,meaning:m.join('; ')};
   }
  }
  return null;
 }

 function sortColumnLines(lines){
  const clean=lines
   .filter(l=>l&&typeof l.t==='string'&&l.t.trim())
   .map(l=>({t:l.t.trim(),x:Number(l.x)||0,y:Number(l.y)||0,w:Number(l.w)||0,h:Number(l.h)||0.02}));
  if(!clean.length)return [];
  // Detect 2-column layout: substantial number of narrow boxes in both left (<0.46) and right (>=0.48) halves.
  const leftNarrow=clean.filter(l=>l.x<0.45&&l.x+l.w<0.54);
  const rightNarrow=clean.filter(l=>l.x>=0.48);
  const twoColumn=leftNarrow.length>=6&&rightNarrow.length>=6;
  if(!twoColumn){
   return [clean.sort((a,b)=>a.y-b.y||a.x-b.x)];
  }
  const left=[],right=[];
  for(const l of clean){
   const center=l.x+l.w/2;
   if(l.w>0.55){
    // Full-width banner/header: ignore during column pairing.
    continue;
   }
   if(center<0.5)left.push(l);
   else right.push(l);
  }
  return [
   left.sort((a,b)=>a.y-b.y||a.x-b.x),
   right.sort((a,b)=>a.y-b.y||a.x-b.x)
  ];
 }

 function groupHorizontalRows(colLines){
  const rows=[];
  for(const line of colLines){
   const cy=line.y+line.h/2;
   const tol=Math.max(0.011,Math.min(0.024,line.h*0.75));
   const last=rows[rows.length-1];
   if(last&&Math.abs(last.cy-cy)<=tol){
    last.items.push(line);
    last.cy=(last.cy*(last.items.length-1)+cy)/last.items.length;
    last.y=Math.min(last.y,line.y);
    last.bottom=Math.max(last.bottom,line.y+line.h);
   }else{
    rows.push({cy,y:line.y,bottom:line.y+line.h,items:[line]});
   }
  }
  for(const row of rows){
   row.items.sort((a,b)=>a.x-b.x);
   row.text=row.items.map(i=>i.t).join(' ');
  }
  return rows;
 }

 function extractCandidatesFromLines(lines,page){
  const candidates=[];
  const seen=new Set();
  const push=(word,meanings)=>{
   const w=normalizeWord(word);
   if(!w||!looksLikeHeadword(w))return;
   const key=canonicalWordKey(w);
   if(seen.has(key))return;
   seen.add(key);
   const senses=splitSenses(Array.isArray(meanings)?meanings.join('; '):meanings);
   candidates.push({word:w,meanings:senses,meaning:senses.join('; '),page:Number(page)||null});
  };
  const columns=sortColumnLines(lines||[]);
  for(const col of columns){
   const rows=groupHorizontalRows(col);
   for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(isNoiseLine(row.text))continue;
    const inline=splitInlineEntry(row.text);
    if(inline){
     // Check if next row is a continuation of Korean meaning (no English headword, close vertically)
     let extra=inline.meaning;
     const next=rows[i+1];
     if(next&&next.y-row.bottom<0.025&&!/[A-Za-z]{2,}/.test(next.text)&&looksLikeKoreanMeaning(next.text)){
      extra+='; '+next.text;
      i++;
     }
     push(inline.word,extra);
     continue;
    }
    // Stacked layout: English headword on this row, Korean meaning on next row
    if(!/[가-힣]/.test(row.text)&&looksLikeHeadword(row.text)){
     const next=rows[i+1];
     if(next&&next.y-row.bottom<0.045&&looksLikeKoreanMeaning(next.text)&&!splitInlineEntry(next.text)){
      push(row.text,next.text);
      i++;
     }
    }
   }
  }
  return candidates;
 }

 function extractCandidatesFromText(text,page){
  const rawLines=String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const candidates=[];
  const seen=new Set();
  const push=(word,meanings)=>{
   const w=normalizeWord(word);
   if(!w||!looksLikeHeadword(w))return;
   const key=canonicalWordKey(w);
   if(seen.has(key))return;
   seen.add(key);
   const senses=splitSenses(Array.isArray(meanings)?meanings.join('; '):meanings);
   candidates.push({word:w,meanings:senses,meaning:senses.join('; '),page:Number(page)||null});
  };
  for(let i=0;i<rawLines.length;i++){
   const line=rawLines[i];
   if(isNoiseLine(line))continue;
   const inline=splitInlineEntry(line);
   if(inline){
    push(inline.word,inline.meanings);
    continue;
   }
   if(!/[가-힣]/.test(line)&&looksLikeHeadword(line)){
    const next=rawLines[i+1];
    if(next&&looksLikeKoreanMeaning(next)&&!splitInlineEntry(next)){
     push(line,next);
     i++;
    }else if(!next||(!/[가-힣]/.test(next)&&looksLikeHeadword(next))){
     // Allow English-only word list lines so user can still verify missing headwords.
     push(line,[]);
    }
   }
  }
  return candidates;
 }

 // --- Similarity & Diff Classification ---
 function editDistance(a,b){
  if(a===b)return 0;
  const m=a.length,n=b.length;
  if(!m)return n;
  if(!n)return m;
  if(Math.abs(m-n)>3)return Math.abs(m-n);
  let prev=new Array(n+1);
  let curr=new Array(n+1);
  for(let j=0;j<=n;j++)prev[j]=j;
  for(let i=1;i<=m;i++){
   curr[0]=i;
   const ca=a.charCodeAt(i-1);
   for(let j=1;j<=n;j++){
    const cost=ca===b.charCodeAt(j-1)?0:1;
    curr[j]=Math.min(prev[j]+1,curr[j-1]+1,prev[j-1]+cost);
   }
   [prev,curr]=[curr,prev];
  }
  return prev[n];
 }

 function meaningMismatch(pdfMeanings,appMeanings){
  const pdfList=splitSenses(Array.isArray(pdfMeanings)?pdfMeanings.join('; '):pdfMeanings);
  if(!pdfList.length)return {different:false,missingSenses:[]};
  const appKeys=new Set((appMeanings||[]).map(senseKey).filter(Boolean));
  const missingSenses=[];
  for(const s of pdfList){
   const k=senseKey(s);
   if(!k)continue;
   let covered=appKeys.has(k);
   if(!covered){
    for(const ak of appKeys){
     if(ak.length>=2&&k.length>=2&&(ak.includes(k)||k.includes(ak))){covered=true;break;}
    }
   }
   if(!covered)missingSenses.push(s);
  }
  return {different:missingSenses.length>0,missingSenses};
 }

 function compareCandidates(candidates,words,options={}){
  const list=Array.isArray(words)?words:[];
  const ranges=options.ranges||computeDayPageRanges(list);
  const fixedDay=options.day!==undefined&&options.day!==''&&options.day!==null?Number(options.day):null;
  const byKey=new Map();
  const byCompact=new Map();
  for(const w of list){
   byKey.set(canonicalWordKey(w.word),w);
   const ck=compactWordKey(w.word);
   if(!byCompact.has(ck))byCompact.set(ck,w);
  }
  const items=[];
  const seenKeys=new Set();
  for(const cand of (candidates||[])){
   const word=normalizeWord(cand.word);
   if(!word)continue;
   const key=canonicalWordKey(word);
   const page=Number.isInteger(Number(cand.page))&&Number(cand.page)>0?Number(cand.page):null;
   const targetDay=fixedDay!==null?fixedDay:(page!==null?inferDayForPage(page,ranges):null);
   const dedupeKey=key+'|'+String(targetDay??'');
   if(seenKeys.has(dedupeKey))continue;
   seenKeys.add(dedupeKey);

   const pdfMeanings=splitSenses(Array.isArray(cand.meanings)?cand.meanings.join('; '):cand.meaning);
   const exact=byKey.get(key);
   if(exact){
    const inDay=targetDay===null||(exact.days||[]).includes(targetDay);
    const mCheck=meaningMismatch(pdfMeanings,exact.meanings||splitSenses(exact.meaning));
    if(!inDay){
     items.push({
      kind:'missing_in_day',
      word,
      pdfMeanings,
      pdfMeaning:pdfMeanings.join('; '),
      day:targetDay,
      page,
      existing:exact,
      missingSenses:mCheck.missingSenses
     });
    }else if(mCheck.different){
     items.push({
      kind:'meaning_diff',
      word,
      pdfMeanings,
      pdfMeaning:pdfMeanings.join('; '),
      day:targetDay,
      page,
      existing:exact,
      missingSenses:mCheck.missingSenses
     });
    }else{
     items.push({
      kind:'matched',
      word,
      pdfMeanings,
      pdfMeaning:pdfMeanings.join('; '),
      day:targetDay,
      page,
      existing:exact,
      missingSenses:[]
     });
    }
    continue;
   }

   // Check compact match (spacing/hyphen difference, e.g. "board room" vs "boardroom")
   const compactMatch=byCompact.get(compactWordKey(word));
   if(compactMatch){
    items.push({
     kind:'typo_candidate',
     word,
     pdfMeanings,
     pdfMeaning:pdfMeanings.join('; '),
     day:targetDay,
     page,
     existing:compactMatch,
     distance:1
    });
    continue;
   }

   // Check edit-distance <= 2 against words in the same Day or same PDF page
   const pool=list.filter(w=>(targetDay!==null&&(w.days||[]).includes(targetDay))||(page!==null&&(w.pdfPages||[]).includes(page)));
   let best=null,bestDist=Infinity;
   const maxDist=key.length>=6?2:1;
   for(const w of pool){
    const wk=canonicalWordKey(w.word);
    if(Math.abs(wk.length-key.length)>maxDist)continue;
    const d=editDistance(key,wk);
    if(d>0&&d<=maxDist&&d<bestDist){best=w;bestDist=d;}
   }
   if(best){
    items.push({
     kind:'typo_candidate',
     word,
     pdfMeanings,
     pdfMeaning:pdfMeanings.join('; '),
     day:targetDay,
     page,
     existing:best,
     distance:bestDist
    });
   }else{
    items.push({
     kind:'missing',
     word,
     pdfMeanings,
     pdfMeaning:pdfMeanings.join('; '),
     day:targetDay,
     page,
     existing:null
    });
   }
  }
  const summary={
   total:items.length,
   missing:items.filter(x=>x.kind==='missing').length,
   missing_in_day:items.filter(x=>x.kind==='missing_in_day').length,
   typo_candidate:items.filter(x=>x.kind==='typo_candidate').length,
   meaning_diff:items.filter(x=>x.kind==='meaning_diff').length,
   matched:items.filter(x=>x.kind==='matched').length
  };
  return {items,summary};
 }

 const api={
  STORAGE_KEY,
  senseKey,
  splitSenses,
  normalizeWord,
  canonicalWordKey,
  makeWordId,
  emptyStore,
  parseStore,
  serializeStore,
  hasOverrides,
  applyOverrides,
  upsertAddition,
  upsertEdit,
  revertOverride,
  mergeOverrides,
  computeDayPageRanges,
  inferDayForPage,
  extractCandidatesFromLines,
  extractCandidatesFromText,
  editDistance,
  meaningMismatch,
  compareCandidates
 };
 if(typeof module!=='undefined')module.exports=api;
 root.WordvillePdfAuditModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
