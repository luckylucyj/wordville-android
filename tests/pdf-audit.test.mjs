import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../app/src/main/assets/pdf-audit-model.js';
import '../app/src/main/assets/book-order.js';
import '../app/src/main/assets/record-merge-model.js';

const M=globalThis.WordvillePdfAuditModel;
const book=globalThis.WordvilleBookOrder;
const merge=globalThis.WordvilleRecordMerge;
const words=JSON.parse(readFileSync(new URL('../app/src/main/assets/words.json',import.meta.url),'utf8'));

test('day page ranges derive exact non-overlapping PDF spans for Day 01..30 and Idioms',()=>{
 const ranges=M.computeDayPageRanges(words);
 assert.equal(ranges[1].start,32);
 assert.equal(ranges[1].end,46);
 assert.equal(ranges[26].start,432);
 assert.equal(ranges[26].end,446);
 assert.equal(ranges[30].start,492);
 assert.equal(ranges[30].end,504);
 assert.equal(ranges[0].start,521);
 assert.equal(ranges[0].end,526);
 assert.equal(M.inferDayForPage(443,ranges),26);
 assert.equal(M.inferDayForPage(523,ranges),0);
});

test('OCR layout parser handles 2-column pages, horizontal pairs, stacked pairs, and filters noise',()=>{
 const lines=[
  // Full-width banner & noise
  {t:'DAY 26 토익 기초 단어',x:0.1,y:0.04,w:0.7,h:0.03},
  {t:'443',x:0.48,y:0.95,w:0.04,h:0.02},
  // Left column (6+ lines to trigger 2-column detection)
  {t:'across from',x:0.06,y:0.12,w:0.14,h:0.02},
  {t:'~의 맞은편에, ~의 건너편에',x:0.22,y:0.122,w:0.22,h:0.02},
  {t:'at the earliest',x:0.06,y:0.18,w:0.15,h:0.02},
  {t:'아무리 빨라도',x:0.22,y:0.182,w:0.15,h:0.02},
  {t:'brand new phrase',x:0.06,y:0.24,w:0.16,h:0.02},
  {t:'완전히 새로운 표현',x:0.06,y:0.268,w:0.18,h:0.02},
  {t:'The manager will submit the report tomorrow.',x:0.06,y:0.32,w:0.38,h:0.02},
  // Right column (6+ lines)
  {t:'next to',x:0.54,y:0.12,w:0.11,h:0.02},
  {t:'~ 옆에',x:0.68,y:0.121,w:0.12,h:0.02},
  {t:'password',x:0.54,y:0.18,w:0.12,h:0.02},
  {t:'비밀번호',x:0.68,y:0.181,w:0.12,h:0.02},
  {t:'checkbook',x:0.54,y:0.24,w:0.12,h:0.02},
  {t:'수표책',x:0.68,y:0.241,w:0.10,h:0.02}
 ];
 const extracted=M.extractCandidatesFromLines(lines,443);
 const map=new Map(extracted.map(x=>[x.word.toLowerCase(),x]));
 assert.ok(map.has('across from'));
 assert.deepEqual(map.get('across from').meanings,['~의 맞은편에','~의 건너편에']);
 assert.ok(map.has('brand new phrase'));
 assert.equal(map.get('brand new phrase').meaning,'완전히 새로운 표현');
 assert.ok(map.has('checkbook'));
 assert.equal(map.get('checkbook').meaning,'수표책');
 // Example sentence and header must be filtered out
 assert.ok(!extracted.some(x=>x.word.toLowerCase().includes('manager')));
 assert.ok(!extracted.some(x=>x.word.toLowerCase().includes('day 26')));
});

test('diff engine classifies missing, missing_in_day, typo_candidate, meaning_diff, and matched',()=>{
 const candidates=M.extractCandidatesFromText([
  'across from\t~의 맞은편에; ~의 건너편에',      // matched in Day 26
  'checkbook\t수표책',                               // missing completely
  'resume\t이력서',                                  // exists in Day 1, missing in Day 26
  'overdran\t잔액이 부족한',                         // typo of Day 26 word 'overdrawn'
  'password\t비밀번호; 암호 코드'                     // extra Korean sense -> meaning_diff
 ].join('\n'),443);
 const {items,summary}=M.compareCandidates(candidates,words,{day:26});
 const byWord=new Map(items.map(i=>[i.word.toLowerCase(),i]));
 assert.equal(byWord.get('across from').kind,'matched');
 assert.equal(byWord.get('checkbook').kind,'missing');
 assert.equal(byWord.get('resume').kind,'missing_in_day');
 assert.equal(byWord.get('resume').existing.id,'voca-resume');
 assert.equal(byWord.get('overdran').kind,'typo_candidate');
 assert.equal(byWord.get('overdran').existing.word,'overdrawn');
 assert.equal(byWord.get('password').kind,'meaning_diff');
 assert.deepEqual(byWord.get('password').missingSenses,['암호 코드']);
 assert.equal(summary.missing,1);
 assert.equal(summary.missing_in_day,1);
 assert.equal(summary.typo_candidate,1);
 assert.equal(summary.meaning_diff,1);
 assert.equal(summary.matched,1);
});

