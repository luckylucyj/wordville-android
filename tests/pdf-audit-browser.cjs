const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||undefined,
  headless:true,
  args:['--no-sandbox']
 });
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.addInitScript(()=>{
   localStorage.setItem('wordville.rebuilt.v1',JSON.stringify({
    version:1,xp:70,coins:21,reviews:{reservation:{attempts:2,streak:1,due:9999999999999}},concepts:[]
   }));
   window.WordvillePdfAuditNative={
    pickPdf(){
     setTimeout(()=>window.WordvillePdfAudit.onPdfSelected(JSON.stringify({name:'hackers_toeic.pdf',pageCount:565,error:''})),10);
    },
    scanPages(pagesJson,sessionId){
     const pages=JSON.parse(pagesJson);
     setTimeout(()=>{
      window.WordvillePdfAudit.onPageResult(JSON.stringify({
       sessionId,page:pages[0]||443,index:1,total:pages.length,
       lines:[
        {t:'across from',x:0.08,y:0.12,w:0.15,h:0.02},
        {t:'~의 맞은편에, ~의 건너편에',x:0.25,y:0.122,w:0.24,h:0.02},
        {t:'checkbook',x:0.08,y:0.18,w:0.14,h:0.02},
        {t:'수표책',x:0.25,y:0.182,w:0.10,h:0.02},
        {t:'password',x:0.08,y:0.24,w:0.14,h:0.02},
        {t:'비밀번호; 암호 코드',x:0.25,y:0.242,w:0.18,h:0.02}
       ]
      }));
      window.WordvillePdfAudit.onScanComplete(JSON.stringify({sessionId,cancelled:false,scannedCount:1,error:''}));
     },20);
    },
    cancelScan(){},
    renderPagePreview(pageNumber,requestId){
     const tinyPng='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0ioAAAAASUVORK5CYII=';
     setTimeout(()=>window.WordvillePdfAudit.onPreviewResult(JSON.stringify({requestId,page:pageNumber,dataUrl:tinyPng,error:''})),10);
    }
   };
  });

  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>Array.isArray(window.WordvilleWords)&&window.WordvilleWords.length===5621);

  // Open PDF audit via More menu
  await page.locator('[data-screen="more"]').click();
  await page.locator('#wv-more-panel [data-more="pdf-audit"]').click();
  assert.equal(await page.locator('#wv-pdf-audit-view').isVisible(),true);

  // Pick PDF and scan Day 26
  await page.locator('#wv-pdf-pick-btn').click();
  await page.waitForFunction(()=>document.getElementById('wv-pdf-file-info').textContent.includes('hackers_toeic.pdf'));
  await page.locator('#wv-pdf-day-select').selectOption('26');
  await page.locator('#wv-pdf-start-page').fill('443');
  await page.locator('#wv-pdf-end-page').fill('443');
  await page.locator('#wv-pdf-scan-btn').click();

  await page.waitForFunction(()=>document.querySelectorAll('#wv-pdf-list .wv-pdf-item').length===2);
  // Preview original PDF page works
  await page.locator('#wv-pdf-list .wv-pdf-item').first().getByRole('button',{name:/원본 쪽 보기/}).click();
  await page.waitForFunction(()=>!document.getElementById('wv-pdf-preview-img').hidden);
  await page.locator('#wv-pdf-preview-close').click();

  // Apply missing word 'checkbook'
  await page.locator('#wv-pdf-list .wv-pdf-item[data-audit-kind="missing"] button.primary').click();
  await page.waitForFunction(()=>window.WordvilleWords.length===5622);
  const added=await page.evaluate(()=>window.WordvilleWords.find(w=>w.word==='checkbook'));
  assert.equal(added.meaning,'수표책');
  assert.deepEqual(added.days,[26]);

  // Reload page and confirm persistence & preserved XP/reviews
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>Array.isArray(window.WordvilleWords)&&window.WordvilleWords.length===5622);
  const savedLearning=await page.evaluate(()=>JSON.parse(localStorage.getItem('wordville.rebuilt.v1')));
  assert.equal(savedLearning.xp,70);
  assert.equal(savedLearning.reviews.reservation.attempts,2);

  // Confirm checkbook shows up in Day 26 Learn tab
  await page.locator('[data-screen="learn"]').click();
  await page.locator('#day-filter').selectOption('26');
  await page.locator('#search').fill('checkbook');
  await page.waitForFunction(()=>document.getElementById('words').textContent.includes('checkbook'));
  assert.match(await page.locator('#words').innerText(),/수표책/);

  assert.deepEqual(errors,[]);
  console.log('pdf-audit-browser.cjs passed');
 }finally{
  await browser.close();
 }
})();
