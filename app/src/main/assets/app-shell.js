/* Wordville full-screen app shell. Existing vocabulary and progress state are untouched. */
(() => {
'use strict';
const get=id=>document.getElementById(id);
const main=document.querySelector('main'),village=document.querySelector('.village-section');
const map=get('wv-map-view'),places=get('wv-places-view');
const learnTabs=['learn','review','lab','book'];
const tabDefs=[
 ['town','🏘','마을'],
 ['places','🏠','장소'],
 ['residents','👥','주민'],
 ['learn','📖','단어'],
 ['review','↻','복습'],
 ['more','☰','더보기']
];
let current='town',lastScreen='town';
const lastTabKey='wordville.last-learning-tab.v1';
const rememberedScreens=new Set(['town','places','residents','learn','review','lab','book','notes','gallery','account','sentences','interpretation','schedule','solo','pdf-audit']);
let resumeScreen='town';
try{
 const local=localStorage.getItem(lastTabKey);
 if(rememberedScreens.has(local))resumeScreen=local;
 else {
  const native=globalThis.WordvilleSettings?.getLastTab();
  if(rememberedScreens.has(native))resumeScreen=native;
 }
}catch{
 try{
  const native=globalThis.WordvilleSettings?.getLastTab();
  if(rememberedScreens.has(native))resumeScreen=native;
 }catch{}
}
const residents=document.createElement('section');
residents.id='wv-residents-view';
residents.className='wv-residents-screen';
residents.dataset.mode='portraits';
residents.setAttribute('aria-label','Wordville 주민 만나기');
residents.hidden=true;
const heading=document.createElement('div');heading.className='wv-residents-header';
heading.innerHTML='<small>MEET YOUR NEIGHBORS</small><h2>마을 주민 12명</h2><p>주민을 선택하면 대화하고 관련 영어 단어를 배울 수 있어요.</p>';
residents.append(heading);
const oldNeighbors=document.querySelector('.neighbors');
const oldDialogue=get('village-dialogue');
const oldFeed=document.querySelector('.conversation-feed');
if(oldNeighbors){oldNeighbors.open=true;residents.append(oldNeighbors);}
if(oldDialogue)residents.append(oldDialogue);
if(oldFeed)residents.append(oldFeed);
// The town map is a full-screen canvas; the full-day editor belongs to the
// scrollable Residents tab, not clipped below the canvas.
const scheduleDetails=get('wv-resident-schedule');
// The 24-hour editor is a separate scrollable screen, outside the clipped village map.
const scheduleScreen=document.createElement('section');
scheduleScreen.id='wv-schedule-view';scheduleScreen.hidden=true;
if(scheduleDetails)scheduleScreen.append(scheduleDetails);
main.append(scheduleScreen);
const studyPicker=get('wv-resident-study-picker');if(studyPicker)residents.append(studyPicker);
const jumpStatus=get('wv-visit-feedback');if(jumpStatus)residents.append(jumpStatus);
village.append(residents);
const wrap=document.querySelector('.canvas-wrap');
const mapHeader=document.createElement('div');mapHeader.className='wv-map-header';
wrap.prepend(mapHeader);
const timeBadge=document.querySelector('.time-badge');
if(timeBadge){
 const clockStack=document.createElement('div');clockStack.className='wv-clock-stack';
 timeBadge.classList.add('wv-world-clock');clockStack.append(timeBadge);
 const periods=get('wv-town-periods');if(periods)clockStack.append(periods);
 mapHeader.append(clockStack);
}
const controls=document.querySelector('.village-controls');
const timeNote=document.querySelector('.time-note');
const toolButton=document.createElement('button');
toolButton.id='wv-map-tools';
toolButton.type='button';
toolButton.textContent='⚙';
toolButton.title='마을 시간과 주민 움직임';
toolButton.setAttribute('aria-label','마을 설정 펼치기');
toolButton.setAttribute('aria-expanded','false');
mapHeader.append(toolButton);
const mapToolbar=document.createElement('div');mapToolbar.className='wv-map-toolbar';
const exploreButton=document.createElement('button');
exploreButton.id='wv-visit-places';exploreButton.type='button';
exploreButton.textContent='🏠 장소 둘러보기';
exploreButton.setAttribute('aria-label','마을의 장소 17곳과 주민의 집 선택하기');
exploreButton.addEventListener('click',()=>activate('places'));
mapToolbar.append(exploreButton,wrap.querySelector('.zoom-controls'));
wrap.append(mapToolbar);
const toolPanel=document.createElement('div');
toolPanel.id='wv-map-tool-panel';toolPanel.hidden=true;
if(controls)toolPanel.append(controls);
if(timeNote)toolPanel.append(timeNote);
const zoneControls=document.querySelector('.wv-map-zones');
if(zoneControls)toolPanel.append(zoneControls);
const zoneTip=document.querySelector('.wv-map-tip');
if(zoneTip)toolPanel.append(zoneTip);
wrap.append(toolPanel);
toolButton.addEventListener('click',()=>{
 toolPanel.hidden=!toolPanel.hidden;
 toolButton.setAttribute('aria-expanded',String(!toolPanel.hidden));
});
const soloShortcut=document.createElement('button');
soloShortcut.id='wv-solo-shortcut';soloShortcut.type='button';
soloShortcut.textContent='🎮 1인용 단어 게임 · 내 방';
soloShortcut.addEventListener('click',()=>activate('solo'));
const pdfAuditShortcut=document.createElement('button');
pdfAuditShortcut.id='wv-pdf-audit-shortcut';pdfAuditShortcut.type='button';
pdfAuditShortcut.className='wv-pdf-shortcut-btn';
pdfAuditShortcut.textContent='📄 PDF 검수';
pdfAuditShortcut.addEventListener('click',()=>activate('pdf-audit'));
get('learn')?.querySelector('.wv-day-summary')?.append(soloShortcut,pdfAuditShortcut);
const oldNav=get('wv-learning-nav');
const account=document.createElement('section');
account.id='wv-account-view';account.hidden=true;account.className='wv-account-screen';
const accHeading=document.createElement('div');accHeading.innerHTML='<h2>계정과 기록</h2><p>기존 학습 기록과 저장 이미지를 안전하게 관리합니다.</p>';
account.append(accHeading);
// Match by a stable element ID. Display text is translated before this script runs.
const accountCard=get('wv-migration-card');
if(accountCard)account.append(accountCard);
const cloud=document.querySelector('.cloud-panel');if(cloud)account.append(cloud);
const foot=main.querySelector('footer');if(foot)account.append(foot);
main.append(account);
const dock=document.createElement('nav');dock.className='wv-bottom-dock';
dock.id='wv-bottom-dock';dock.setAttribute('aria-label','Wordville 화면 이동');
const buttons=new Map();
for(const [key,icon,label] of tabDefs){
 const b=document.createElement('button');b.type='button';b.className='wv-dock-tab';
 b.dataset.screen=key;
 b.setAttribute('aria-label',label+(key==='more'?' 메뉴':' 화면'));
 b.innerHTML='<span aria-hidden="true" class="wv-dock-icon">'+icon+'</span><span class="wv-dock-label">'+label+'</span>';
 b.addEventListener('click',()=>key==='more'?toggleMore():activate(key));
 dock.append(b);buttons.set(key,b);
}
document.body.append(dock);
const more=document.createElement('div');more.id='wv-more-panel';more.className='wv-more-panel';
more.setAttribute('aria-label','Wordville 추가 기능');more.hidden=true;
for(const [key,icon,label] of [['solo','🎮','혼자 하는 단어 게임'],['pdf-audit','📄','PDF 단어 검수'],['sentences','✍','나의 영어 문장'],['interpretation','✓','해석 피드백'],['notes','📝','Day별 생각코딩 노트'],['gallery','🖼️','기억 이미지 보관함'],['schedule','🕒','주민 일정 관리'],['lab','✦','단어 조합실'],['book','▧','개념 도감'],['account','⚙','계정·동기화']]){
 const b=document.createElement('button');b.type='button';b.dataset.more=key;
 const symbol=document.createElement('span');symbol.textContent=icon+' ';symbol.setAttribute('aria-hidden','true');
 const title=document.createElement('span');title.className='wv-more-text';title.dataset.sourceLabel=label;
 title.textContent=globalThis.WordvilleI18n?.translate(label)||label;
 b.append(symbol,title);b.addEventListener('click',()=>key==='schedule'?openResidentSchedule():activate(key));more.append(b);
}
function translateMore(){
 for(const title of more.querySelectorAll('.wv-more-text')){
  title.textContent=globalThis.WordvilleI18n?.translate(title.dataset.sourceLabel)||title.dataset.sourceLabel;
 }
}
document.addEventListener('wordville-language-changed',translateMore);
document.body.append(more);
function toggleMore(){
 const toOpen=more.hidden;more.hidden=!toOpen;
 buttons.get('more').setAttribute('aria-expanded',String(toOpen));
}
function openResidentSchedule(){
 activate('schedule');
 if(scheduleDetails){scheduleDetails.hidden=false;scheduleDetails.open=true;}
 scheduleScreen.scrollTop=0;
}
function activate(screen){
 if(!['town','places','residents','learn','review','lab','book','notes','gallery','account','sentences','interpretation','schedule','solo','pdf-audit'].includes(screen))return;
 current=screen;lastScreen=screen;
 // Restore the Word tab only when it was the last active screen. Other tabs
 // still use their normal startup behavior without resuming unfinished quizzes.
 const rememberedTab=screen;
 try{localStorage.setItem(lastTabKey,rememberedTab);}catch{}
 try{globalThis.WordvilleSettings?.saveLastTab(rememberedTab);}catch{}
 if(screen!=='town'){toolPanel.hidden=true;toolButton.setAttribute('aria-expanded','false');}
 more.hidden=true;buttons.get('more').setAttribute('aria-expanded','false');
 document.body.dataset.screen=screen;
 village.hidden=!['town','places','residents'].includes(screen);
 // Screen visibility must be committed BEFORE invoking the separate venue
 // renderer. An image/canvas failure must never strand the dock on a blank page.
 if(screen==='town'){
   map.hidden=false;places.hidden=true;residents.hidden=true;
 } else if(screen==='places'){
   map.hidden=true;places.hidden=false;residents.hidden=true;
 } else if(screen==='residents'){
   map.hidden=true;places.hidden=true;residents.hidden=false;residents.dataset.mode='portraits';
   if(oldDialogue)oldDialogue.hidden=true;
 }
 if(screen==='town'||screen==='places'){
   try{globalThis.WordvillePlaces?.show(screen==='places'?'places':'map');}
   catch(error){console.error('Wordville screen transition failed',screen,error);}
 }
 for(const id of learnTabs){
  if(learnTabs.includes(screen)){
   const legacy=oldNav?.querySelector('[data-tab="'+screen+'"]');
   if(legacy && id===screen)legacy.click();
  }
  get(id).hidden=screen!==id;
 }
 get('wv-notes-view').hidden=screen!=='notes';
 get('wv-sentences-view').hidden=screen!=='sentences';
 get('wv-interpretation-view').hidden=screen!=='interpretation';
 const soloView=get('wv-solo-view');if(soloView)soloView.hidden=screen!=='solo';
 if(screen==='solo')globalThis.WordvilleSolo?.open();
 const pdfAuditView=get('wv-pdf-audit-view');if(pdfAuditView)pdfAuditView.hidden=screen!=='pdf-audit';
 if(screen==='pdf-audit')globalThis.WordvillePdfAudit?.open();
 scheduleScreen.hidden=screen!=='schedule';
  get('wv-gallery-view').hidden=screen!=='gallery';
  if(screen==='gallery')globalThis.WordvilleGallery?.renderArchive();
 account.hidden=screen!=='account';
 for(const [key,b] of buttons){
  const active=key===screen||(key==='more'&&['notes','gallery','lab','book','account','sentences','interpretation','schedule','solo','pdf-audit'].includes(screen));
  b.setAttribute('aria-current',active?'page':'false');
  b.setAttribute('aria-selected',String(active));
 }
 const brand=document.querySelector('.brand');
 if(brand&&!brand.querySelector('.wv-logo')){
  const logo=document.createElement('img');
  logo.src='favicon.svg';logo.alt='';logo.className='wv-logo';
  brand.replaceChildren(logo,document.createTextNode('WORDVILLE'));
 }
 main.scrollTop=0;
 if(screen==='places')village.scrollTop=0;
 window.scrollTo({top:0,behavior:'instant'});
 if(screen==='town'){
   requestAnimationFrame(resizeVillage);
 }
}
function resizeVillage(){
 if(current!=='town')return;
 // The village renderer is the single authority for canvas DPR and backing size.
 globalThis.WordvilleVillage?.resize?.();
}
let resizeObserver;
if(typeof ResizeObserver!=='undefined'){
 resizeObserver=new ResizeObserver(()=>{if(current==='town')resizeVillage();});
 resizeObserver.observe(wrap);
}
window.addEventListener('resize',resizeVillage);
document.addEventListener('wordville-resident-selected',event=>{
 if(event.detail?.stayInTown)return;
 // Explicit selection opens resident details; opening the Residents tab itself still shows portraits only.
 activate('residents');
 residents.dataset.mode='dialogue';
 if(oldDialogue)oldDialogue.hidden=false;
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!more.hidden){more.hidden=true;buttons.get('more').setAttribute('aria-expanded','false');}
});
globalThis.WordvilleShell={activate,get screen(){return current;},resizeVillage};
// Restore the exact tab after Android recreates the WebView. Initial document
// scripts run in order; some screens are mounted by later deferred scripts.
activate(resumeScreen);
if(resumeScreen!=='town'){
 setTimeout(()=>{if(current===resumeScreen)activate(resumeScreen);},0);
}
const loadingCover=get('wv-loading-cover'),townReference=globalThis.WordvilleHubMap?.image||globalThis.WordvilleWorldArt?.reference;
let startupFinished=false;
const finishStartup=()=>{
 if(startupFinished)return;
 startupFinished=true;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(loadingCover)loadingCover.hidden=true;}));
};
// Local vocabulary is the primary startup dependency. Do not wait for
// decorative town art to finish loading before showing saved study data.
document.addEventListener('wordville-words-ready',finishStartup,{once:true});
if(globalThis.WordvilleWords?.length)finishStartup();
// Never keep the user behind the loading overlay when an image resource hangs.
// Android's native WebView recovery separately handles a destroyed renderer.
setTimeout(()=>{if(loadingCover&&!loadingCover.hidden)finishStartup();},6500);
document.addEventListener('wordville-app-resume',()=>{
 resizeVillage();
 if(!startupFinished)finishStartup();
 else if(loadingCover)loadingCover.hidden=true;
});

if(!townReference||townReference.complete)finishStartup();
else{
 townReference.addEventListener('load',finishStartup,{once:true});
 townReference.addEventListener('error',finishStartup,{once:true});
}
})();