test('vocabulary overrides apply cleanly, preserve existing IDs, sort in PDF page order, and revert',()=>{
 let store=M.emptyStore();
 // 1. Add missing word on Day 26 page 443
 ({store}=M.upsertAddition(store,{word:'checkbook',meaning:'수표책',days:[26],pdfPages:[443]},words,1000));
 // 2. Edit existing Day 26 word meaning while preserving canonical ID
 const pw=words.find(w=>w.word==='password');
 ({store}=M.upsertEdit(store,pw.id,{meaning:'비밀번호; 암호'},pw,2000));
 // 3. Link existing word 'resume' to Day 26
 const resume=words.find(w=>w.word==='resume');
 ({store}=M.upsertEdit(store,resume.id,{days:[...resume.days,26],pdfPages:[...resume.pdfPages,443]},resume,3000));

 const applied=M.applyOverrides(words,store);
 assert.equal(applied.length,words.length+1);
 const added=applied.find(w=>w.word==='checkbook');
 assert.equal(added.id,'voca-checkbook');
 assert.equal(added.userAdded,true);
 assert.equal(applied.find(w=>w.id===pw.id).meaning,'비밀번호; 암호');
 assert.ok(applied.find(w=>w.id===resume.id).days.includes(26));

 // book-order accepts base + userAdded/userEdited overrides and keeps PDF page order
 assert.equal(book.prepare(applied),true,book.status);
 const day26=book.sort(applied.filter(w=>w.days.includes(26)),'26').map(w=>w.word);
 assert.ok(day26.includes('checkbook'));
 assert.ok(day26.includes('resume'));

 // Reverting restores bundled state cleanly
 ({store}=M.revertOverride(store,'voca-checkbook',4000));
 ({store}=M.revertOverride(store,pw.id,4000));
 ({store}=M.revertOverride(store,resume.id,4000));
 const restored=M.applyOverrides(words,store);
 assert.equal(restored.length,words.length);
 assert.equal(restored.find(w=>w.id===pw.id).meaning,pw.meaning);
 assert.equal(book.prepare(restored),true);
});

test('two-device record merge preserves vocabulary overrides from both devices and honours reverts',()=>{
 const KEY=M.STORAGE_KEY;
 const base=M.serializeStore(M.emptyStore());
 let local=M.upsertAddition(M.emptyStore(),{word:'checkbook',meaning:'수표책',days:[26],pdfPages:[443]},words,1000).store;
 let remote=M.upsertAddition(M.emptyStore(),{word:'bankbook',meaning:'통장',days:[26],pdfPages:[444]},words,1500).store;
 const doc=raw=>({learning:{[KEY]:raw},entries:[],events:[],deleted:{}});
 const result=merge.merge(doc(base),doc(M.serializeStore(local)),doc(M.serializeStore(remote)));
 const mergedStore=M.parseStore(result.learning[KEY]);
 assert.ok(mergedStore.additions['voca-checkbook']);
 assert.ok(mergedStore.additions['voca-bankbook']);

 // Revert on local after remote had it removes it on merge
 const reverted=M.revertOverride(mergedStore,'voca-bankbook',5000).store;
 const result2=merge.merge(doc(M.serializeStore(mergedStore)),doc(M.serializeStore(reverted)),doc(M.serializeStore(mergedStore)));
 const mergedStore2=M.parseStore(result2.learning[KEY]);
 assert.ok(mergedStore2.additions['voca-checkbook']);
 assert.equal(mergedStore2.additions['voca-bankbook'],undefined);
});

test('native Android PDF OCR bridge and UI scripts are wired cleanly',()=>{
 const html=readFileSync(new URL('../app/src/main/assets/index.html',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../app/src/main/assets/app-shell.js',import.meta.url),'utf8');
 const java=readFileSync(new URL('../app/src/main/java/com/wordville/app/MainActivity.java',import.meta.url),'utf8');
 const auditor=readFileSync(new URL('../app/src/main/java/com/wordville/app/WordvillePdfAuditor.java',import.meta.url),'utf8');
 const gradle=readFileSync(new URL('../app/build.gradle',import.meta.url),'utf8');
 const auditJs=readFileSync(new URL('../app/src/main/assets/pdf-audit.js',import.meta.url),'utf8');

 assert.doesNotThrow(()=>new Function(auditJs));
 assert.ok(html.indexOf('pdf-audit-model.js')<html.indexOf('app.js'));
 assert.ok(html.indexOf('pdf-audit.js')>html.indexOf('app-shell.js'));
 assert.match(html,/pdf-audit\.css/);
 assert.match(shell,/\['pdf-audit','📄','PDF 단어 검수'\]/);
 assert.match(java,/WordvillePdfAuditNative/);
 assert.match(java,/ACTION_OPEN_DOCUMENT/);
 assert.match(java,/application\/pdf/);
 assert.match(auditor,/PdfRenderer/);
 assert.match(auditor,/KoreanTextRecognizerOptions/);
 assert.match(gradle,/com\.google\.mlkit:text-recognition-korean:16\.0\.1/);
});
