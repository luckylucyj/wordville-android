/* Shared memory images on several devices, nobody signed in. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const cloud=require('./support/fake-cloud.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
// Extra bytes after the end make a different file that still displays.
const picture=name=>({name:name+'.png',mimeType:'image/png',buffer:Buffer.concat([png,Buffer.from(name)])});

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const data=cloud.sharedData(),server=await cloud.start({rest:data.rest}),bare=await cloud.start(),errors=[];
 const device=async(options={},where=server)=>{
  const page=await cloud.device(browser,where,{errors,...options});
  if(where===server)await page.waitForFunction(()=>WordvilleShared.active,null,{timeout:20000});
  return page;
 };
 async function openWord(page,word){
  if(await page.locator('#word-dialog').evaluate(dialog=>dialog.open))await page.locator('#close-dialog').click();
  await page.locator('#wv-bottom-dock [data-screen="learn"]').click();
  await page.locator('#search').fill(word);
  await page.locator('.word').filter({has:page.locator('strong',{hasText:new RegExp('^'+word+'$')})}).click();
  await page.waitForFunction(()=>/\d+장/.test(document.getElementById('wv-memory-count').textContent));
 }
 const count=(page,n)=>page.waitForFunction(n=>document.getElementById('wv-memory-count').textContent.includes(' '+n+'장'),n);
 const shown=page=>page.waitForFunction(()=>{const img=document.getElementById('memory-image');return !img.hidden&&img.complete&&img.naturalWidth>0;});
 const ids=page=>page.evaluate(()=>WordvilleShared.list().map(item=>item.id));
 const status=(page,text)=>page.waitForFunction(text=>document.getElementById('detail-status').textContent.includes(text),text);
 const live=()=>data.photos.filter(row=>!row.deleted_at);
 try{
  // --- A phone adds photos without signing in.
  const phone=await device();
  await openWord(phone,'comprehensive');await count(phone,0);
  for(const id of ['wv-memory-add','wv-memory-search-toggle'])assert.equal(await phone.locator('#'+id).isVisible(),true,id);
  assert.match(await phone.locator('#wv-shared-note').innerText(),/추가하거나 삭제하면 모든 기기에 반영/);
  await phone.locator('#image-input').setInputFiles([picture('first'),picture('second')]);
  await count(phone,2);await status(phone,'2장을 공용 보관함에 저장했습니다');await shown(phone);
  assert.equal(live().length,2);assert.equal(server.files.size,2);
  assert.equal(live().filter(row=>row.is_primary).length,1,'the first photo of a word is its primary photo');
  assert.ok(live().every(row=>row.object_path==='photos/'+row.id+'.png'&&/^[0-9a-f]{64}$/.test(row.checksum)));
  assert.equal(await phone.evaluate(async()=>(await WordvilleGallery.getAll()).length),0,'shared photos are not copied into the device album');
  assert.equal(await phone.locator('#sync-image').isVisible(),false);
  // Adding the same picture twice keeps one.
  await phone.locator('#image-input').setInputFiles(picture('first'));
  await phone.waitForFunction(()=>document.getElementById('image-input').value===''&&!document.getElementById('detail-status').textContent.includes('저장 중'));
  assert.equal(data.photos.length,2);

  // --- A tablet sees the same photos, in the word card and in the archive, and can change them.
  const tablet=await device({viewport:{width:820,height:1180}});
  await openWord(tablet,'comprehensive');await count(tablet,2);await shown(tablet);
  assert.deepEqual(await ids(tablet),await ids(phone));
  assert.equal(await tablet.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0);
  await tablet.locator('#wv-memory-open-archive').click();
  await tablet.waitForFunction(()=>WordvilleShell.screen==='gallery'&&document.querySelectorAll('#wv-gallery-archive-list .wv-photo-card').length===2);
  assert.equal(await tablet.locator('#wv-gallery-shared-note').isVisible(),true);
  await tablet.locator('#wv-gallery-archive-list .wv-photo-choice').first().click();
  await tablet.waitForFunction(()=>document.getElementById('word-dialog').open);
  await count(tablet,2);await shown(tablet);
  const doomed=await tablet.evaluate(()=>WordvilleGallery.selectedId);
  await tablet.locator('#remove-image').click();
  await status(tablet,'공용 보관함에서 삭제했습니다');await count(tablet,1);
  assert.equal(live().length,1);
  assert.equal(server.files.size,2,'the server keeps the file of a deleted photo');
  await phone.evaluate(()=>WordvilleShared.sync(true));
  await count(phone,1);assert.ok(!(await ids(phone)).includes(doomed));
  await tablet.locator('#close-dialog').click();
  await tablet.evaluate(()=>WordvilleShell.activate('account'));
  assert.match(await tablet.locator('#cloud-status').innerText(),/로그인 없이 모든 기기에서 공유 중/);
  assert.match(await tablet.locator('#wv-shared-state').innerText(),/공용 이미지 1장/);

  // --- Offline: known photos still show, and a new one waits on the device.
  server.state.down=true;
  await phone.context().setOffline(false);
  await openWord(phone,'reservation');await count(phone,0);
  await phone.locator('#image-input').setInputFiles(picture('offline'));
  await count(phone,1);await status(phone,'연결되면 자동으로 올라갑니다');
  assert.equal(await phone.locator('#wv-memory-photo-list .wv-photo-device-only').count(),1);
  assert.equal(await phone.locator('#wv-shared-publish-one').isVisible(),true);
  await openWord(phone,'comprehensive');await count(phone,1);await shown(phone);
  assert.equal(live().length,1);
  server.state.down=false;
  await phone.evaluate(()=>window.dispatchEvent(new Event('online')));
  for(let i=0;live().length<2&&i<100;i++)await phone.waitForTimeout(100);
  assert.equal(live().length,2,'it is uploaded by itself once connected');
  await openWord(phone,'reservation');await count(phone,1);
  assert.equal(await phone.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0,'and is listed once');
  await tablet.evaluate(()=>WordvilleShared.sync(true));
  await openWord(tablet,'reservation');await count(tablet,1);await shown(tablet);
  // Deleted on the tablet: the copy left on the phone does not bring it back.
  await tablet.locator('#remove-image').click();await status(tablet,'공용 보관함에서 삭제했습니다');
  await phone.evaluate(()=>WordvilleShared.sync(true));await count(phone,0);
  await phone.reload();await cloud.loaded(phone);await phone.waitForTimeout(1000);
  assert.equal(live().length,1);

  // --- A server without the shared tables: the album works as it always did.
  const older=await device({},bare);
  await older.evaluate(()=>WordvilleShared.sync(true));
  assert.equal(await older.evaluate(()=>WordvilleShared.active),false);
  await openWord(older,'comprehensive');await count(older,0);
  assert.equal(await older.locator('#wv-shared-note').isVisible(),false);
  assert.equal(await older.locator('#wv-memory-local-caution').isVisible(),true);
  await older.locator('#image-input').setInputFiles(picture('mine'));
  await count(older,1);await status(older,'기기에 저장했습니다');
  assert.equal(await older.locator('#wv-memory-photo-list .wv-photo-device-only').count(),0);
  assert.equal(await older.locator('#remove-image').isVisible(),true);
  assert.equal(bare.files.size,0);

  assert.deepEqual(errors,[]);
  console.log('PASS: signed-out devices share, add and delete the same photos; offline copies are uploaded later; legacy fallback');
 }finally{await browser.close();await Promise.all([server.close(),bare.close()]);}
})().catch(error=>{console.error(error);process.exitCode=1;});
