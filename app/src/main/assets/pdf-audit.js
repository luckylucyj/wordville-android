/* In-app PDF vocabulary verification & live word adjustment screen.
 * Uses Android's native PdfRenderer + on-device ML Kit Korean/Latin OCR bridge
 * when running in the APK, and also supports text/list verification & direct
 * manual editing on any platform. Never alters bundled word IDs or user XP/reviews.
 */
(() => {
 'use strict';
 const M=globalThis.WordvillePdfAuditModel;
 if(!M)return;
 const main=document.querySelector('main');
 if(!main)return;

 const KIND_LABELS={
  missing:'앱에 없음',
  missing_in_day:'이 Day에 누락',
  typo_candidate:'철자 확인',
  meaning_diff:'뜻 보완/수정',
  matched:'일치'
 };

 const view=document.createElement('section');
 view.id='wv-pdf-audit-view';
 view.className='wv-pdf-audit-view';
 view.hidden=true;
 view.setAttribute('aria-label','PDF 단어 검수 및 조정');
 view.innerHTML=`
  <div class="wv-pdf-audit-header">
   <h2>📄 PDF 단어 검수 · 조정</h2>
   <p>가지고 있는 단어장 PDF를 기기에서 직접 오프라인 OCR로 검사해, 앱에 없거나 철자·뜻이 다른 단어를 확인하고 바로 추가·수정할 수 있습니다. 기존 학습 기록과 XP·이미지는 그대로 유지됩니다.</p>
  </div>

  <div class="wv-pdf-card" id="wv-pdf-source-card">
   <h3>1. PDF 파일 선택 및 검수 범위</h3>
   <div class="wv-pdf-row">
    <button type="button" class="wv-pdf-btn primary" id="wv-pdf-pick-btn">📂 내 PDF 선택하기</button>
    <span class="wv-pdf-file-pill" id="wv-pdf-file-info">선택된 PDF 없음</span>
   </div>
   <div class="wv-pdf-row">
    <label>검수할 Day
     <select id="wv-pdf-day-select">
      <option value="all">전체 PDF (전 범위)</option>
     </select>
    </label>
    <label>시작 쪽
     <input id="wv-pdf-start-page" type="number" min="1" max="2000" value="432">
    </label>
    <label>끝 쪽
     <input id="wv-pdf-end-page" type="number" min="1" max="2000" value="446">
    </label>
    <label>PDF 쪽 보정(±)
     <input id="wv-pdf-page-offset" type="number" min="-100" max="100" value="0" title="PDF 판본에 따라 쪽 번호가 어긋날 때 조정">
    </label>
   </div>
   <div class="wv-pdf-row">
    <button type="button" class="wv-pdf-btn primary" id="wv-pdf-scan-btn" disabled>🔍 PDF 검증 시작</button>
    <button type="button" class="wv-pdf-btn danger" id="wv-pdf-cancel-btn" hidden>⏹ 중단</button>
   </div>
   <div class="wv-pdf-progress-wrap" id="wv-pdf-progress-wrap" hidden>
    <div class="wv-pdf-progress-bar"><div class="wv-pdf-progress-fill" id="wv-pdf-progress-fill"></div></div>
   </div>
   <p class="wv-pdf-status" id="wv-pdf-status" role="status">PDF를 선택하고 Day 또는 쪽 범위를 지정해 검증을 시작하세요.</p>

   <details class="wv-pdf-details" id="wv-pdf-text-fallback">
    <summary>텍스트/목록으로 빠르게 검수하기 (웹·복사 붙여넣기용)</summary>
    <div class="wv-pdf-row" style="margin-top:8px">
     <textarea id="wv-pdf-text-input" class="wv-pdf-textarea" placeholder="한 줄에 하나씩 '영문 단어  한국어 뜻' 형식으로 붙여넣으세요.&#10;예)&#10;across from	~의 맞은편에; ~의 건너편에&#10;at the earliest	아무리 빨라도"></textarea>
    </div>
    <div class="wv-pdf-row" style="margin-top:6px">
     <button type="button" class="wv-pdf-btn" id="wv-pdf-text-verify-btn">📋 텍스트 목록으로 검증</button>
    </div>
   </details>
  </div>

  <div class="wv-pdf-card" id="wv-pdf-results-card">
   <div class="wv-pdf-item-top">
    <h3>2. 검수 결과 및 단어 조정</h3>
    <button type="button" class="wv-pdf-btn primary small" id="wv-pdf-apply-missing-btn" hidden>✓ 누락 단어 일괄 적용</button>
   </div>
   <div class="wv-pdf-summary" id="wv-pdf-filter-bar" role="tablist">
    <button type="button" class="wv-pdf-pill active" data-pdf-filter="needs">조정 필요 (0)</button>
    <button type="button" class="wv-pdf-pill kind-missing" data-pdf-filter="missing">앱에 없음 (0)</button>
    <button type="button" class="wv-pdf-pill kind-day" data-pdf-filter="missing_in_day">Day 누락 (0)</button>
    <button type="button" class="wv-pdf-pill kind-diff" data-pdf-filter="diff">철자·뜻 확인 (0)</button>
    <button type="button" class="wv-pdf-pill kind-matched" data-pdf-filter="matched">일치 (0)</button>
    <button type="button" class="wv-pdf-pill" data-pdf-filter="manual">직접 추가·수정</button>
    <button type="button" class="wv-pdf-pill" data-pdf-filter="applied">적용 내역 (0)</button>
   </div>
   <div class="wv-pdf-list" id="wv-pdf-list"></div>
  </div>
 `;
 main.append(view);

 const previewDialog=document.createElement('dialog');
 previewDialog.id='wv-pdf-preview-dialog';
 previewDialog.className='wv-pdf-preview-dialog';
 previewDialog.innerHTML=`
  <div class="wv-pdf-item-top">
   <strong id="wv-pdf-preview-title">원본 PDF 페이지</strong>
   <button type="button" class="wv-pdf-btn small" id="wv-pdf-preview-close">닫기</button>
  </div>
  <p class="wv-pdf-status" id="wv-pdf-preview-status"></p>
  <img id="wv-pdf-preview-img" class="wv-pdf-preview-img" alt="선택한 PDF 원본 페이지 미리보기" hidden>
 `;
 document.body.append(previewDialog);

 const el=id=>view.querySelector('#'+id)||document.getElementById(id);
 const pickBtn=el('wv-pdf-pick-btn');
 const fileInfo=el('wv-pdf-file-info');
 const daySelect=el('wv-pdf-day-select');
 const startInput=el('wv-pdf-start-page');
 const endInput=el('wv-pdf-end-page');
 const offsetInput=el('wv-pdf-page-offset');
 const scanBtn=el('wv-pdf-scan-btn');
 const cancelBtn=el('wv-pdf-cancel-btn');
 const progressWrap=el('wv-pdf-progress-wrap');
 const progressFill=el('wv-pdf-progress-fill');
 const statusEl=el('wv-pdf-status');
 const textInput=el('wv-pdf-text-input');
 const textVerifyBtn=el('wv-pdf-text-verify-btn');
 const filterBar=el('wv-pdf-filter-bar');
 const applyMissingBtn=el('wv-pdf-apply-missing-btn');
 const listEl=el('wv-pdf-list');
 const previewTitle=document.getElementById('wv-pdf-preview-title');
 const previewStatus=document.getElementById('wv-pdf-preview-status');
 const previewImg=document.getElementById('wv-pdf-preview-img');
 document.getElementById('wv-pdf-preview-close').addEventListener('click',()=>previewDialog.close());

 let ranges={};
 let selectedPdf=null; // { name, pageCount }
 let activeSession=0;
 let scanning=false;
 let scannedCandidates=[];
 let auditItems=[];
 let activeFilter='needs';
 let previewReqId=0;
 let previewRequests=new Map();

 const getWords=()=>globalThis.WordvilleWords||[];
 const getBaseWords=()=>globalThis.WordvilleVocabOverrides?.getBaseWords?.()||getWords();
 const getStore=()=>globalThis.WordvilleVocabOverrides?.getStore?.()||M.emptyStore();
 const saveStore=store=>globalThis.WordvilleVocabOverrides?.saveStore?.(store)||false;

 function hasNativeBridge(){
  return !!globalThis.WordvillePdfAuditNative&&typeof globalThis.WordvillePdfAuditNative.pickPdf==='function';
 }

 function populateDays(){
  ranges=M.computeDayPageRanges(getWords());
  const prev=daySelect.value;
  daySelect.replaceChildren();
  for(let d=1;d<=30;d++){
   const r=ranges[d];
   const opt=document.createElement('option');
   opt.value=String(d);
   opt.textContent=r?`Day ${String(d).padStart(2,'0')} (${r.start}~${r.end}쪽)`:`Day ${String(d).padStart(2,'0')}`;
   daySelect.append(opt);
  }
  const idiomOpt=document.createElement('option');
  idiomOpt.value='0';
  idiomOpt.textContent=ranges[0]?`이디엄 (${ranges[0].start}~${ranges[0].end}쪽)`:'이디엄';
  daySelect.append(idiomOpt);
  const allOpt=document.createElement('option');
  allOpt.value='all';
  allOpt.textContent='전체 PDF (전 범위)';
  daySelect.append(allOpt);
  if(prev&&[...daySelect.options].some(o=>o.value===prev))daySelect.value=prev;
  else daySelect.value='26';
  syncPageInputs();
 }

 function syncPageInputs(){
  const val=daySelect.value;
  const offset=Number(offsetInput.value)||0;
  if(val==='all'){
   startInput.value='1';
   endInput.value=String(selectedPdf?.pageCount||565);
   return;
  }
  const r=ranges[Number(val)];
  if(r){
   const maxPage=selectedPdf?.pageCount||2000;
   startInput.value=String(Math.max(1,Math.min(maxPage,r.start+offset)));
   endInput.value=String(Math.max(1,Math.min(maxPage,r.end+offset)));
  }
 }

 daySelect.addEventListener('change',syncPageInputs);
 offsetInput.addEventListener('change',syncPageInputs);

 function setStatus(msg){
  statusEl.textContent=msg;
 }

 function updateScanUi(){
  scanBtn.disabled=scanning||!selectedPdf;
  pickBtn.disabled=scanning;
  cancelBtn.hidden=!scanning;
  progressWrap.hidden=!scanning;
  if(!hasNativeBridge()&&!selectedPdf){
   fileInfo.textContent='Android 앱에서 PDF 선택 지원 (웹에서는 아래 텍스트 검수 이용)';
  }
 }

 function recomputeAudit(){
  const dayVal=daySelect.value==='all'?null:Number(daySelect.value);
  const diff=M.compareCandidates(scannedCandidates,getWords(),{day:dayVal,ranges});
  auditItems=diff.items.map((item,idx)=>({...item,_key:`${item.kind}:${item.word}:${item.day??''}:${idx}`,skipped:false}));
  renderAll();
 }

 function overrideCount(){
  const s=getStore();
  return Object.keys(s.additions).length+Object.keys(s.edits).length;
 }

 function updateFilterCounts(){
  const active=auditItems.filter(x=>!x.skipped);
  const counts={
   missing:active.filter(x=>x.kind==='missing').length,
   missing_in_day:active.filter(x=>x.kind==='missing_in_day').length,
   diff:active.filter(x=>x.kind==='typo_candidate'||x.kind==='meaning_diff').length,
   matched:active.filter(x=>x.kind==='matched').length,
   applied:overrideCount()
  };
  counts.needs=counts.missing+counts.missing_in_day+counts.diff;
  const labels={
   needs:`조정 필요 (${counts.needs})`,
   missing:`앱에 없음 (${counts.missing})`,
   missing_in_day:`Day 누락 (${counts.missing_in_day})`,
   diff:`철자·뜻 확인 (${counts.diff})`,
   matched:`일치 (${counts.matched})`,
   manual:'직접 추가·수정',
   applied:`적용 내역 (${counts.applied})`
  };
  for(const btn of filterBar.querySelectorAll('[data-pdf-filter]')){
   const f=btn.dataset.pdfFilter;
   btn.textContent=labels[f]||btn.textContent;
   btn.classList.toggle('active',f===activeFilter);
  }
  const bulkCount=active.filter(x=>(x.kind==='missing'&&x.pdfMeaning)||(x.kind==='missing_in_day')).length;
  applyMissingBtn.hidden=bulkCount===0||activeFilter==='manual'||activeFilter==='applied'||activeFilter==='matched';
  if(!applyMissingBtn.hidden)applyMissingBtn.textContent=`✓ 누락 ${bulkCount}개 일괄 적용`;
 }

 function applyCandidate(item,wordVal,meaningVal,dayVal,pageVal){
  const store=getStore();
  const dayNum=Number(dayVal);
  const pageNum=Number(pageVal);
  const pages=Number.isInteger(pageNum)&&pageNum>0?[pageNum]:[];
  if(item.kind==='missing'){
   const {store:next}=M.upsertAddition(store,{
    word:wordVal,
    meaning:meaningVal,
    days:[dayNum],
    pdfPages:pages,
    sourceTypes:[dayNum===0?'이디엄':'완성']
   },getWords());
   saveStore(next);
   return `"${wordVal}" 단어를 Day ${dayNum===0?'이디엄':dayNum}에 추가했습니다.`;
  }
  if(item.kind==='missing_in_day'&&item.existing){
   const base=getBaseWords().find(w=>w.id===item.existing.id)||item.existing;
   const days=[...new Set([...(item.existing.days||[]),dayNum])].sort((a,b)=>a-b);
   const pdfPages=[...new Set([...(item.existing.pdfPages||[]),...pages])].sort((a,b)=>a-b);
   const mergedMeanings=meaningVal?M.splitSenses(meaningVal):(item.existing.meanings||M.splitSenses(item.existing.meaning));
   const {store:next}=M.upsertEdit(store,item.existing.id,{days,pdfPages,meanings:mergedMeanings},base);
   saveStore(next);
   return `"${item.existing.word}" 단어를 Day ${dayNum===0?'이디엄':dayNum}에 추가 연결했습니다.`;
  }
  if((item.kind==='typo_candidate'||item.kind==='meaning_diff')&&item.existing){
   const base=getBaseWords().find(w=>w.id===item.existing.id)||item.existing;
   const days=[...new Set([...(item.existing.days||[]),...(Number.isInteger(dayNum)?[dayNum]:[])])].sort((a,b)=>a-b);
   const pdfPages=[...new Set([...(item.existing.pdfPages||[]),...pages])].sort((a,b)=>a-b);
   const {store:next}=M.upsertEdit(store,item.existing.id,{
    word:wordVal,
    meaning:meaningVal,
    days,
    pdfPages
   },base);
   saveStore(next);
   return `"${item.existing.word}" → "${wordVal}" 조정을 저장했습니다. (기존 학습 기록 유지)`;
  }
  return '';
 }

 function openPagePreview(pdfPage){
  const pageNum=Number(pdfPage);
  if(!Number.isInteger(pageNum)||pageNum<1)return;
  previewTitle.textContent=`원본 PDF ${pageNum}쪽`;
  previewImg.hidden=true;
  previewImg.removeAttribute('src');
  if(!hasNativeBridge()||!selectedPdf){
   previewStatus.textContent='원본 페이지 미리보기는 Android 앱에서 PDF를 선택했을 때 사용할 수 있습니다.';
   previewDialog.showModal();
   return;
  }
  const offset=Number(offsetInput.value)||0;
  const physicalPage=Math.max(1,Math.min(selectedPdf.pageCount,pageNum+offset));
  previewStatus.textContent=`PDF ${physicalPage}쪽 이미지를 불러오는 중…`;
  previewDialog.showModal();
  const id=++previewReqId;
  previewRequests.set(id,physicalPage);
  globalThis.WordvillePdfAuditNative.renderPagePreview(physicalPage,id);
 }

 function renderCandidateCard(item){
  const card=document.createElement('article');
  card.className='wv-pdf-item';
  card.dataset.auditKind=item.kind;

  const top=document.createElement('div');
  top.className='wv-pdf-item-top';
  const left=document.createElement('div');
  left.className='wv-pdf-row';
  const badge=document.createElement('span');
  badge.className='wv-pdf-badge '+item.kind;
  badge.textContent=KIND_LABELS[item.kind]||item.kind;
  const title=document.createElement('strong');
  title.textContent=item.word;
  const meta=document.createElement('span');
  meta.className='wv-pdf-meta';
  meta.textContent=(item.day!==null&&item.day!==undefined?(item.day===0?'이디엄':`Day ${item.day}`):'Day 미정')+(item.page?` · p.${item.page}`:'');
  left.append(badge,title,meta);
  top.append(left);

  if(item.page&&selectedPdf&&hasNativeBridge()){
   const viewBtn=document.createElement('button');
   viewBtn.type='button';
   viewBtn.className='wv-pdf-btn small';
   viewBtn.textContent='👁 원본 쪽 보기';
   viewBtn.addEventListener('click',()=>openPagePreview(item.page));
   top.append(viewBtn);
  }
  card.append(top);

  if(item.existing){
   const cmp=document.createElement('div');
   cmp.className='wv-pdf-compare';
   const appLine=document.createElement('div');
   appLine.textContent=`현재 앱: ${item.existing.word} — ${item.existing.meaning} (Day ${(item.existing.days||[]).join(', ')})`;
   const pdfLine=document.createElement('div');
   pdfLine.textContent=`PDF 인식: ${item.word}${item.pdfMeaning?' — '+item.pdfMeaning:' (뜻 미인식)'}`;
   cmp.append(appLine,pdfLine);
   card.append(cmp);
  }

  if(item.kind==='matched'){
   const note=document.createElement('p');
   note.className='wv-pdf-meta';
   note.style.margin='0';
   note.textContent='앱 단어장에 정상 수록되어 있습니다.';
   card.append(note);
   return card;
  }

  const suggestedMeaning=(item.kind==='meaning_diff'||item.kind==='missing_in_day')&&item.existing
   ?M.splitSenses([item.existing.meaning,item.pdfMeaning].filter(Boolean).join('; ')).join('; ')
   :(item.pdfMeaning||item.existing?.meaning||'');
  const suggestedDay=item.day!==null&&item.day!==undefined?item.day:(daySelect.value==='all'?1:Number(daySelect.value));

  const grid=document.createElement('div');
  grid.className='wv-pdf-edit-grid';
  const wordInp=document.createElement('input');wordInp.type='text';wordInp.value=item.word;wordInp.placeholder='영문 단어';
  const dayInp=document.createElement('input');dayInp.type='number';dayInp.min='0';dayInp.max='30';dayInp.value=String(suggestedDay);
  const pageInp=document.createElement('input');pageInp.type='number';pageInp.min='1';pageInp.max='2000';pageInp.value=item.page?String(item.page):'';
  const meaningInp=document.createElement('input');meaningInp.type='text';meaningInp.value=suggestedMeaning;meaningInp.placeholder='한국어 뜻 (; 로 여러 뜻 구분)';

  const wrap=(label,input,full)=>{
   const l=document.createElement('label');
   if(full)l.className='full';
   l.textContent=label;
   l.append(input);
   return l;
  };
  grid.append(
   wrap('영문 단어',wordInp,false),
   wrap('Day (이디엄=0)',dayInp,false),
   wrap('한국어 뜻',meaningInp,true),
   wrap('PDF 쪽 (선택)',pageInp,false)
  );
  card.append(grid);

  const actions=document.createElement('div');
  actions.className='wv-pdf-actions';
  const applyBtn=document.createElement('button');
  applyBtn.type='button';
  applyBtn.className='wv-pdf-btn primary small';
  applyBtn.textContent=item.kind==='missing'?'✓ 새 단어로 추가':item.kind==='missing_in_day'?'✓ 이 Day에 추가':'✓ 기존 단어 조정';
  applyBtn.addEventListener('click',()=>{
   try{
    const msg=applyCandidate(item,wordInp.value,meaningInp.value,dayInp.value,pageInp.value);
    setStatus(msg);
    recomputeAudit();
   }catch(err){
    setStatus(err.message||'적용하지 못했습니다.');
   }
  });
  actions.append(applyBtn);

  if(item.kind==='typo_candidate'){
   const addNewBtn=document.createElement('button');
   addNewBtn.type='button';
   addNewBtn.className='wv-pdf-btn small';
   addNewBtn.textContent='+ 별도 새 단어로 추가';
   addNewBtn.addEventListener('click',()=>{
    try{
     const msg=applyCandidate({...item,kind:'missing',existing:null},wordInp.value,meaningInp.value,dayInp.value,pageInp.value);
     setStatus(msg);
     recomputeAudit();
    }catch(err){
     setStatus(err.message||'추가하지 못했습니다.');
    }
   });
   actions.append(addNewBtn);
  }

  const skipBtn=document.createElement('button');
  skipBtn.type='button';
  skipBtn.className='wv-pdf-btn small';
  skipBtn.textContent='건너뛰기';
  skipBtn.addEventListener('click',()=>{
   item.skipped=true;
   renderAll();
  });
  actions.append(skipBtn);
  card.append(actions);
  return card;
 }

 function renderManualPanel(){
  listEl.replaceChildren();
  const addCard=document.createElement('article');
  addCard.className='wv-pdf-item';
  addCard.innerHTML=`
   <strong>➕ 누락 단어 직접 추가</strong>
   <div class="wv-pdf-edit-grid">
    <label>영문 단어<input id="wv-manual-word" type="text" placeholder="예: across from"></label>
    <label>Day (이디엄=0)<input id="wv-manual-day" type="number" min="0" max="30" value="${daySelect.value==='all'?26:daySelect.value}"></label>
    <label class="full">한국어 뜻 (; 구분)<input id="wv-manual-meaning" type="text" placeholder="예: ~의 맞은편에; ~의 건너편에"></label>
    <label>PDF 쪽 (선택)<input id="wv-manual-page" type="number" min="1" max="2000" placeholder="예: 443"></label>
   </div>
   <div class="wv-pdf-actions">
    <button type="button" class="wv-pdf-btn primary small" id="wv-manual-add-btn">✓ 단어장에 추가</button>
   </div>
  `;
  addCard.querySelector('#wv-manual-add-btn').addEventListener('click',()=>{
   try{
    const w=addCard.querySelector('#wv-manual-word').value;
    const m=addCard.querySelector('#wv-manual-meaning').value;
    const d=Number(addCard.querySelector('#wv-manual-day').value);
    const p=Number(addCard.querySelector('#wv-manual-page').value);
    const {store:next,entry}=M.upsertAddition(getStore(),{
     word:w,meaning:m,days:[d],pdfPages:Number.isInteger(p)&&p>0?[p]:[]
    },getWords());
    saveStore(next);
    setStatus(`"${entry.word}" 단어를 추가했습니다.`);
    addCard.querySelector('#wv-manual-word').value='';
    addCard.querySelector('#wv-manual-meaning').value='';
    renderAll();
   }catch(err){setStatus(err.message||'추가하지 못했습니다.');}
  });

  const editCard=document.createElement('article');
  editCard.className='wv-pdf-item';
  editCard.innerHTML=`
   <strong>✏️ 기존 단어 검색 후 철자·뜻·Day 수정</strong>
   <div class="wv-pdf-row">
    <input id="wv-manual-search" type="search" placeholder="수정할 영문 단어 또는 뜻 검색…">
   </div>
   <div class="wv-pdf-list" id="wv-manual-search-results"></div>
  `;
  const searchInp=editCard.querySelector('#wv-manual-search');
  const resultsBox=editCard.querySelector('#wv-manual-search-results');
  const renderSearch=()=>{
   const q=searchInp.value.trim().toLowerCase();
   resultsBox.replaceChildren();
   if(q.length<2){
    resultsBox.innerHTML='<p class="wv-pdf-empty">2글자 이상 입력하면 기존 단어를 찾아 수정할 수 있습니다.</p>';
    return;
   }
   const hits=getWords().filter(w=>w.word.toLowerCase().includes(q)||w.meaning.toLowerCase().includes(q)).slice(0,12);
   if(!hits.length){
    resultsBox.innerHTML='<p class="wv-pdf-empty">일치하는 단어가 없습니다.</p>';
    return;
   }
   for(const w of hits){
    const box=document.createElement('div');
    box.className='wv-pdf-compare';
    const grid=document.createElement('div');grid.className='wv-pdf-edit-grid';
    const wi=document.createElement('input');wi.value=w.word;
    const di=document.createElement('input');di.value=(w.days||[]).join(', ');di.placeholder='예: 26 또는 1, 26';
    const mi=document.createElement('input');mi.value=w.meaning;
    const pi=document.createElement('input');pi.value=(w.pdfPages||[]).join(', ');pi.placeholder='예: 443';
    const wrap=(lbl,inp,full)=>{const l=document.createElement('label');if(full)l.className='full';l.textContent=lbl;l.append(inp);return l;};
    grid.append(wrap('영문',wi,false),wrap('Day 목록',di,false),wrap('한국어 뜻',mi,true),wrap('PDF 쪽 목록',pi,false));
    const btnRow=document.createElement('div');btnRow.className='wv-pdf-actions';
    const saveBtn=document.createElement('button');saveBtn.type='button';saveBtn.className='wv-pdf-btn primary small';saveBtn.textContent='✓ 수정 저장';
    saveBtn.addEventListener('click',()=>{
     try{
      const days=di.value.split(/[,\s]+/).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=30);
      const pdfPages=pi.value.split(/[,\s]+/).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=2000);
      const base=getBaseWords().find(b=>b.id===w.id)||w;
      const store=getStore();
      if(w.userAdded){
       const {store:next}=M.upsertAddition(store,{id:w.id,word:wi.value,meaning:mi.value,days:days.length?days:w.days,pdfPages},getWords());
       saveStore(next);
      }else{
       const {store:next}=M.upsertEdit(store,w.id,{word:wi.value,meaning:mi.value,days:days.length?days:w.days,pdfPages:pdfPages.length?pdfPages:w.pdfPages},base);
       saveStore(next);
      }
      setStatus(`"${wi.value}" 수정 사항을 반영했습니다.`);
      renderAll();
     }catch(err){setStatus(err.message||'저장하지 못했습니다.');}
    });
    btnRow.append(saveBtn);
    box.append(grid,btnRow);
    resultsBox.append(box);
   }
  };
  searchInp.addEventListener('input',renderSearch);
  renderSearch();
  listEl.append(addCard,editCard);
 }

 function renderAppliedPanel(){
  listEl.replaceChildren();
  const store=getStore();
  const tools=document.createElement('div');
  tools.className='wv-pdf-row';
  const exportBtn=document.createElement('button');exportBtn.type='button';exportBtn.className='wv-pdf-btn small';exportBtn.textContent='📤 조정 내역 JSON 복사/내보내기';
  const importBtn=document.createElement('button');importBtn.type='button';importBtn.className='wv-pdf-btn small';importBtn.textContent='📥 JSON 불러오기';
  const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.className='wv-pdf-btn danger small';resetBtn.textContent='↺ 조정 전체 초기화';
  exportBtn.addEventListener('click',()=>{
   const json=JSON.stringify(store,null,2);
   const blob=new Blob([json],{type:'application/json'});
   const url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download='wordville-vocab-overrides.json';a.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   setStatus('조정 내역을 wordville-vocab-overrides.json으로 내보냈습니다.');
  });
  importBtn.addEventListener('click',()=>{
   const raw=prompt('내보낸 wordville-vocab-overrides.json 내용을 붙여넣어 주세요.');
   if(!raw)return;
   try{
    const parsed=M.parseStore(raw);
    if(!M.hasOverrides(parsed))throw new Error('유효한 단어 조정 항목이 없습니다.');
    const merged=M.mergeOverrides(M.emptyStore(),store,parsed);
    saveStore(merged);
    setStatus('JSON 조정 내역을 불러와 반영했습니다.');
    renderAll();
   }catch(err){setStatus(err.message||'JSON 형식을 확인해 주세요.');}
  });
  resetBtn.addEventListener('click',()=>{
   if(!M.hasOverrides(store))return;
   if(!confirm('추가·수정한 단어 조정을 모두 초기화할까요? 기존 XP·복습 기록·이미지는 삭제되지 않습니다.'))return;
   saveStore(M.emptyStore());
   setStatus('모든 단어 조정을 기본 상태로 되돌렸습니다.');
   renderAll();
  });
  tools.append(exportBtn,importBtn,resetBtn);
  listEl.append(tools);

  const additions=Object.values(store.additions);
  const edits=Object.entries(store.edits);
  if(!additions.length&&!edits.length){
   const empty=document.createElement('p');empty.className='wv-pdf-empty';empty.textContent='아직 적용된 단어 조정이 없습니다.';
   listEl.append(empty);
   return;
  }
  for(const item of additions){
   const card=document.createElement('article');card.className='wv-pdf-item';
   card.innerHTML=`<div class="wv-pdf-item-top"><div><span class="wv-pdf-badge missing">추가됨</span> <strong></strong> <span class="wv-pdf-meta"></span></div><button type="button" class="wv-pdf-btn small">되돌리기</button></div><div class="wv-pdf-compare"></div>`;
   card.querySelector('strong').textContent=item.word;
   card.querySelector('.wv-pdf-meta').textContent=`Day ${item.days.join(', ')}${item.pdfPages.length?' · p.'+item.pdfPages.join(', '):''}`;
   card.querySelector('.wv-pdf-compare').textContent=item.meaning;
   card.querySelector('button').addEventListener('click',()=>{
    const {store:next}=M.revertOverride(getStore(),item.id);
    saveStore(next);
    setStatus(`"${item.word}" 추가를 되돌렸습니다.`);
    recomputeAudit();
   });
   listEl.append(card);
  }
  for(const [id,edit] of edits){
   const orig=getBaseWords().find(w=>w.id===id);
   const card=document.createElement('article');card.className='wv-pdf-item';
   card.innerHTML=`<div class="wv-pdf-item-top"><div><span class="wv-pdf-badge typo_candidate">수정됨</span> <strong></strong> <span class="wv-pdf-meta"></span></div><button type="button" class="wv-pdf-btn small">기본값 복원</button></div><div class="wv-pdf-compare"></div>`;
   card.querySelector('strong').textContent=edit.word||orig?.word||id;
   card.querySelector('.wv-pdf-meta').textContent=`Day ${(edit.days||orig?.days||[]).join(', ')}`;
   card.querySelector('.wv-pdf-compare').textContent=`변경 후: ${edit.meaning||orig?.meaning||''}${orig?' / 기본값: '+orig.word+' — '+orig.meaning:''}`;
   card.querySelector('button').addEventListener('click',()=>{
    const {store:next}=M.revertOverride(getStore(),id);
    saveStore(next);
    setStatus(`"${orig?.word||id}" 단어를 기본값으로 복원했습니다.`);
    recomputeAudit();
   });
   listEl.append(card);
  }
 }

 function renderAll(){
  updateFilterCounts();
  if(activeFilter==='manual'){renderManualPanel();return;}
  if(activeFilter==='applied'){renderAppliedPanel();return;}
  listEl.replaceChildren();
  const visible=auditItems.filter(item=>{
   if(item.skipped)return false;
   if(activeFilter==='needs')return item.kind!=='matched';
   if(activeFilter==='diff')return item.kind==='typo_candidate'||item.kind==='meaning_diff';
   return item.kind===activeFilter;
  });
  if(!visible.length){
   const p=document.createElement('p');p.className='wv-pdf-empty';
   p.textContent=auditItems.length?'이 분류에 해당하는 항목이 없습니다.':'PDF 검증을 실행하거나 "직접 추가·수정" 탭을 이용해 보세요.';
   listEl.append(p);
   return;
  }
  const frag=document.createDocumentFragment();
  for(const item of visible.slice(0,120))frag.append(renderCandidateCard(item));
  listEl.append(frag);
  if(visible.length>120){
   const moreNote=document.createElement('p');moreNote.className='wv-pdf-empty';
   moreNote.textContent=`상위 120개만 표시 중입니다 (전체 ${visible.length}개). Day 단위로 나누어 검수하면 더 편리합니다.`;
   listEl.append(moreNote);
  }
 }

 filterBar.addEventListener('click',e=>{
  const btn=e.target.closest('[data-pdf-filter]');
  if(!btn)return;
  activeFilter=btn.dataset.pdfFilter;
  renderAll();
 });

 applyMissingBtn.addEventListener('click',()=>{
  const targets=auditItems.filter(x=>!x.skipped&&((x.kind==='missing'&&x.pdfMeaning)||x.kind==='missing_in_day'));
  if(!targets.length)return;
  let store=getStore(),applied=0;
  for(const item of targets){
   try{
    const dayNum=item.day!==null&&item.day!==undefined?item.day:(daySelect.value==='all'?1:Number(daySelect.value));
    const pages=item.page?[item.page]:[];
    if(item.kind==='missing'){
     store=M.upsertAddition(store,{word:item.word,meaning:item.pdfMeaning,days:[dayNum],pdfPages:pages},getWords()).store;
     applied++;
    }else if(item.kind==='missing_in_day'&&item.existing){
     const base=getBaseWords().find(w=>w.id===item.existing.id)||item.existing;
     const days=[...new Set([...(item.existing.days||[]),dayNum])].sort((a,b)=>a-b);
     const pdfPages=[...new Set([...(item.existing.pdfPages||[]),...pages])].sort((a,b)=>a-b);
     store=M.upsertEdit(store,item.existing.id,{days,pdfPages},base).store;
     applied++;
    }
   }catch{}
  }
  if(applied>0){
   saveStore(store);
   setStatus(`누락 단어 ${applied}개를 일괄 적용했습니다.`);
   recomputeAudit();
  }
 });

 pickBtn.addEventListener('click',()=>{
  if(!hasNativeBridge()){
   setStatus('Android 앱에서 내 PDF 파일을 선택할 수 있습니다. 웹에서는 아래 "텍스트/목록으로 검수"를 이용해 주세요.');
   const details=el('wv-pdf-text-fallback');
   if(details)details.open=true;
   return;
  }
  setStatus('PDF 파일 선택 창을 여는 중…');
  globalThis.WordvillePdfAuditNative.pickPdf();
 });

 scanBtn.addEventListener('click',()=>{
  if(!selectedPdf||!hasNativeBridge()||scanning)return;
  const start=Math.max(1,Math.min(selectedPdf.pageCount,Number(startInput.value)||1));
  const end=Math.max(start,Math.min(selectedPdf.pageCount,Number(endInput.value)||start));
  const pages=[];
  for(let p=start;p<=end;p++)pages.push(p);
  if(pages.length>80&&!confirm(`총 ${pages.length}쪽을 OCR로 검사합니다. 몇 분 정도 걸릴 수 있으며 언제든 중단할 수 있습니다. 진행할까요?`))return;
  scannedCandidates=[];
  auditItems=[];
  activeFilter='needs';
  scanning=true;
  activeSession++;
  progressFill.style.width='0%';
  updateScanUi();
  renderAll();
  setStatus(`PDF ${start}~${end}쪽 (${pages.length}쪽) 오프라인 OCR 검증을 시작합니다…`);
  globalThis.WordvillePdfAuditNative.scanPages(JSON.stringify(pages),activeSession);
 });

 cancelBtn.addEventListener('click',()=>{
  if(!scanning)return;
  setStatus('검증을 중단하는 중…');
  try{globalThis.WordvillePdfAuditNative?.cancelScan();}catch{}
 });

 textVerifyBtn.addEventListener('click',()=>{
  const raw=textInput.value.trim();
  if(!raw){setStatus('검증할 영문·뜻 텍스트를 입력해 주세요.');return;}
  const pageHint=Number(startInput.value)||null;
  scannedCandidates=M.extractCandidatesFromText(raw,pageHint);
  activeFilter='needs';
  recomputeAudit();
  setStatus(`텍스트에서 후보 ${scannedCandidates.length}개를 추출해 현재 단어장과 대조했습니다.`);
 });

 // Native Android callbacks
 globalThis.WordvillePdfAudit={
  open(){
   if(!Object.keys(ranges).length&&getWords().length)populateDays();
   updateScanUi();
   renderAll();
  },
  onPdfSelected(json){
   let info;
   try{info=typeof json==='string'?JSON.parse(json):json;}catch{return;}
   if(info.error){
    setStatus('PDF를 열지 못했습니다: '+info.error);
    return;
   }
   selectedPdf={name:info.name||'선택한 PDF',pageCount:Number(info.pageCount)||0};
   fileInfo.textContent=`${selectedPdf.name} · 총 ${selectedPdf.pageCount}쪽`;
   syncPageInputs();
   updateScanUi();
   setStatus(`"${selectedPdf.name}" (${selectedPdf.pageCount}쪽) 준비 완료! Day 또는 쪽 범위를 확인한 뒤 "PDF 검증 시작"을 눌러주세요.`);
  },
  onPageResult(json){
   let payload;
   try{payload=typeof json==='string'?JSON.parse(json):json;}catch{return;}
   if(!scanning||payload.sessionId!==activeSession)return;
   const offset=Number(offsetInput.value)||0;
   const logicalPage=Math.max(1,(Number(payload.page)||1)-offset);
   if(Array.isArray(payload.lines)&&payload.lines.length){
    const pageCandidates=M.extractCandidatesFromLines(payload.lines,logicalPage);
    scannedCandidates.push(...pageCandidates);
   }
   const pct=Math.min(100,Math.round(((Number(payload.index)||0)/Math.max(1,Number(payload.total)||1))*100));
   progressFill.style.width=pct+'%';
   setStatus(`PDF 검증 중… ${payload.index} / ${payload.total}쪽 (p.${payload.page}, 후보 ${scannedCandidates.length}개 추출)`);
   recomputeAudit();
  },
  onScanComplete(json){
   let payload;
   try{payload=typeof json==='string'?JSON.parse(json):json;}catch{return;}
   if(payload.sessionId!==activeSession)return;
   scanning=false;
   updateScanUi();
   recomputeAudit();
   const needs=auditItems.filter(x=>x.kind!=='matched').length;
   if(payload.error)setStatus(`검증 중 오류가 발생했습니다: ${payload.error}`);
   else if(payload.cancelled)setStatus(`검증을 중단했습니다. 지금까지 ${payload.scannedCount||0}쪽에서 조정 후보 ${needs}개를 찾았습니다.`);
   else setStatus(`검증 완료! ${payload.scannedCount||0}쪽에서 후보 ${scannedCandidates.length}개를 대조해 조정 필요 ${needs}건을 찾았습니다.`);
  },
  onPreviewResult(json){
   let payload;
   try{payload=typeof json==='string'?JSON.parse(json):json;}catch{return;}
   if(!previewRequests.has(payload.requestId))return;
   previewRequests.delete(payload.requestId);
   if(payload.error||!payload.dataUrl){
    previewStatus.textContent='원본 페이지를 불러오지 못했습니다: '+(payload.error||'오류');
    return;
   }
   previewStatus.textContent='';
   previewImg.src=payload.dataUrl;
   previewImg.hidden=false;
  }
 };

 document.addEventListener('wordville-words-ready',()=>{populateDays();updateScanUi();renderAll();});
 document.addEventListener('wordville-vocab-updated',()=>{ranges=M.computeDayPageRanges(getWords());renderAll();});
 if(getWords().length){populateDays();updateScanUi();renderAll();}
})();
