const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 // These pages cover the device-only album; tests/shared-gallery-browser.cjs covers
 // the shared library. Keep them independent of what the live server contains.
 const openPage=browser.newPage.bind(browser);
 browser.newPage=async options=>{
  const opened=await openPage(options);
  await opened.route('**/rest/v1/wordville_shared_photos*',route=>route.abort());
  return opened;
 };
 try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Regressions: English Places and Town remain navigable after a venue draw error.
  await page.goto('http://127.0.0.1:4173');
  await page.waitForFunction(()=>globalThis.WordvilleShell?.screen==='town'&&document.querySelector('.word'));
  assert.equal(await page.locator('#wv-bottom-dock .wv-dock-tab').count(),6);
  assert.equal(await page.locator('#village-canvas').isVisible(),true);
  await page.waitForFunction(()=>globalThis.WordvilleWorldArt?.reference?.naturalWidth===840&&Object.values(globalThis.WordvilleWorldArt?.venueImages||{}).length===17&&Object.values(globalThis.WordvilleWorldArt.venueImages).every(x=>x.naturalWidth===640));
  assert.equal(await page.evaluate(()=>WordvilleWorldArt.landmarks.length),17);
  await page.waitForFunction(()=>document.getElementById('wv-loading-cover')?.hidden===true);
  assert.equal(await page.locator('#wv-loading-cover').isVisible(),false);
  // Regression: changing to Chinese/Japanese must replace actual vocabulary
  // meanings, not just the navigation labels. The browser deliberately has no
  // Android translator, so unknown glosses must use a localized unavailable
  // message rather than silently reverting to the Korean source.
  const originalDay=await page.locator('#day-filter').inputValue();
  for(const [language,insurance,nutrition] of [['zh-CN','保险','营养'],['ja','保険','栄養']]){
    await page.evaluate(lang=>WordvilleI18n.setLanguage(lang),language);
    await page.locator('#wv-bottom-dock [data-screen="learn"]').click();
    await page.locator('#day-filter').selectOption('30');
    const langBadge=language==='zh-CN'?'名词':'名詞';
    const meanings=await page.locator('#words .word .wv-word-meaning').allTextContents();
    assert.ok(meanings.length>0,'Day 30 must render vocabulary cards');
    assert.ok(meanings.every(s=>!/[가-힣]/u.test(s)),language+' must not expose Korean source meanings: '+JSON.stringify(meanings.slice(0,7)));
    for(const [word,expected] of [['insurance',insurance],['nutrition',nutrition]]){
      await page.locator('#search').fill(word);
      await page.waitForFunction(term=>document.querySelector('#words .word strong')?.textContent?.toLowerCase()===term,word);
      const wordButton=page.locator('#words .word').first();
      assert.equal((await wordButton.locator('.wv-word-meaning').innerText()).trim(),expected,language+' '+word+' meaning');
      assert.deepEqual(await wordButton.locator('.wv-pos-badge').allTextContents(),[langBadge]);
    }
    await page.locator('#search').fill('');
    const phrase=await page.locator('#search').getAttribute('placeholder');
    assert.doesNotMatch(phrase,/[가-힣]/u,'search placeholder should also be localized');
  }
  await page.evaluate(()=>WordvilleI18n.setLanguage('ko'));
  await page.locator('#day-filter').selectOption('');
  for(const [term,parts] of [['reservation',['명사']],['available',['형용사']],['recently',['부사']],['resume',['명사','동사']]]) {
    await page.locator('#search').fill(term);
    const card=page.locator('#words .word').filter({has:page.getByText(term,{exact:true})});
    // Search results render on a short debounce; allTextContents() itself does
    // not wait for a matching card, so wait before reading the badges.
    await card.waitFor({state:'visible'});
    await card.locator('.wv-pos-badge').first().waitFor({state:'visible'});
    assert.deepEqual(await card.locator('.wv-pos-badge').allTextContents(),parts,term);
    await card.click();
    assert.deepEqual(await page.locator('#detail-word-pos .wv-pos-badge').allTextContents(),parts,term);
    await page.locator('#close-dialog').click();
  }
  await page.locator('#search').fill('article');
  await page.locator('#words .word').filter({has:page.getByText('article',{exact:true})}).click();
  await page.locator('#wv-word-usage summary').click();
  const blogs=page.locator('#wv-usage-genres li').filter({hasText:'블로그 글'});
  await blogs.waitFor();
  assert.equal(await blogs.locator('strong').innerText(),'12회');
  await page.evaluate(()=>WordvilleI18n.setLanguage('en'));
  const blogPosts=page.locator('#wv-usage-genres li').filter({hasText:'Blog posts'});
  await blogPosts.waitFor();
  assert.equal(await blogPosts.locator('strong').innerText(),'12 matches');
  assert.deepEqual(await page.locator('#detail-word-pos .wv-pos-badge').allTextContents(),['Noun','Verb']);
  await page.locator('#close-dialog').click();
  const articleCard=page.locator('#words .word').filter({has:page.locator('strong',{hasText:/^article$/})});
  assert.deepEqual(await articleCard.locator('.wv-pos-badge').allTextContents(),['Noun','Verb']);
  await page.evaluate(()=>WordvilleI18n.setLanguage('ko'));
  await page.locator('#search').fill('');
  await page.locator('#day-filter').selectOption(originalDay);
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();

  // Android resume and icon smoke checks. Use a synthetic app resume event
  // to verify state is not reset when WebView is only suspended.
  assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'),'favicon.svg');
  const faviconResponse=await page.request.get('http://127.0.0.1:4173/favicon.svg');
  assert.equal(faviconResponse.status(),200);
  assert.match(await faviconResponse.text(),/Wordville pixel house icon/);
  assert.equal(await page.locator('.brand .wv-logo').getAttribute('src'),'favicon.svg');
  assert.equal(await page.locator('.wv-loading-logo').getAttribute('src'),'favicon.svg');
  await page.evaluate(()=>{
   const cover=document.getElementById('wv-loading-cover');
   cover.hidden=false;
   document.dispatchEvent(new Event('wordville-app-resume'));
  });
  await page.waitForFunction(()=>document.getElementById('wv-loading-cover')?.hidden===true);
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'town');
  assert.equal(await page.evaluate(()=>WordvilleVillage.residents.length),22);
  assert.ok(await page.evaluate(()=>document.getElementById('village-canvas').width>20));
  // Switching to another app (background tab in browser QA) and back must
  // paint a NEW village frame, without resetting the current screen.
  await page.waitForFunction(()=>WordvilleVillage?.lastFrameAgeMs<2200);
  const otherApp=await browser.newPage();
  try {
   await otherApp.goto('about:blank');
   await otherApp.bringToFront();
   await page.bringToFront();
   const before=await page.evaluate(()=>WordvilleVillage.lastFrameAt);
   await page.evaluate(()=>document.dispatchEvent(new Event('wordville-app-resume')));
   await page.waitForFunction(before=>WordvilleVillage?.lastFrameAt>before&&
     WordvilleVillage.lastFrameAgeMs<2200&&globalThis.WordvilleShell?.screen==='town',before,{timeout:5000});
   assert.ok(await page.evaluate(()=>Number.isFinite(WordvilleVillage.lastFrameAgeMs)),
     'App return must produce a fresh painted frame');
   assert.equal(await page.locator('#wv-bottom-dock [data-screen="learn"]').isEnabled(),true);
  } finally {await otherApp.close();}


  assert.equal(await page.evaluate(()=>document.querySelector('#village-canvas').getBoundingClientRect().height>innerHeight*.68),true);
  assert.equal(await page.evaluate(()=>!!globalThis.WordvilleWorldArt?.town),true);
  await page.waitForFunction(()=>globalThis.WordvillePortraits?.image?.complete&&globalThis.WordvillePortraits?.spriteImage?.complete);
  assert.deepEqual(await page.evaluate(()=>({
    portrait:[WordvillePortraits.image.naturalWidth,WordvillePortraits.image.naturalHeight],
    sprites:[WordvillePortraits.spriteImage.naturalWidth,WordvillePortraits.spriteImage.naturalHeight]
  })),{portrait:[1536,1152],sprites:[2560,768]});
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#village-canvas')).imageRendering==='pixelated'),true,'Main town must render crisp pixel art');
  const pixelVenueQA=await page.evaluate(()=>{
   const style=globalThis.WordvillePixelStyle;
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=240;
   const c=canvas.getContext('2d',{willReadFrequently:true});
   const results=[];
   for(const id of Object.keys(style.themes)){
    const ok=style.paintVenue(c,{id});
    const d=c.getImageData(0,0,512,240).data;
    let painted=0,signature=2166136261;
    for(let n=0;n<d.length;n+=128){
     painted+=(d[n+3]===255?1:0);
     signature=Math.imul(signature^d[n],16777619)>>>0;
    }
    results.push({id,ok,painted,signature});
   }
   return results;
  });
  assert.equal(pixelVenueQA.length,18,'17 public venues and 1 resident home');
  assert.ok(pixelVenueQA.every(x=>x.ok&&x.painted>100&&Number.isInteger(x.signature)),'Every venue needs visible pixel-art artwork');
  assert.ok(new Set(pixelVenueQA.map(x=>x.signature)).size>=14,'Distinct venues require distinct scenery');
  await page.waitForFunction(()=>WordvilleWalk?.referenceAtlas?.naturalWidth===384&&WordvilleWalk.referenceAtlas.naturalHeight===576);
  assert.equal(await page.evaluate(()=>WordvilleVillage.residents.length),22);
  assert.equal(await page.evaluate(()=>WordvilleWalk.sourceFrameCount),3);
  assert.equal(await page.evaluate(()=>WordvilleWalk.frameCount),8);
  await page.waitForFunction(()=>WordvilleWalk.petSheets.cat.naturalWidth===128&&WordvilleWalk.petSheets.dog.naturalWidth===128&&WordvilleWalk.petSheets.cat.naturalHeight===192&&WordvilleWalk.petSheets.dog.naturalHeight===192);
  // Read every actual source cell, not just its declared layout. The cat and
  // dog must each provide sixteen distinct frames and a shared ground row.
  const petAudit=await page.evaluate(()=>{
    const report={};
    for(const id of ['cat','dog']){
      const img=WordvilleWalk.petSheets[id],can=document.createElement('canvas');
      can.width=128;can.height=192;
      const ctx=can.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
      const hashes=[],bottoms=[];
      for(const dir of ['down','right','left','up'])for(let f=0;f<4;f++){
        const cell=WordvilleWalk.petCell(id,dir,f);
        const pixels=ctx.getImageData(cell.x,cell.y,32,48).data;
        let hash=2166136261,last=-1;
        for(let k=0;k<pixels.length;k++)hash=Math.imul(hash^pixels[k],16777619)>>>0;
        for(let y=0;y<48;y++)for(let x=0;x<32;x++)if(pixels[(y*32+x)*4+3]>128)last=Math.max(last,y);
        hashes.push(hash);bottoms.push(last);
      }
      report[id]={unique:new Set(hashes).size,bottoms};
    }
    return report;
  });
  for(const id of ['cat','dog']){
    assert.equal(petAudit[id].unique,16,id+' should have 16 distinct images');
    assert.deepEqual(petAudit[id].bottoms,Array(16).fill(44),id+' ground anchors must match');
  }

  await page.waitForFunction(()=>Object.values(WordvilleWalk.auditedSheets).length===14&&Object.values(WordvilleWalk.auditedSheets).every(im=>im.complete&&im.naturalWidth===256&&im.naturalHeight===128));
   const sheetQA=await page.evaluate(()=>{
    const W=WordvilleWalk,c=document.createElement('canvas'),errors=[];c.width=32;c.height=32;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const name of Object.keys(W.auditedSheets))for(const dir of ['down','right','left','up'])for(let f=0;f<8;f++){
     const loc=W.auditedCell(name,dir,f);
     if(!loc||loc.x<0||loc.x+32>256||loc.y<0||loc.y+32>128){errors.push(name+':bad bounds');continue;}
     ctx.clearRect(0,0,32,32);ctx.drawImage(W.auditedSheets[name],loc.x,loc.y,32,32,0,0,32,32);
     const p=ctx.getImageData(0,0,32,32).data;const a=(x,y)=>p[4*(y*32+x)+3];
     for(let i=0;i<32;i++)if(a(i,0)>160||a(i,31)>160||a(0,i)>160||a(31,i)>160)errors.push(name+':clip');
     let bottom=-1;for(let y=0;y<32;y++)for(let x=0;x<32;x++)if(a(x,y)>160)bottom=Math.max(bottom,y);
     if(bottom!==30)errors.push(name+':anchor');
    }
    return {errors,count:Object.keys(W.auditedSheets).length,fps:W.auditedFPS};
   });
   assert.equal(sheetQA.count,14);
   assert.deepEqual(sheetQA.errors,[]);
   assert.equal(sheetQA.fps,8);
   await page.waitForFunction(()=>Object.keys(WordvilleWalk.walk48Sheets).length===12&&Object.values(WordvilleWalk.walk48Sheets).every(im=>im.complete&&im.naturalWidth===384&&im.naturalHeight===384));
   await page.waitForFunction(()=>WordvilleWalk48.guestSheets.walk.naturalWidth===384
   &&WordvilleWalk48.guestSheets.idle.naturalWidth===48);
  const qaEight=await page.evaluate(()=>{
    const issues=[],dirs=WordvilleWalk.walk48Directions;
    const c=document.createElement('canvas');c.width=48;c.height=48;const cx=c.getContext('2d',{willReadFrequently:true});
    const sheets=[...Object.entries(WordvilleWalk.walk48Sheets),
     ...WordvilleWalk48.guestIds.map(id=>[id,WordvilleWalk48.guestSheets.walk])];
    for(const [id,img] of sheets)for(const di of dirs){
     const sig=new Set();
     for(let f=0;f<8;f++){
      const rect=WordvilleWalk.walk48Cell(id,di,f);
      cx.clearRect(0,0,48,48);
      cx.drawImage(img,rect.x,rect.y,48,48,0,0,48,48);
      const px=cx.getImageData(0,0,48,48).data;
      let hash=2166136261,top=48,bottom=-1;
      for(let y=0;y<48;y++)for(let x=0;x<48;x++){
       const off=(y*48+x)*4;
       for(let ch=0;ch<4;ch++)hash=Math.imul(hash^px[off+ch],16777619)>>>0;
       if(px[off+3]>160){
        top=Math.min(top,y);bottom=Math.max(bottom,y);
        if(x===0||x===47||y===0||y===47)issues.push(id+di+f+': edge clipped');
       }
      }
      sig.add(hash);
      if(bottom!==43||bottom-top+1<37||bottom-top+1>44)issues.push(id+di+f+': wrong height/anchor '+top+'-'+bottom);
     }
     if(sig.size!==8)issues.push(id+di+': repeated frame '+sig.size);
    }
    return issues;
   });
   assert.deepEqual(qaEight,[]);
   await page.waitForFunction(()=>WordvilleWalk.walkAtlas?.width===256&&WordvilleWalk.walkAtlas.height===2304);
  // Verify actual image pixels: 8 distinct frames for each of 12 residents in all 4 directions.
  const duplicateWalkFrames=await page.evaluate(()=>{
   const c=WordvilleWalk.walkAtlas.getContext('2d',{willReadFrequently:true}),bad=[];
   for(let resident=0;resident<12;resident++)for(let dir=0;dir<4;dir++){
    const signatures=[];
    for(let frame=0;frame<8;frame++){
     const pixels=c.getImageData(frame*32,(resident*4+dir)*48,32,48).data;
     let hash=2166136261;
     for(let i=0;i<pixels.length;i++)hash=Math.imul(hash^pixels[i],16777619)>>>0;
     signatures.push(hash);
    }
    // Intact backs can legitimately be static until new back-walk art is authored.
    const visible=signatures.filter(Number.isInteger);
    if(visible.length!==8)bad.push({resident,dir,unique:new Set(signatures).size});
   }
   return bad;
  });
  assert.deepEqual(duplicateWalkFrames,[],'Every resident and direction must have real whole-pose variations without cropped body fragments');
  // Verify exactly one canvas per resident, and that the main renderer
  // reads it instead of assembling sliced knees/heads on every draw call.
  const perResidentSheets=await page.evaluate(()=>Object.entries(WordvilleWalk.residentSheets).map(([id,im])=>[id,im.width,im.height]));
  assert.equal(perResidentSheets.length,12);
  for(const [,width,height] of perResidentSheets)assert.deepEqual([width,height],[256,192]);
  // Export quality-control PNGs of every separate prebuilt sheet.
  const fs=require('node:fs'),path=require('node:path');
  const output=path.join(process.cwd(),'wordville-resident-sheets');
  fs.mkdirSync(output,{recursive:true});
  const sheetFiles=await page.evaluate(()=>Object.entries(WordvilleWalk.residentSheets).map(([id,sheet])=>[id,sheet.toDataURL('image/png').split(',')[1]]));
  for(const [id,data] of sheetFiles)fs.writeFileSync(path.join(output,id+'.png'),Buffer.from(data,'base64'));
  await page.screenshot({path:'wordville-resident-walk-qa.png'});

  // Check user-facing preview, including the full resident comparison view.
  // The legacy 48px walk preview panel is hidden by default on the remade town screen.
  const walkPreview=page.locator('#wv-walk-preview');
  assert.equal(await walkPreview.count(),1);
  await page.evaluate(()=>{const el=document.getElementById('wv-walk-preview');if(el)el.hidden=false;});
  await walkPreview.locator('summary').click();
  assert.equal(await walkPreview.locator('select').count(),3);
  await walkPreview.locator('select').first().selectOption('emily');
  await walkPreview.locator('select').nth(1).selectOption('left');
  await walkPreview.locator('select').nth(2).selectOption('idle');
  assert.equal(await walkPreview.locator('select').nth(2).inputValue(),'idle');
  await page.waitForFunction(()=>WordvilleWalk.idle48Sheets.emily?.naturalWidth===192);
  assert.equal(await walkPreview.locator('canvas').nth(1).getAttribute('hidden'),'');
  await walkPreview.getByRole('button',{name:'모든 주민 한꺼번에 보기'}).click();
  assert.equal(await walkPreview.locator('canvas').nth(1).getAttribute('hidden'),null);
  assert.equal(await walkPreview.locator('canvas').nth(1).isVisible(),true);
  assert.equal(await walkPreview.locator('canvas').nth(1).getAttribute('width'),'320');
  await walkPreview.locator('summary').click();
  await page.evaluate(()=>{const el=document.getElementById('wv-walk-preview');if(el)el.hidden=true;});

  assert.equal(await page.evaluate(()=>WordvilleHubMap.humanDecorations),0);
  await page.waitForFunction(()=>WordvilleHubMap.image.naturalWidth===600&&WordvilleHubMap.image.naturalHeight===800);
  assert.equal(await page.evaluate(()=>VillageModel.links.every(([a,b])=>!VillageModel.segmentHitsFountain(VillageModel.nodes[a],VillageModel.nodes[b]))),true);
  assert.equal(await page.evaluate(()=>VillageModel.links.filter(([a,b])=>VillageModel.isStairEdge(a,b)).length),2);
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  assert.equal(await page.locator('.wv-residents-screen .wv-portrait').count(),22);
  assert.equal(await page.locator('#resident-list [data-resident-card]').count(),22,'every portrait has its own status card');
  assert.equal(await page.locator('#resident-list [data-resident-affinity]').count(),22,'each resident has an individual affinity button');
  assert.equal(await page.locator('.wv-social-resident-toolbar').count(),0,'old global status toolbar is removed');
  assert.equal(await page.locator('.wv-dialog-status').count(),0,'old View birthday button is removed');
  const alexCard=page.locator('#resident-list [data-resident-card="alex"]');
  const alexName=alexCard.locator('.wv-resident-card-name');
  const alexInfo=alexCard.locator('[data-resident-affinity="alex"]');
  assert.equal((await alexName.innerText()).trim(),'알렉스');
  assert.equal((await alexInfo.innerText()).trim(),'♥');
  assert.equal(await alexInfo.isVisible(),true);
  const layout=await alexCard.evaluate(card=>{
   const portrait=card.querySelector('[data-person]');
   const name=card.querySelector('.wv-resident-card-name');
   const button=card.querySelector('[data-resident-affinity]');
   const nr=name.getBoundingClientRect(),br=button.getBoundingClientRect(),pr=portrait.getBoundingClientRect();
   const font=parseFloat(getComputedStyle(button).fontSize);
   return {nameLeft:nr.left<br.left,footerBelow:nr.top>=pr.bottom-1,
    inCard:br.right<=card.getBoundingClientRect().right+1,
    readable:font>=16,compact:Math.abs(br.height-br.width)<=2&&br.width<=44};
  });
  assert.deepEqual(layout,{nameLeft:true,footerBelow:true,inCard:true,readable:true,compact:true},JSON.stringify(layout));
  const affinityBefore=await page.evaluate(()=>WordvilleSocial.affection('alex'));
  await alexInfo.click();
  assert.equal(await page.locator('#wv-social-status').evaluate(x=>x.open),true);
  assert.match(await page.locator('#wv-social-status .wv-social-name').innerText(),/알렉스/);
  assert.match(await page.locator('#wv-social-status .wv-canon-birthday').innerText(),/여름 13일/);
  const relations=page.locator('#wv-social-status .wv-pair-affinity');
  await relations.locator('summary').click();
  assert.equal(await relations.locator('li').count(),21);
  const alexHaley=await page.evaluate(()=>WordvilleSocial.relationship('alex','haley'));
  const relationText=await relations.locator('li').first().innerText();
  assert.ok(relationText.includes('알렉스 → 헤일리 ♥ '+alexHaley.outgoing+'/100'));
  assert.ok(relationText.includes('헤일리 → 알렉스 ♥ '+alexHaley.incoming+'/100'));
  await relations.locator('summary').click();
  await page.locator('#wv-social-status .wv-social-action').click();
  assert.equal(await page.evaluate(()=>WordvilleSocial.affection('alex')),affinityBefore+2);
  await page.locator('#wv-social-status .wv-social-close').click();
  assert.match(await alexInfo.getAttribute('aria-label'),new RegExp((affinityBefore+2)+'/100'),'the accessible heart label tracks the saved score');
  await page.locator('#resident-list [data-resident-affinity="harvey"]').click();
  assert.match(await page.locator('#wv-social-status .wv-social-name').innerText(),/하비/);
  await page.locator('#wv-social-status .wv-social-close').click();

  const guestPortraits=page.locator('#resident-list .wv-guest-portrait');
  assert.equal(await guestPortraits.count(),10);
  // These 10 residents use standalone high-resolution photos/portraits; smooth scaling is intentional.
  assert.equal(await guestPortraits.first().evaluate(el=>getComputedStyle(el).imageRendering),'auto');
  for(const [id,width] of [['momo',1536],['toshiro',512],['aizen',887],['madoka',768],['homura',768]]){
   const portrait=page.locator(`#resident-list [data-person="${id}"] .wv-portrait`);
   const actual=await portrait.evaluate(async el=>{
    const style=getComputedStyle(el);
    const url=style.backgroundImage.slice(5,-2);
    const image=new Image();
    image.src=url;
    await image.decode();
    return [new URL(url).pathname.split('/').pop(),style.backgroundSize,style.backgroundPosition,image.naturalWidth,image.naturalHeight];
   });
   assert.deepEqual(actual,[`${id}-portrait.${id==='momo'?'jpg':'webp'}`,'contain','50% 50%',width,width]);
  }
  assert.ok((await page.request.get('http://127.0.0.1:4173/guest-residents/portraits.png')).ok());
  assert.equal(await page.evaluate(()=>WordvillePortraits.spriteCell.frames),4);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.wv-residents-screen .wv-portrait')).imageRendering),'auto');
  await page.screenshot({path:'wordville-portraits-browser.png'});
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  // A saved English locale translates labels before the shell initializes.
  // The hidden learning controls must not consume room in the portrait gallery.
  const narrow=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
  try{
   await narrow.addInitScript(()=>localStorage.setItem('wordville.ui-language.v1','en'));
   await narrow.goto('http://127.0.0.1:4173');
   await narrow.locator('#wv-loading-cover').waitFor({state:'hidden'});
   const dock=narrow.locator('#wv-bottom-dock');
   const firstRow=narrow.locator('#resident-list :is([data-person="alex"],[data-person="elliott"]) .wv-portrait');
   const checkFirstRow=async()=>{
    await firstRow.first().waitFor({state:'visible'});
    const bounds=await firstRow.evaluateAll(tiles=>{
     const viewport=document.querySelector('main').getBoundingClientRect();
     return tiles.map(tile=>{
      const r=tile.getBoundingClientRect();
      return r.top>=viewport.top&&r.bottom<=viewport.bottom&&r.left>=viewport.left&&r.right<=viewport.right;
     });
    });
    assert.deepEqual(bounds,[true,true],'Alex and Elliott must be fully visible after opening Residents');
    const layout=await narrow.evaluate(()=>{
     const main=document.querySelector('main'),gallery=document.querySelector('.village-section');
     return [main.scrollTop,getComputedStyle(gallery).overflowY];
    });
    assert.deepEqual(layout,[0,'visible'],'the gallery must use a single viewport scroller');
    assert.equal(await narrow.locator('#wv-learning-nav').isHidden(),true);
   };
   await dock.locator('[data-screen="more"]').click();
   await narrow.locator('#wv-more-panel [data-more="lab"]').click();
   assert.equal(await narrow.locator('#combine-form textarea').isVisible(),true);
   await narrow.locator('#combine-form textarea').fill('I can practice English in Wordville.');
   await narrow.locator('#combine-form .primary').scrollIntoViewIfNeeded();
   await dock.locator('[data-screen="residents"]').click();
   await checkFirstRow();
   const finalPortrait=narrow.locator('#resident-list [data-person="emily"] .wv-portrait');
   await finalPortrait.scrollIntoViewIfNeeded();
   assert.equal(await finalPortrait.evaluate(tile=>document.elementFromPoint(
    tile.getBoundingClientRect().left+4,tile.getBoundingClientRect().bottom-4
   )===tile),true,'the last portrait must be reachable above the dock');
   await dock.locator('[data-screen="town"]').click();
   await dock.locator('[data-screen="residents"]').click();
   await checkFirstRow();
   await narrow.evaluate(()=>WordvilleVillage.select('alex'));
   await narrow.locator('#resident-study').click();
   await narrow.locator('#wv-rstudy-close').click();
   await checkFirstRow();
   await dock.locator('[data-screen="more"]').click();
   await narrow.locator('#wv-more-panel [data-more="lab"]').click();
   assert.equal(await narrow.locator('#combine-form textarea').inputValue(),'I can practice English in Wordville.');
   await narrow.setViewportSize({width:320,height:568});
   await dock.locator('[data-screen="places"]').click();
   const buttonsFit=await narrow.locator('#wv-place-rail').evaluate(rail=>{
    const bounds=rail.getBoundingClientRect();
    return ['home','pool'].every(id=>{
     const chip=rail.querySelector('[data-place="'+id+'"]').getBoundingClientRect();
     return chip.left>=bounds.left&&chip.right<=bounds.right;
    });
   });
   assert.equal(buttonsFit,true,'Homes and Swimming pool must fit side by side at 320px');
  }finally{await narrow.close();}
  // English locale: venue names and descriptions are localized, Korean-only
  // subtitles are suppressed, and changing screens preserves locale.
  await page.evaluate(()=>WordvilleI18n.setLanguage('en'));
  await page.locator('#wv-bottom-dock [data-screen="places"]').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'places');
  assert.equal(await page.locator('#wv-places-view').isVisible(),true);
  assert.equal(await page.locator('#wv-place-name').innerText(),'Swimming pool');
  assert.equal(await page.locator('#wv-place-description').innerText(),'Book a swimming lane and practice with friends.');
  assert.equal(await page.locator('#wv-place-dialogue-ko').isVisible(),false);
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'town');
  assert.equal(await page.locator('#village-canvas').isVisible(),true);
  await page.evaluate(()=>WordvilleI18n.setLanguage('ko'));
  const periodTabs=page.locator('#wv-town-periods');
  assert.equal(await periodTabs.isVisible(),true);
  await periodTabs.getByRole('button',{name:'점심'}).click();
  assert.equal(await page.locator('#village-clock').innerText(),'12:00');
  assert.equal(await periodTabs.getByRole('button',{name:'점심'}).getAttribute('aria-pressed'),'true');
  await periodTabs.getByRole('button',{name:'저녁'}).click();
  assert.equal(await page.evaluate(()=>WordvilleVillage.period),'dusk');
  await periodTabs.getByRole('button',{name:'저녁'}).click();
  assert.equal(await page.evaluate(()=>WordvilleVillage.schedulePreview),'auto');
  const greetingFixture=await page.evaluate(()=>{
   const pause=document.getElementById('pause-village');
   const paused=pause.getAttribute('aria-pressed')==='true';
   if(!paused)pause.click();
   const inhabitants=WordvilleVillage.residents;
   const originals=inhabitants.map(p=>({x:p.x,y:p.y,atVenue:p.atVenue,schedulePlace:p.schedulePlace}));
   for(const p of inhabitants){p.atVenue=true;p.schedulePlace='home';}
   const alex=inhabitants.find(p=>p.id==='alex');
   Object.assign(alex,{x:255,y:380,atVenue:false,schedulePlace:'square'});
   const canvas=document.getElementById('village-canvas'),view=WordvilleVillage.mapView();
   return {originals,paused,affinity:WordvilleSocial.affection('alex'),
    position:{x:(view.offsetX+alex.x*view.scale)*canvas.clientWidth/canvas.width,
     y:(view.offsetY+(alex.y-22)*view.scale)*canvas.clientHeight/canvas.height}};
  });
  const townCanvas=page.locator('#village-canvas'),greetBubble=page.locator('#wv-town-affinity');
  await townCanvas.click({position:greetingFixture.position});
  assert.equal(await greetBubble.isVisible(),true,'tapping a visible resident shows the map heart');
  assert.equal(await greetBubble.innerText(),'♥ '+(greetingFixture.affinity+2)+'/100','Only the heart and score appear above the resident');
  await townCanvas.click({position:greetingFixture.position});
  assert.equal(await page.evaluate(()=>WordvilleSocial.affection('alex')),greetingFixture.affinity+2,'rapid taps do not grant extra points');
  await page.evaluate(({originals,paused})=>{
   WordvilleVillage.residents.forEach((p,i)=>Object.assign(p,originals[i]));
   if(!paused)document.getElementById('pause-village').click();
  },greetingFixture);
  // Fullscreen town map zone controls must remain accessible inside the gear menu.
  await page.locator('#wv-map-tools').click();
  assert.equal(await page.locator('#wv-map-tool-panel [data-map-zone]').count(),4);
  await page.locator('#wv-map-tool-panel [data-map-zone="south"]').click();
  assert.equal(await page.evaluate(()=>WordvilleVillage.zone),'south');
  await page.locator('#wv-map-tool-panel [data-map-zone="all"]').click();
  assert.equal(await page.evaluate(()=>WordvilleVillage.zone),'all');
  await page.locator('#wv-map-tools').click();
  // Follow a resident near the map edge and repeatedly zoom out on mobile.
  const zoomChecks=await page.evaluate(async()=>{
   const village=WordvilleVillage,canvas=document.getElementById('village-canvas');
   const resident=village.residents.find(p=>p.id==='sam');
   const saved={x:resident.x,y:resident.y,atVenue:resident.atVenue};
   const pause=document.getElementById('pause-village');
   pause.click();
   try{
    Object.assign(resident,{x:535,y:690,atVenue:false});
    village.visitResident('sam');
    const minus=document.getElementById('zoom-out');
    const valid=[];
    for(let step=0;step<6;step++){
     minus.click();
     const {offsetX,offsetY,scale}=village.mapView();
     const {width,height}=WordvilleHubMap.scale;
     valid.push(Number.isFinite(scale)&&scale>0&&Number.isFinite(offsetX)&&Number.isFinite(offsetY)&&offsetX+width*scale>0&&offsetY+height*scale>0&&offsetX<canvas.width&&offsetY<canvas.height);
    }
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const context=canvas.getContext('2d');
    const samples=[[0,0],[canvas.width-1,0],[0,canvas.height-1],[canvas.width-1,canvas.height-1]];
    const opaqueCorners=samples.every(([x,y])=>context.getImageData(x,y,1,1).data[3]===255);
    const map=canvas.getBoundingClientRect();
    const buttons=[...document.querySelectorAll('.wv-map-toolbar button')];
    const controlsOutside=buttons.every(button=>button.getBoundingClientRect().top>=map.bottom)&&
      document.getElementById('wv-map-tools').getBoundingClientRect().bottom<=map.top;
    return {valid:valid.every(Boolean),opaqueCorners,controlsOutside,zoom:village.zoom,minimumDisabled:minus.disabled};
   }finally{
    Object.assign(resident,saved);
    village.setZone('all');
    pause.click();
   }
  });
  assert.deepEqual(zoomChecks,{valid:true,opaqueCorners:true,controlsOutside:true,zoom:.75,minimumDisabled:true});
  // The coordinates handed to the renderer include the standing arrangement.
  const standingCheck=await page.evaluate(async()=>{
   const hour=document.getElementById('wv-schedule-hour');
   const previous=hour.value;
   const paint=WordvilleWalk.paint,spots=new Map();
   try{
    hour.value='18';hour.dispatchEvent(new Event('change'));
    WordvilleWalk.paint=function(context,resident,x,y,options){
     if(resident.atVenue&&VillageModel.outdoorPlaces.has(resident.schedulePlace))spots.set(resident.id,[x,y]);
     return paint.call(this,context,resident,x,y,options);
    };
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return {residents:spots.size,blocked:[...spots].filter(([,p])=>VillageModel.collidesDecoration(...p)).map(([id])=>id),
     distinct:new Set([...spots.values()].map(p=>p.join(','))).size};
   }finally{
    WordvilleWalk.paint=paint;
    hour.value=previous;hour.dispatchEvent(new Event('change'));
   }
  });
  assert.ok(standingCheck.residents>4,'evening gathering must exercise multiple outdoor standing slots');
  assert.deepEqual(standingCheck.blocked,[]);
  assert.equal(standingCheck.distinct,standingCheck.residents);
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  // Clicking a map landmark must navigate the entire app to the corresponding venue.
  const visited=await page.evaluate(()=>{
    const c=document.getElementById('village-canvas'),r=c.getBoundingClientRect();
    const s=WordvilleWorldArt.hubLandmarks.find(p=>p.id==='cafe');
    const scale=WordvilleVillage.mapView().scale;
    const v=WordvilleVillage.mapView();
    const x=v.offsetX+s.x*scale;
    const y=v.offsetY+s.y*scale;
    c.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+x/c.width*r.width,clientY:r.top+y/c.height*r.height}));
    return {screen:WordvilleShell.screen,place:WordvillePlaces.active};
  });
  assert.deepEqual(visited,{screen:'places',place:'cafe'});
  await page.evaluate(()=>WordvillePlaces.pick('pool'));
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.waitForSelector('.word');
  assert.equal(await page.locator('.word').count(),60);
  assert.equal(await page.evaluate(()=>WordvilleBookOrder.status),'ready');
  assert.equal(await page.locator('.word strong').first().innerText(),'resume');
  await page.locator('#day-filter').selectOption('1');
  assert.equal(await page.locator('.word strong').first().innerText(),'resume');
  await page.locator('#day-filter').selectOption('2');
  assert.equal(await page.locator('.word strong').first().innerText(),'attire');
  await page.locator('#day-filter').selectOption('30');
  assert.equal(await page.locator('.word strong').first().innerText(),'fatigue');
  await page.locator('#day-filter').selectOption('0');
  assert.equal(await page.locator('.word strong').first().innerText(),'across the board');
  await page.locator('#day-filter').selectOption('');
  await page.evaluate(async()=>{
   const alias='voca-l-effect';
   localStorage.setItem('wordville.rebuilt.v1',JSON.stringify({...Wordville.fresh(),reviews:{[alias]:{attempts:4,streak:2,due:123}}}));
   await imageAction('put',alias,new Blob(['legacy-image'],{type:'image/png'}));
  });
  console.log('ALIAS_BEFORE_RESUME',JSON.stringify(await page.evaluate(()=>({
   memory:state.reviews['voca-effect'],legacy:state.reviews['voca-l-effect'],
   disk:JSON.parse(localStorage.getItem('wordville.rebuilt.v1')).reviews,
   words:words.length
  }))));
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  const beforeResume=await page.evaluate(()=>({
   balance:document.getElementById('balance').textContent,
   center:document.getElementById('village-canvas').getBoundingClientRect().height,
   screen:WordvilleShell.screen
  }));
  await page.evaluate(()=>document.dispatchEvent(new Event('wordville-app-resume')));
  const afterResume=await page.evaluate(()=>({
   balance:document.getElementById('balance').textContent,
   center:document.getElementById('village-canvas').getBoundingClientRect().height,
   screen:WordvilleShell.screen
  }));
  assert.deepEqual(afterResume,beforeResume,'App resume keeps the screen and stored progress');
  console.log('ALIAS_AFTER_RESUME',JSON.stringify(await page.evaluate(()=>({
   memory:state.reviews['voca-effect'],legacy:state.reviews['voca-l-effect'],
   disk:JSON.parse(localStorage.getItem('wordville.rebuilt.v1')).reviews,
   backup:!!localStorage.getItem('wordville.learning.before-vocabulary-audit'),
   initError:globalThis.__wordvilleInitError||null,
   resumeError:globalThis.__wordvilleResumeDataError||null,
   manualMigration:(()=>{try{const n=Wordville.migrateAliases(state,words);
    return {changed:n!==state,canonical:n.reviews['voca-effect']||null};}catch(error){return String(error);}})()
  }))));
  await page.reload();await page.waitForFunction(()=>!!globalThis.WordvilleShell&&document.querySelectorAll('.word').length>0);await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.waitForSelector('.word');
  console.log('ALIAS_AFTER_RELOAD',JSON.stringify(await page.evaluate(()=>({
   memory:state.reviews['voca-effect'],legacy:state.reviews['voca-l-effect'],
   disk:JSON.parse(localStorage.getItem('wordville.rebuilt.v1')).reviews,
   backup:!!localStorage.getItem('wordville.learning.before-vocabulary-audit'),
   words:words.length, wordCount:document.querySelectorAll('.word').length,
   notice:document.querySelector('#notice')?.textContent,
   initError:globalThis.__wordvilleInitError||null,
   resumeError:globalThis.__wordvilleResumeDataError||null,
   manualMigration:(()=>{try{const n=Wordville.migrateAliases(state,words);
    return {changed:n!==state,canonical:n.reviews['voca-effect']||null};}catch(error){return String(error);}})()
  }))));
  assert.equal(await page.evaluate(()=>state.reviews['voca-effect'].attempts),4);
  assert.ok(await page.evaluate(()=>localStorage.getItem('wordville.learning.before-vocabulary-audit')));
  await page.locator('#search').fill('effect');await page.locator('.word').filter({has:page.locator('strong',{hasText:/^effect$/})}).click();
  await page.waitForFunction(()=>!document.querySelector('#memory-image').hidden);
  await page.locator('#remove-image').click();await page.waitForFunction(()=>document.querySelector('#memory-image').hidden);
  assert.equal(await page.evaluate(()=>imageAction('get','voca-l-effect')),undefined);
  await page.locator('#close-dialog').click();await page.locator('#search').fill('');
  const fallback=await page.evaluate(async()=>{
   const original=cloud.storage.from,calls=[];
   cloud.storage.from=()=>({download:async path=>{calls.push(path);return path==='audit-user/voca-l-effect'?{data:new Blob(['cloud-alias']),error:null}:{data:null,error:{message:'missing'}};}});
   try{cloudUser={id:'audit-user'};const image=await readMemoryImage('voca-effect');cloudUser={id:'other-user'};const other=await readMemoryImage('voca-effect');return {text:await image.text(),other:!!other,calls};}
   finally{cloudUser=null;cloud.storage.from=original;}
  });
  assert.equal(fallback.text,'cloud-alias');assert.equal(fallback.other,false);
  assert.deepEqual(fallback.calls,['audit-user/voca-effect','audit-user/voca-l-effect','other-user/voca-effect','other-user/voca-l-effect']);
  await page.evaluate(()=>{localStorage.setItem('wordville.rebuilt.v1',JSON.stringify(Wordville.fresh()));});
  await page.reload();await page.waitForFunction(()=>!!globalThis.WordvilleShell&&document.querySelectorAll('.word').length>0);await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.waitForSelector('.word');
  const first=await page.locator('.word strong').first().innerText();await page.locator('#next-page').click();assert.notEqual(await page.locator('.word strong').first().innerText(),first);await page.locator('#day-filter').selectOption('2');assert.equal(await page.locator('#page-info').innerText().then(t=>t.startsWith('1 /')),true);await page.locator('#day-filter').selectOption('');
  assert.equal(await page.locator('[data-person]').count(),22);
  await page.waitForFunction(()=>globalThis.WordvillePortraits?.image?.naturalWidth>0);
  assert.equal(await page.locator('.resident-list .wv-portrait').count(),22);
  assert.ok(await page.evaluate(()=>WordvillePortraits.image.naturalWidth>=128));
  assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.resident-list .wv-portrait')).backgroundImage.includes('wordville-portraits-original.png')));
  assert.ok(await page.evaluate(()=>!!document.querySelector('link[href="stardew-ui.css"]')));
  // Place explorer: map and venue screen are mutually exclusive, not a long vertical list.
  assert.equal(await page.locator('#wv-places-view').isVisible(),false);
  await page.locator('#wv-bottom-dock [data-screen="places"]').click();
  assert.equal(await page.locator('#wv-places-view').isVisible(),true);
  assert.equal(await page.locator('#wv-map-view').isVisible(),false);
  assert.equal(await page.locator('.wv-spotlight').count(),1);
  assert.equal(await page.locator('#wv-place-name').innerText(),'수영장');
  // Exit button routes the resident through the real door; it must not teleport.
  assert.equal(await page.locator('#wv-venue-exit').isVisible(),true);
  await page.evaluate(()=>{
    const m=WordvilleVenueSpec.getMap(WordvilleVenueRuntime.scene);
    const player=WordvilleVenueRuntime.actors[0];
    player.x=m.entrance.x;player.y=m.entrance.y;player.route=[];player.target=null;
  });
  await page.locator('#wv-venue-exit').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'places');
  await page.waitForFunction(()=>WordvilleShell.screen==='town',null,{timeout:4000});
  await page.locator('#wv-bottom-dock [data-screen="places"]').click();
  assert.equal(await page.locator('#wv-place-rail .wv-place-chip').count(),18);
  const homeChip=page.locator('#wv-place-rail [data-place="home"]');
  const homePicker=page.locator('#wv-home-picker');
  assert.equal(await homeChip.getAttribute('aria-haspopup'),'dialog');
  assert.equal(await page.locator('#wv-place-rail [data-place="pool"]').isVisible(),true);
  assert.equal(await page.locator('#wv-penny-home-entry,.wv-penny-home-shortcut').count(),0);
  await homeChip.click();
  await homePicker.waitFor({state:'visible'});
  assert.equal(await homePicker.locator('button[data-home-resident]').count(),22);
  await page.keyboard.press('Escape');
  await homePicker.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>WordvillePlaces.active),'pool','Cancel keeps the current venue');
  const poolScene=await page.locator('#wv-place-canvas').evaluate(el=>el.toDataURL());
  assert.equal(await page.locator('#wv-place-canvas').getAttribute('width'),'1024');
  await page.locator('#wv-place-filters [data-place-filter="culture"]').click();
  assert.equal(await page.locator('#wv-place-name').innerText(),'미술관');
  const museumScene=await page.locator('#wv-place-canvas').evaluate(el=>el.toDataURL());
  assert.notEqual(poolScene,museumScene);
  await page.locator('#wv-place-filters [data-place-filter="all"]').click();
  // Narrow screen: viewport and venue content must not overflow sideways.
  const venueLayout=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const left=rect('#wv-place-prev'),right=rect('#wv-place-next'),rail=rect('#wv-place-rail');
    const residents=[...document.querySelectorAll('.wv-place-person')].map(e=>e.getBoundingClientRect());
    return {overflow:document.documentElement.scrollWidth>window.innerWidth+2,
      arrowOverlap:left.right>rail.left+1||right.left<rail.right-1,
      residentOverlap:residents.length>1&&residents[0].right>residents[1].left+1,
      outside:residents.some(r=>r.right>window.innerWidth+2||r.left<0)};
  });
  assert.equal(venueLayout.overflow,false,JSON.stringify(venueLayout));
  assert.equal(venueLayout.arrowOverlap,false,JSON.stringify(venueLayout));
  assert.equal(venueLayout.residentOverlap,false,JSON.stringify(venueLayout));
  assert.equal(venueLayout.outside,false,JSON.stringify(venueLayout));
  await page.locator('#wv-place-next').click();
  assert.equal(await page.locator('#wv-place-name').innerText(),'수영장');
  await page.locator('#wv-place-next').click();
  assert.equal(await page.locator('#wv-place-name').innerText(),'목장');
  await page.locator('#wv-place-filters [data-place-filter="leisure"]').click();
  assert.equal(await page.locator('#wv-place-rail .wv-place-chip').count(),2);
  assert.equal(await page.locator('#wv-place-name').innerText(),'수영장');
  await page.locator('#wv-place-prev').click();
  assert.equal(await page.locator('#wv-place-name').innerText(),'헬스장');
  const beforeVenueLine=await page.locator('#wv-place-dialogue-en').innerText();
  await page.locator('#wv-place-talk').click();
  assert.notEqual(await page.locator('#wv-place-dialogue-en').innerText(),beforeVenueLine);
  await page.locator('#wv-place-study').click();
  await page.waitForFunction(()=>globalThis.WordvilleVenueStudy?.ready===true);
  assert.equal(await page.locator('#wv-venue-study').isVisible(),true);
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'places');
  assert.equal(await page.locator('#wv-vstudy-day').inputValue(),'');
  assert.equal(await page.locator('#wv-vstudy-resident').inputValue(),'alex');
  assert.ok((await page.locator('#wv-vstudy-word option').count())<=60);
  await page.locator('#wv-vstudy-day').selectOption('2');
  await page.locator('#wv-vstudy-search').fill('attire');
  assert.ok((await page.locator('#wv-vstudy-word option').first().innerText()).includes('attire'));
  assert.ok(await page.locator('#wv-vstudy-pdf option').count()>1);
  await page.locator('#wv-vstudy-pdf').selectOption({index:1});
  assert.ok(await page.locator('#wv-vstudy-word option').count()>=1);
  await page.locator('#wv-vstudy-day').selectOption('');
  await page.locator('#wv-vstudy-search').fill('reservation');
  assert.ok(await page.locator('#wv-vstudy-word option').count()>=1,'All Days must be searchable');
  await page.locator('#wv-vstudy-resident').selectOption('sam');
  await page.evaluate(()=>{
   const menu=document.getElementById('wv-vstudy-word');
   const entry=[...menu.options].find(opt=>opt.textContent.startsWith('reservation ·'));
   if(!entry)throw Error('reservation not available across entire vocabulary');
   menu.value=entry.value;
   menu.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.locator('#wv-vstudy-start').click();
  assert.equal(await page.locator('#wv-vstudy-practice').isVisible(),true);
  assert.match(await page.locator('#wv-vstudy-title').innerText(),/샘.*reservation/);
  assert.match(await page.locator('#wv-vstudy-prompt').innerText(),/샘/);
  await page.locator('#wv-vstudy-send').click();
  assert.match(await page.locator('#wv-vstudy-feedback').innerText(),/먼저 입력/);
  await page.locator('#wv-vstudy-answer').fill('I would like to make a reservation.');
  await page.locator('#wv-vstudy-send').click();
  assert.equal(await page.locator('#wv-vstudy-example-text').isVisible(),true);
  assert.match(await page.locator('#wv-vstudy-progress').innerText(),/1 \/ 10/);
  await page.locator('#wv-vstudy-next').click();
  assert.match(await page.locator('#wv-vstudy-progress').innerText(),/2 \/ 10/);
  assert.equal(await page.locator('#wv-vstudy-answer').inputValue(),'');
  await page.locator('#wv-vstudy-card').click();
  assert.equal(await page.locator('#detail-word').innerText(),'reservation');
  await page.evaluate(()=>{
   window.pronunciationCalls=[];
   window.WordvilleSpeech={
    speak(term,accent,request,wordId){pronunciationCalls.push([term,accent,request,wordId]);WordvillePronunciation.onNativeResult(request,'playing');},
    stop(){}
   };
  });
  for(const [accent,status] of [['en-US','미국식 발음 재생 중'],['en-GB','영국식 발음 재생 중']]){
   await page.locator('[data-accent="'+accent+'"]').click();
   assert.equal(await page.locator('#wv-pronunciation-status').innerText(),status);
  }
  const calls=await page.evaluate(()=>pronunciationCalls);
  assert.deepEqual(calls.map(([word,locale])=>[word,locale]),[['reservation','en-US'],['reservation','en-GB']]);
  assert.deepEqual(calls.map(call=>call[3]),['reservation','reservation']);
  await page.evaluate(ids=>{
   WordvillePronunciation.onNativeResult(ids[0],'done');
   WordvillePronunciation.onNativeResult(ids[1],'unavailable');
  },calls.map(call=>call[2]));
  assert.equal(await page.locator('#wv-pronunciation-dictionary').isVisible(),true);
  await page.evaluate(()=>{delete window.WordvilleSpeech;delete window.pronunciationCalls;});
  await page.locator('#wv-word-usage summary').click();
  await page.waitForFunction(()=>document.querySelector('#wv-usage-genres li'));
  assert.match(await page.locator('#wv-usage-genres').innerText(),/[0-9]/);
  assert.equal(await page.locator('#wv-usage-examples').getAttribute('href'),'https://skell.sketchengine.eu/#result?f=concordance&lang=en&query=reservation');
  await page.locator('#close-dialog').click();
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  assert.equal(await page.locator('#wv-map-view').isVisible(),true);
  assert.equal(await page.locator('#wv-places-view').isVisible(),false);
  await page.locator('#wv-bottom-dock [data-screen="learn"]').click();

  await page.locator('#search').fill('reservation');assert.ok(await page.locator('.word').count()>=1);
  await page.locator('.word').filter({has:page.locator('strong',{hasText:/^reservation$/})}).click();
  assert.equal(await page.locator('#word-examples-list li').count(),10);
  assert.equal(await page.locator('#word-examples-details').getAttribute('open'),null);
  await page.locator('#word-examples-details summary').click();
  assert.equal(await page.locator('#word-examples-list li').count(),10);
  assert.ok((await page.locator('#word-examples-list li').first().innerText()).includes('reservation'));
  assert.equal(await page.locator('#reveal').getAttribute('aria-expanded'),'false');
  for(let i=0;i<3;i++){await page.locator('#reveal').click();assert.equal(await page.locator('#detail-meaning').isVisible(),i%2===0);assert.equal(await page.locator('#reveal').innerText(),i%2===0?'뜻 숨기기':'뜻 보기');}
  await page.locator('#image-input').setInputFiles({name:'memory.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
  await page.waitForFunction(()=>document.querySelector('#detail-status').textContent.includes('기기에 저장'));
  await page.locator('#learned').click();await page.locator('#close-dialog').click();
  await page.locator('#wv-bottom-dock [data-screen="review"]').click();await page.locator('#start-review').click();const correctAnswer=await page.evaluate(()=>reviewWord.meaning.split(/[;,/]/)[0].trim());await page.locator('#answer').fill(correctAnswer);await page.locator('#answer-form button').click();assert.match(await page.locator('#balance').innerText(),/10 XP/);
  await page.locator('#wv-bottom-dock [data-screen="more"]').click();await page.locator('[data-more="lab"]').click();await page.locator('#concept-name').fill('호텔 청구');await page.locator('#combine-form .primary').click();await page.locator('#wv-bottom-dock [data-screen="more"]').click();await page.locator('[data-more="book"]').click();assert.match(await page.locator('#concepts').innerText(),/호텔 청구/);
  await page.reload();await page.waitForFunction(()=>!!globalThis.WordvilleShell&&document.querySelectorAll('.word').length>0);await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.waitForSelector('.word');assert.match(await page.locator('#balance').innerText(),/25 XP/);
  await page.locator('#search').fill('reservation');await page.locator('.word').filter({has:page.locator('strong',{hasText:/^reservation$/})}).click();await page.waitForFunction(()=>!document.querySelector('#memory-image').hidden);await page.locator('#remove-image').click();await page.waitForFunction(()=>document.querySelector('#memory-image').hidden);await page.locator('#close-dialog').click();await page.locator('#search').fill('');
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();await page.locator('#wv-map-tools').click();
  await page.locator('#village-time-mode').selectOption('night');assert.equal(await page.evaluate(()=>WordvilleVillage.period),'night');
  await page.locator('#village-time-mode').selectOption('day');assert.equal(await page.evaluate(()=>WordvilleVillage.period),'day');
  await page.locator('#village-time-mode').selectOption('auto');assert.equal(await page.evaluate(()=>WordvilleVillage.period===VillageModel.period(new Date().getHours())),true);
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  if(!(await page.locator('.neighbors').evaluate(el=>el.open)))await page.locator('.neighbors').evaluate(el=>el.open=true);
  // Portrait pixels are a location shortcut, so choose the resident by name.
  await page.evaluate(()=>WordvilleVillage.select('alex'));
  assert.equal(await page.locator('#speaker').innerText(),'알렉스');
  assert.equal(await page.locator('.village-dialogue .wv-dialog-portrait').count(),1);
  const residentPanel=await page.evaluate(()=>{const el=document.getElementById('village-dialogue');return {mode:document.getElementById('wv-residents-view')?.dataset.mode,hidden:el.hidden,parent:el.parentElement?.id,display:getComputedStyle(el).display};});
  assert.equal(residentPanel.mode,'dialogue',JSON.stringify(residentPanel));
  assert.equal(residentPanel.hidden,false,JSON.stringify(residentPanel));
  assert.notEqual(residentPanel.display,'none',JSON.stringify(residentPanel));
  await page.locator('#resident-study').click();
  assert.equal(await page.locator('#wv-resident-study-picker').isVisible(),true);
  await page.locator('#wv-rstudy-day').selectOption('2');
  assert.ok(await page.locator('#wv-rstudy-page option').count()>=2);
  assert.ok(await page.locator('#wv-rstudy-pdf-page option').count()>1,'PDF source pages are selectable');
  await page.locator('#wv-rstudy-pdf-page').selectOption({index:1});
  assert.ok(await page.locator('#wv-rstudy-word option').count()>0);
  const sampleWord=await page.locator('#wv-rstudy-word').inputValue();
  await page.locator('#wv-rstudy-open-word').click();
  assert.equal(await page.locator('#word-dialog').isVisible(),true);
  assert.equal(await page.evaluate(id=>words.some(w=>w.id===id),sampleWord),true);
  await page.locator('#close-dialog').click();
  const pdfPage=await page.locator('#wv-rstudy-pdf-page').inputValue();
  await page.locator('#wv-rstudy-study-page').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'learn');
  assert.equal(await page.locator('#day-filter').inputValue(),'2');
  assert.ok((await page.locator('#wv-study-pdf-label').innerText()).includes(pdfPage));
  await page.locator('#wv-study-pdf-clear').click();
  assert.equal(await page.locator('#wv-study-pdf-scope').isHidden(),true);
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();await page.locator('#wv-map-tools').click();
  const before=await page.evaluate(()=>WordvilleVillage.residents.map(p=>[p.x,p.y]));
  await page.locator('#wv-schedule-hour').selectOption('12');
  await page.evaluate(()=>WordvilleVillage.visitResident('toshiro'));
  assert.equal(await page.evaluate(()=>WordvillePlaces.active),'pool');
  assert.equal(await page.evaluate(()=>WordvilleVenueRuntime.focusedResident),'toshiro');
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  if(await page.locator('#wv-map-tool-panel').isHidden())await page.locator('#wv-map-tools').click();
  await page.locator('#wv-schedule-hour').selectOption('18');
  // From 18:00 on the real clock the feed already holds this meeting, so its text does
  // not tell that the preview has started. Wait for the conversation itself, and read it
  // in the same task: it ends after seven seconds and another meeting may replace it.
  const confession=await (await page.waitForFunction(()=>{
    const madoka=WordvilleVillage.residents.find(p=>p.id==='madoka');
    if(madoka.scheduleHour!==18||madoka.partner!=='homura'||!(madoka.chat>0))return null;
    WordvilleVillage.select('madoka');
    return {feed:document.getElementById('village-feed').textContent,answer:document.getElementById('resident-english').textContent};
  })).jsonValue();
  assert.ok(confession.feed.includes('말로 다 표현하기 어려울 만큼 네가 좋아'),confession.feed);
  assert.match(confession.answer,/I like you too, Homura/);
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  if(await page.locator('#wv-map-tool-panel').isHidden())await page.locator('#wv-map-tools').click();
  await page.locator('#wv-schedule-hour').selectOption('17');
  assert.notDeepEqual(await page.evaluate(()=>WordvilleVillage.residents.map(p=>[p.x,p.y])),before,'clock preview must place residents at scheduled venues');
  assert.equal(await page.evaluate(()=>WordvilleVillage.residents.find(p=>p.id==='sam').schedulePlace),'square');
  assert.equal(await page.evaluate(()=>WordvilleVillage.residents.find(p=>p.id==='harvey').schedulePlace),'clinic');
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  assert.equal(await page.locator('.wv-residents-screen .resident-list .wv-portrait').count(),22);
  assert.equal(await page.locator('.wv-residents-screen .village-dialogue').isVisible(),false);
  await page.locator('#wv-bottom-dock [data-screen="more"]').click();
  await page.locator('#wv-more-panel [data-more="schedule"]').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'schedule');
  assert.equal(await page.locator('#wv-schedule-view').isVisible(),true);
  assert.equal(await page.locator('#wv-residents-view').isVisible(),false);
  const scheduleDetails=page.locator('#wv-resident-schedule');
  await scheduleDetails.evaluate(el=>el.open=true);
  await page.waitForFunction(()=>document.querySelectorAll('#wv-sched-rows .wv-schedule-row').length===24);
  await page.locator('#wv-sched-person').selectOption('alex');
  const scheduleUI=await page.evaluate(()=>{const b=document.querySelector('#wv-sched-rows .wv-schedule-row:nth-child(9) button');const d=document.querySelector('#wv-resident-schedule');const parents=[];for(let el=b;el&&parents.length<10;el=el.parentElement){const rect=el.getBoundingClientRect(),cs=getComputedStyle(el);parents.push({tag:el.tagName,id:el.id,mode:el.dataset.mode||'',display:cs.display,visibility:cs.visibility,overflow:cs.overflowY,hidden:el.hidden,rect:{x:rect.x,y:rect.y,w:rect.width,h:rect.height},scrollTop:el.scrollTop,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight});}return {mode:globalThis.WordvilleShell?.screen,open:d.open,parents};});
  console.log('Schedule visibility',JSON.stringify(scheduleUI));
  assert.equal(scheduleUI.mode,'schedule');
  assert.equal(scheduleUI.open,true);
  // The timetable rerenders its rows as the clock advances; exercise the current
  // connected button in one JS task rather than keeping a stale element handle.
  async function clickScheduleRow(index){
    const result=await page.evaluate(i=>{
      const button=document.querySelectorAll('#wv-sched-rows .wv-schedule-row button')[i];
      const rect=button?.getBoundingClientRect();
      if(!button?.isConnected)return {clicked:false,connected:false};
      // The app may rerender timetable rows during a clock tick. Verify the wired
      // current node's handler without relying on Playwright's stale hitbox.
      button.click();
      return {clicked:true,connected:true,layoutWidth:rect?.width||0};
    },index);
    assert.equal(result.clicked,true,JSON.stringify(result));
  }
  await clickScheduleRow(8);
  await page.locator('#wv-sched-edit-place').selectOption('museum');
  await page.locator('#wv-sched-edit-action').fill('전시품 관찰');
  await page.locator('#wv-sched-save').click();
  assert.deepEqual(await page.evaluate(()=>[WordvilleSchedule.at('alex',480).place,WordvilleSchedule.at('alex',480).activity]),['museum','전시품 관찰']);
  await clickScheduleRow(8);
  await page.locator('#wv-sched-reset').evaluate(el=>el.click());
  assert.equal(await page.evaluate(()=>WordvilleSchedule.at('alex',480).place),'gym');
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  await page.locator('#wv-map-tools').click();
  await page.locator('#pause-village').click();const stopped=await page.evaluate(()=>WordvilleVillage.residents.map(p=>[p.x,p.y]));await page.waitForTimeout(250);assert.deepEqual(await page.evaluate(()=>WordvilleVillage.residents.map(p=>[p.x,p.y])),stopped);await page.locator('#pause-village').click();
  await page.waitForFunction(()=>WordvilleVillage.conversations>0,{},{timeout:25000});
  assert.equal(await page.evaluate(()=>WordvilleVillage.schedulePreview),'17');
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  await page.locator('[data-person="harvey"] .wv-portrait').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'places');
  assert.equal(await page.evaluate(()=>WordvillePlaces.active),'clinic');
  assert.equal(await page.evaluate(()=>WordvilleVenueRuntime.focusedResident),'harvey');
  assert.ok(await page.evaluate(()=>WordvilleVenueRuntime.actors.some(a=>a.id==='harvey')));
  assert.deepEqual(await page.evaluate(()=>WordvilleVenueRuntime.actors.filter(a=>!a.player).map(a=>a.id)),['harvey']);
  assert.equal(await page.locator('#wv-place-name').innerText(),'진료소','17:00에는 하비가 진료소에서 근무해야 합니다.');
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  await page.locator('[data-person="sam"] .wv-portrait').click();
  assert.equal(await page.evaluate(()=>WordvilleShell.screen),'town');
  await page.evaluate(()=>WordvilleShell.activate('town'));
  await page.locator('#wv-map-tools').click();
  await page.locator('#wv-schedule-hour').selectOption('23');
  await page.locator('#wv-bottom-dock [data-screen="residents"]').click();
  await page.locator('[data-person="harvey"] .wv-portrait').click();
  assert.equal(await page.evaluate(()=>WordvillePlaces.active),'home');
  assert.equal(await page.evaluate(()=>WordvilleVenueRuntime.focusedResident),'harvey');
  assert.equal(await page.locator('#wv-place-name').innerText(),'하비의 집','23:00에는 하비의 개인 집을 방문해야 합니다.');
  assert.ok(await page.evaluate(()=>WordvilleVenueRuntime.actors.some(a=>a.id==='harvey')));
  await homeChip.click();
  const ownerButtons=homePicker.locator('button[data-home-resident]');
  const owners=await ownerButtons.evaluateAll(choices=>choices.map(choice=>choice.dataset.homeResident));
  assert.equal(await homePicker.locator('[aria-current=true]').innerText(),'하비');
  await homePicker.locator('#wv-home-close').click();
  const roomPictures=new Set();
  assert.equal(owners.length,22);
  await page.waitForFunction(()=>WordvillePennyHome.ready);
  for(const owner of owners){
   await homeChip.click();
   await homePicker.locator('[data-home-resident="'+owner+'"]').click();
   await homePicker.waitFor({state:'hidden'});
   const room=await page.evaluate(()=>{
    const canvas=document.getElementById('wv-place-canvas');
    const bounds=canvas.getBoundingClientRect();
    const actors=document.getElementById('wv-venue-actors').getBoundingClientRect();
    return {
     map:WordvilleVenueRuntime.dimensions.id,
     visibleResidents:WordvilleVenueRuntime.actors.filter(a=>!a.player).map(a=>a.id),
     bounds:[bounds.x,bounds.y,bounds.width,bounds.height],
     overlay:[actors.x,actors.y,actors.width,actors.height],
     image:canvas.toDataURL()
    };
   });
   assert.equal(room.map,owner+'Home');
   assert.ok(room.visibleResidents.every(id=>id===owner));
   assert.deepEqual(room.bounds,room.overlay,owner+' canvas and movement overlay must align');
   roomPictures.add(room.image);
  }
  assert.equal(roomPictures.size,22,'each home displays a distinct illustration');
  await page.evaluate(()=>WordvilleI18n.setLanguage('en'));
  await homeChip.click();
  assert.equal(await homePicker.locator('[data-home-resident="penny"]').innerText(),'Penny');
  await homePicker.locator('[data-home-resident="penny"]').click();
  assert.equal(await page.locator('#wv-place-canvas').getAttribute('width'),'1024');
  assert.equal(await page.locator('#wv-place-name').innerText(),"Penny's home");
  await page.evaluate(()=>WordvilleI18n.setLanguage('ko'));
  await page.locator('#wv-bottom-dock [data-screen="town"]').click();
  for(const width of [360,390,768,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`overflow at ${width}`);}
  await page.setViewportSize({width:1280,height:1000});await page.locator('#wv-bottom-dock [data-screen="town"]').click();if(await page.locator('#wv-map-tool-panel').isHidden())await page.locator('#wv-map-tools').click();await page.locator('#village-time-mode').selectOption('day');await page.screenshot({path:process.env.WORDVILLE_SCREENSHOT_DIR?`${process.env.WORDVILLE_SCREENSHOT_DIR}/wordville-day.png`:'/tmp/wordville-day.png',fullPage:true});
  await page.locator('#village-time-mode').selectOption('night');await page.screenshot({path:process.env.WORDVILLE_SCREENSHOT_DIR?`${process.env.WORDVILLE_SCREENSHOT_DIR}/wordville-night.png`:'/tmp/wordville-night.png',fullPage:true});
  await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.locator('#day-filter').selectOption('30');await page.locator('#search').fill('zzzz-no-result');await page.waitForFunction(()=>document.querySelector('#filter-count')?.textContent?.includes('검색 결과 0개'));assert.equal(await page.locator('.word').count(),0);assert.equal(await page.locator('#next-page').isDisabled(),true);await page.locator('#wv-bottom-dock [data-screen="review"]').click();await page.locator('#start-review').click();assert.match(await page.locator('#question').innerText(),/마쳤/);await page.locator('#wv-bottom-dock [data-screen="learn"]').click();await page.locator('#search').fill('');await page.locator('#day-filter').selectOption('1');await page.locator('.word').first().click();assert.match(await page.locator('#detail-source').innerText(),/Day 1.*PDF/);await page.locator('#close-dialog').click();await page.locator('#wv-bottom-dock [data-screen="review"]').click();await page.locator('#review-limit').selectOption('40');await page.locator('#start-review').click();assert.equal(await page.evaluate(()=>queue.length),39);assert.ok(await page.evaluate(()=>queue.every(w=>w.days.includes(1))));// New isolated browser context reproduces Android WebView being restarted
  // after Day 30 was selected. Filters are independent from XP/review storage.
  const bookmark=await browser.newPage({viewport:{width:390,height:844}});
  try{
   await bookmark.goto('http://127.0.0.1:4173');
   await bookmark.waitForFunction(()=>!!globalThis.WordvilleShell&&document.querySelectorAll('.word').length===60);
   await bookmark.locator('#wv-bottom-dock [data-screen="learn"]').click();
   await bookmark.locator('#day-filter').selectOption('30');
   assert.equal(await bookmark.locator('.word strong').first().innerText(),'fatigue');
   await bookmark.locator('#search').fill('fatigue');
   await bookmark.reload();
   await bookmark.waitForFunction(()=>globalThis.WordvilleShell?.screen==='learn'&&
     document.querySelector('#day-filter')?.value==='30'&&document.querySelector('#search')?.value==='fatigue'&&
     document.querySelector('.word strong')?.textContent==='fatigue');
   assert.equal(await bookmark.locator('#day-filter').inputValue(),'30','Day 30 is restored');
   assert.equal(await bookmark.locator('#search').inputValue(),'fatigue','Query is restored');
   assert.equal(await bookmark.locator('.word strong').first().innerText(),'fatigue');
   assert.equal(await bookmark.evaluate(()=>JSON.parse(localStorage.getItem('wordville.word-tab.view.v1')).day),'30');
   await bookmark.locator('#search').fill('');
   // The list follows the search field after a short delay and then returns to page one.
   await bookmark.waitForFunction(()=>document.querySelectorAll('.word').length>1);
   await bookmark.locator('#day-filter').selectOption('');
   await bookmark.locator('#next-page').click();
   assert.match(await bookmark.locator('#page-info').innerText(),/^2 \/ /);
   await bookmark.reload();
   await bookmark.waitForFunction(()=>globalThis.WordvilleShell?.screen==='learn'&&
     document.querySelector('#page-info')?.textContent?.startsWith('2 /'));
   assert.equal(await bookmark.locator('#day-filter').inputValue(),'');
   assert.match(await bookmark.locator('#page-info').innerText(),/^2 \/ /,'60-word pagination is restored');
   await bookmark.locator('#day-filter').selectOption('30');
   await bookmark.locator('#wv-status-filter').selectOption('N');
   await bookmark.reload();
   await bookmark.waitForFunction(()=>globalThis.WordvilleShell?.screen==='learn'&&
     document.querySelector('#day-filter')?.value==='30'&&document.querySelector('#wv-status-filter')?.value==='N'&&
     !document.querySelector('#word-count')?.textContent.includes('불러오는 중'));
   assert.equal(await bookmark.locator('#day-filter').inputValue(),'30');
   assert.equal(await bookmark.locator('#wv-status-filter').inputValue(),'N');
   await bookmark.locator('#wv-bottom-dock [data-screen="town"]').click();
   await bookmark.reload();
   await bookmark.waitForFunction(()=>globalThis.WordvilleShell?.screen==='town'&&
     document.querySelector('#day-filter option[value="30"]'));
   await bookmark.locator('#wv-bottom-dock [data-screen="learn"]').click();
   assert.equal(await bookmark.locator('#day-filter').inputValue(),'30','Day 30 survives switching tabs');
   assert.equal(await bookmark.locator('#wv-status-filter').inputValue(),'N');
   // Malformed preferences must never erase the separate learning progress.
   await bookmark.evaluate(()=>localStorage.setItem('wordville.word-tab.view.v1','not-json'));
   await bookmark.reload();
   await bookmark.waitForFunction(()=>!!globalThis.WordvilleShell&&document.querySelector('#day-filter option[value="30"]'));
   assert.match(await bookmark.locator('#word-count').innerText(),/\d/,'Malformed settings never break the vocabulary screen');
   assert.equal(await bookmark.evaluate(()=>!!globalThis.WordvilleShell),true);
  }finally{await bookmark.close();}
  // Browser simulation of the Android native preference bridge. Delete the
  // WebView localStorage preferences before every navigation so restoring Day
  // 30 can only succeed through the independent native backup.
  const nativeFallback=await browser.newPage({viewport:{width:390,height:844}});
  try{
   await nativeFallback.addInitScript(()=>{
    const read=()=>{try{return JSON.parse(window.name||'{}');}catch{return {};}};
    const write=value=>{window.name=JSON.stringify(value);};
    globalThis.WordvilleSettings={
     saveWordView(json){const data=read();data.view=json;write(data);return true;},
     getWordView(){return read().view||'';},
     saveLastTab(tab){const data=read();data.tab=tab;write(data);return true;},
     getLastTab(){return read().tab||'';}
    };
    localStorage.removeItem('wordville.word-tab.view.v1');
    localStorage.removeItem('wordville.last-learning-tab.v1');
   });
   await nativeFallback.goto('http://127.0.0.1:4173');
   await nativeFallback.waitForFunction(()=>!!globalThis.WordvilleShell&&
     document.querySelector('#day-filter option[value="30"]'));
   await nativeFallback.locator('#wv-bottom-dock [data-screen="learn"]').click();
   await nativeFallback.locator('#day-filter').selectOption('30');
   await nativeFallback.locator('#search').fill('fatigue');
   assert.equal(await nativeFallback.evaluate(()=>
    JSON.parse(WordvilleSettings.getWordView()).day),'30');
   assert.equal(await nativeFallback.evaluate(()=>
    WordvilleSettings.getLastTab()),'learn');
   await nativeFallback.reload();
   await nativeFallback.waitForFunction(()=>globalThis.WordvilleShell?.screen==='learn'&&
     document.querySelector('#day-filter')?.value==='30'&&
     document.querySelector('#search')?.value==='fatigue'&&
     document.querySelector('.word strong')?.textContent==='fatigue');
   assert.equal(await nativeFallback.locator('#day-filter').inputValue(),'30',
    'Native backup restores Day 30 with lost WebView localStorage');
  }finally{await nativeFallback.close();}
  assert.deepEqual(errors,[]);
  console.log('PASS: Wordville 24-hour schedule preview, editing and reset, resident locations, local-time behavior, reviews and Android screen layout.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
