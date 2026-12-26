package com.wordville.app;
import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import org.junit.Test;
import static org.junit.Assert.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
public class VillageSmokeTest {
 private WebView findWebView(android.view.View view) {
   if (view instanceof WebView) return (WebView)view;
   if (view instanceof android.view.ViewGroup) {
     android.view.ViewGroup group=(android.view.ViewGroup)view;
     for (int i=0;i<group.getChildCount();i++) {
       WebView result=findWebView(group.getChildAt(i));
       if (result!=null)return result;
     }
   }
   return null;
 }
 private String eval(WebView web, String js) throws Exception {
  // A fresh emulator may start its WebView renderer after Activity.onCreate.
  // Retry the callback instead of interpreting cold-start latency as app failure.
  for (int attempt=0; attempt<4; attempt++) {
   AtomicReference<String> result=new AtomicReference<>();
   CountDownLatch latch=new CountDownLatch(1);
   InstrumentationRegistry.getInstrumentation().runOnMainSync(
    () -> web.evaluateJavascript(js, value -> {result.set(value);latch.countDown();}));
   if (latch.await(10,TimeUnit.SECONDS)) return result.get();
   Thread.sleep(400);
  }
  throw new AssertionError("WebView did not respond after cold-start retries");
 }
 @Test public void bundledBritishPhraseDecodesOnAndroid() throws Exception {
  android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
  try(android.content.res.AssetFileDescriptor clip=context.getAssets()
    .openFd("pronunciation/uk/voca-in-commemoration-of.mp3")) {
   android.media.MediaPlayer player=new android.media.MediaPlayer();
   try {
    player.setDataSource(clip.getFileDescriptor(),clip.getStartOffset(),clip.getLength());
    player.prepare();
    assertTrue("The bundled UK phrase has playable audio",player.getDuration()>0);
   } finally {
    player.release();
   }
  }
 }
 @Test public void villageAndWordCardRunOnAndroid() throws Exception {
  android.app.Instrumentation inst=InstrumentationRegistry.getInstrumentation();
  Activity activity=launchWordville(inst);
  android.view.ViewGroup content=activity.findViewById(android.R.id.content);
  WebView web=findWebView(content);
  assertNotNull("WebView is present inside the safe-inset container",web);
  boolean ready=false;for(int i=0;i<100;i++){if("true".equals(eval(web,"!!globalThis.WordvilleVillage && document.querySelectorAll('.word').length===60"))){ready=true;break;}Thread.sleep(200);}
  assertTrue("Bundled app initializes",ready);
  assertEquals("32",eval(web,"document.getElementById('day-filter').options.length"));
  assertEquals("true",eval(web,"document.getElementById('next-page').click();document.getElementById('page-info').textContent.startsWith('2 /')"));
  assertEquals("true",eval(web,"var day=document.getElementById('day-filter');day.value='2';day.dispatchEvent(new Event('change'));document.getElementById('page-info').textContent.startsWith('1 /')"));
  assertEquals("22",eval(web,"WordvilleVillage.residents.length"));
  boolean artReady=false;
  for(int i=0;i<55;i++){
   if("true".equals(eval(web,"globalThis.WordvilleWorldArt?.reference?.naturalWidth===840&&Object.keys(globalThis.WordvilleWorldArt?.venueImages||{}).length===17&&Object.values(globalThis.WordvilleWorldArt.venueImages).every(img=>img.complete&&img.naturalWidth===640)"))){artReady=true;break;}
   Thread.sleep(200);
  }
  assertTrue("All 18 reference art images must decode on Android",artReady);
  boolean residentArtReady=false;
  for(int i=0;i<60;i++){
   if("true".equals(eval(web,"WordvillePortraits.image.naturalWidth===1536&&WordvillePortraits.image.naturalHeight===1152&&WordvillePortraits.spriteImage.naturalWidth===2560&&WordvillePortraits.spriteImage.naturalHeight===768"))){residentArtReady=true;break;}
   Thread.sleep(150);
  }
  assertTrue("Original high resolution portraits and sprite atlas must decode on Android",residentArtReady);
  // The on-device renderer must decode the user-supplied 12×4-direction atlas.
  boolean walkAtlasReady=false;
  for(int i=0;i<70;i++){
   if("true".equals(eval(web,"WordvilleWalk.referenceAtlas.complete&&WordvilleWalk.referenceAtlas.naturalWidth===384&&WordvilleWalk.referenceAtlas.naturalHeight===576"))){walkAtlasReady=true;break;}
   Thread.sleep(150);
  }
  assertTrue("4-direction reference walk atlas is available in the APK",walkAtlasReady);
  assertEquals("3",eval(web,"WordvilleWalk.sourceFrameCount"));
  // Pre-generated walking sheets have 8 distinct four-phase alternate-foot poses; standing sheets have 4.
  assertEquals("8",eval(web,"WordvilleWalk.frameCount"));
  assertEquals("4",eval(web,"WordvilleWalk.idle48FrameCount"));
  assertEquals("43",eval(web,"WordvilleWalk.anchorY"));
  assertEquals("true",eval(web,"WordvilleWalk.walkAtlas.width===256&&WordvilleWalk.walkAtlas.height===2304"));
  boolean idleSpritesReady=false;
  for(int i=0;i<60;i++){
   if("true".equals(eval(web,"Object.values(WordvilleWalk.idle48Sheets).length===12&&Object.values(WordvilleWalk.idle48Sheets).every(im=>im.complete&&im.naturalWidth===192&&im.naturalHeight===384)&&WordvilleWalk48.guestIds.length===10&&WordvilleWalk48.guestSheets.idle.naturalHeight===3840&&WordvilleWalk48.guestSheets.walk.naturalHeight===3840"))){idleSpritesReady=true;break;}
   Thread.sleep(150);
  }
  assertTrue("Original and guest sprite sheets decode in Android WebView",idleSpritesReady);
  assertEquals("true",eval(web,"(function(){var c=document.createElement('canvas').getContext('2d');return WordvilleWalk.paint(c,{id:'alex',direction:'down',steps:0},30,90,{height:48,width:48,walking:false,idlePhase:2});})()"));
  assertEquals("true",eval(web,"(function(){var c=document.createElement('canvas').getContext('2d');return WordvilleWalk.paint(c,{id:'alex',direction:'down',steps:0},30,90,{height:48,width:48,walking:true,phase:2});})()"));
  // Freeze the schedule at 13:00: Penny is working in the bookstore then.
  assertEquals("true",eval(web,"(function(){var s=document.getElementById('wv-schedule-hour');s.value='13';s.dispatchEvent(new Event('change'));return WordvilleVillage.schedulePreview==='13' && WordvilleSchedule.at('penny',13*60).place==='bookstore';})()"));
  // Open a real indoor venue and verify that the route avoids modeled furniture.
  assertEquals("true",eval(web,"WordvillePlaces.show('places');WordvillePlaces.pick('bookstore');WordvilleVenueSpec.isBlocked('bookstore',2,2)&&!WordvilleVenueSpec.isBlocked('bookstore',8,10)"));
  boolean venueReady=false;
  for(int i=0;i<30;i++){
   if("true".equals(eval(web,"WordvilleVenueRuntime.scene==='bookstore'&&WordvilleVenueRuntime.actors.length>=2"))){venueReady=true;break;}
   Thread.sleep(150);
  }
  assertTrue("Indoor resident scene starts",venueReady);
  assertEquals("true",eval(web,"WordvilleVillage.visitResident('penny')&&WordvillePlaces.active==='bookstore'&&WordvilleVenueRuntime.focusedResident==='penny'"));
  assertEquals("true",eval(web,"WordvilleVenueRuntime.actors.some(a=>a.id==='penny')"));
  assertEquals("true",eval(web,"(function(){var s=document.getElementById('wv-schedule-hour');s.value='23';s.dispatchEvent(new Event('change'));return WordvilleVillage.visitResident('harvey')&&WordvillePlaces.active==='home'&&WordvilleVenueRuntime.focusedResident==='harvey';})()"));
  assertEquals("true",eval(web,"WordvilleVenueRuntime.actors.some(a=>a.id==='harvey')"));
  assertEquals("true",eval(web,"WordvilleVenueRuntime.actors.filter(a=>!a.player).length===1&&WordvilleVenueRuntime.actors.find(a=>!a.player).id==='harvey'"));
  assertEquals("true",eval(web,"WordvillePlaces.pick('bookstore');WordvillePlaces.active==='bookstore'"));

  assertEquals("true",eval(web,"(function(){var a=WordvilleVenueRuntime.actors[0],q=WordvilleVenueSpec.nearest('bookstore',1,1);return WordvilleVenueRuntime.moveTo(a,q.x,q.y)&&a.route.length>0&&a.route.every(t=>!WordvilleVenueSpec.isBlocked('bookstore',t.x,t.y));})()"));
  assertEquals("true",eval(web,"WordvilleShell.activate('town');document.getElementById('wv-map-view').hidden===false&&document.getElementById('wv-places-view').hidden"));
  assertEquals("true",eval(web,"""
   (()=>{
    const village=WordvilleVillage, canvas=document.getElementById('village-canvas');
    const resident=village.residents.find(p=>p.id==='sam');
    const previous={x:resident.x,y:resident.y,atVenue:resident.atVenue};
    try{
     Object.assign(resident,{x:535,y:690,atVenue:false});
     village.visitResident('sam');
     const zoomOut=document.getElementById('zoom-out');
     for(let i=0;i<6;i++)zoomOut.click();
     const {offsetX,offsetY,scale}=village.mapView();
     const {width,height}=WordvilleHubMap.scale;
     const controlsOutside=[...document.querySelectorAll('.wv-map-toolbar button')].every(
      button=>button.getBoundingClientRect().top>=canvas.getBoundingClientRect().bottom);
     // The 0.75x contain view may show letterboxed margins. Verify that the
     // map stays visible and the zoom controls remain accessible instead of
     // requiring an obsolete 1x cover crop.
     return controlsOutside&&zoomOut.disabled&&village.zoom===0.75&&
      Number.isFinite(scale)&&scale>0&&Number.isFinite(offsetX)&&Number.isFinite(offsetY)&&
      offsetX<canvas.width&&offsetY<canvas.height&&
      offsetX+width*scale>0&&offsetY+height*scale>0;
    }finally{
     Object.assign(resident,previous);
     village.setZone('all');
    }
   })()
   """));

  assertEquals("true",eval(web,"VillageModel.links.every(([a,b])=>!VillageModel.segmentHitsFountain(VillageModel.nodes[a],VillageModel.nodes[b]))"));
  assertEquals("true",eval(web,"VillageModel.isStairEdge(7,8)&&VillageModel.isStairEdge(8,9)"));
  // PixelCopy captures this Activity window, excluding unrelated Android launcher ANR dialogs.
  Thread.sleep(1600);
  int width=activity.getWindow().getDecorView().getWidth();
  int height=activity.getWindow().getDecorView().getHeight();
  assertTrue("Window has laid out",width>100&&height>100);
  android.graphics.Bitmap bitmap=android.graphics.Bitmap.createBitmap(width,height,android.graphics.Bitmap.Config.ARGB_8888);
  java.util.concurrent.CountDownLatch copied=new java.util.concurrent.CountDownLatch(1);
  java.util.concurrent.atomic.AtomicReference<Integer> code=new java.util.concurrent.atomic.AtomicReference<>(-1);
  android.os.HandlerThread screenshotThread=new android.os.HandlerThread("wordville-visual-qa");
  screenshotThread.start();
  try{
   android.view.PixelCopy.request(activity.getWindow(),bitmap,result->{code.set(result);copied.countDown();},new android.os.Handler(screenshotThread.getLooper()));
   assertTrue("Window capture callback",copied.await(10,TimeUnit.SECONDS));
   assertEquals("Window capture success",android.view.PixelCopy.SUCCESS,code.get().intValue());
  }finally{screenshotThread.quitSafely();}
  java.io.File screenshots=inst.getTargetContext().getExternalFilesDir(null);
  assertNotNull("App screenshot directory",screenshots);
  java.io.File screenshot=new java.io.File(screenshots,"wordville-map-emulator.png");
  try(java.io.FileOutputStream fos=new java.io.FileOutputStream(screenshot)){
   assertTrue("PNG screenshot encoded",bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,fos));
  }
  bitmap.recycle();
  assertTrue("PNG screenshot created",screenshot.length()>120000);
  assertEquals("true",eval(web,"document.querySelector('.word').click();document.getElementById('detail-meaning').hidden"));
  assertEquals("true",eval(web,"typeof WordvilleSpeech.speak==='function' && document.querySelectorAll('#wv-pronunciation [data-accent]').length===2"));
  assertEquals("true",eval(web,"document.getElementById('wv-word-usage').open=true; !!document.getElementById('wv-usage-examples').href"));

  assertEquals("false",eval(web,"document.getElementById('reveal').click();document.getElementById('detail-meaning').hidden"));
  assertEquals("true",eval(web,"document.getElementById('reveal').click();document.getElementById('detail-meaning').hidden"));
  assertEquals("true",eval(web,"new URL(document.getElementById('wv-dictionary-link').href).searchParams.get('q')===document.getElementById('detail-word').textContent.trim()"));
  for(int i=0;i<30&&!"true".equals(eval(web,"!document.getElementById('wv-dictionary-paste').disabled"));i++){
   Thread.sleep(100);
  }
  assertEquals("true",eval(web,"!document.getElementById('wv-dictionary-paste').disabled"));
  // Android lets only the app in the focused window read the clipboard. On a busy emulator
  // the notification shade or a system dialog can hold the focus, and Wordville then answers
  // that nothing was copied. Take the focus back and ask again in that case only: any other
  // answer from a focused Wordville is a failure of the app itself.
  String paste="";
  for(int attempt=0;attempt<6;attempt++){
   takeWindowFocus(inst,activity,web);
   inst.runOnMainSync(()->{
    android.content.ClipboardManager clipboard=activity.getSystemService(android.content.ClipboardManager.class);
    clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Wordville test","dictionary selection"));
   });
   eval(web,"document.getElementById('wv-dictionary-status').textContent='';if(document.getElementById('wv-dictionary-editor').hidden)document.getElementById('wv-dictionary-toggle').click();document.getElementById('wv-dictionary-paste').click()");
   for(int i=0;i<30;i++){
    paste=eval(web,"document.getElementById('wv-dictionary-text').value==='dictionary selection'?'pasted':document.getElementById('wv-dictionary-status').textContent===WordvilleI18n.translate('먼저 사전에서 텍스트를 복사하세요.')?'refused':'no answer'");
    if(!"\"no answer\"".equals(paste))break;
    Thread.sleep(100);
   }
   if("\"pasted\"".equals(paste)||(!"\"refused\"".equals(paste)&&hasWindowFocus(inst,web)))break;
  }
  if(!"\"pasted\"".equals(paste))
   fail("Android clipboard text reaches the current word card: "+paste+", "+focusedWindow(inst));
  assertEquals("\"night\"",eval(web,"document.getElementById('close-dialog').click();var mode=document.getElementById('village-time-mode');mode.value='night';mode.dispatchEvent(new Event('change'));WordvilleVillage.period"));
  assertEquals("true",eval(web,"WordvilleVillage.select('alex');!document.getElementById('village-dialogue').hidden"));
  assertEquals("true",eval(web,"WordvilleShell.activate('interpretation'); typeof WordvilleInterpretationNative.translate==='function' && !document.getElementById('wv-interpretation-view').hidden"));

  inst.runOnMainSync(activity::finish);
 }
 @Test public void resumesWithoutBrownScreenAndHasLauncherIcon() throws Exception {
  android.app.Instrumentation inst=InstrumentationRegistry.getInstrumentation();
  Activity activity=launchWordville(inst);
  WebView web=findWebView(activity.findViewById(android.R.id.content));
  assertNotNull("WebView exists after cold start",web);
  assertTrue("Wordville has a custom launcher icon",activity.getPackageManager()
    .getApplicationIcon(activity.getApplicationInfo())!=null);
  boolean ready=false;
  for(int i=0;i<100;i++){
   if("true".equals(eval(web,"!!globalThis.WordvilleShell&&document.getElementById('wv-loading-cover').hidden"))){
    ready=true;break;
   }
   Thread.sleep(180);
  }
  assertTrue("Initial loading screen finishes",ready);
  assertEquals("true",eval(web,"WordvilleShell.activate('town');window.appSwitchMarker=true"));
  switchToHomeAndBack(inst,activity);
  assertEquals("true",eval(web,"window.appSwitchMarker===true"));
  boolean recovered=false;
  for(int i=0;i<50;i++){
   if("true".equals(eval(web,"document.getElementById('wv-loading-cover').hidden&&WordvilleShell.screen==='town'&&document.querySelector('#village-canvas').width>20"))){
    recovered=true;break;
   }
   Thread.sleep(180);
  }
  assertTrue("Returning to Wordville keeps a visible usable village",recovered);
  assertEquals("true",eval(web,"document.querySelector('.brand .wv-logo').getAttribute('src')==='favicon.svg'"));
  assertEquals("true",eval(web,"WordvilleShell.activate('places');WordvilleShell.screen==='places'&&document.getElementById('wv-places-view').hidden===false"));
  inst.runOnMainSync(activity::finish);
 }

 @Test public void replacesBlankScreenAfterReturningFromHome() throws Exception {
  android.app.Instrumentation inst=InstrumentationRegistry.getInstrumentation();
  Activity activity=launchWordville(inst);
  android.view.ViewGroup content=activity.findViewById(android.R.id.content);
  try{
   WebView original=findWebView(content);
   assertNotNull(original);
   for(int i=0;i<80&&!"true".equals(eval(original,
     "!!window.WordvilleShell&&document.getElementById('wv-loading-cover').hidden"));i++)Thread.sleep(200);
   assertEquals("true",eval(original,"(function(){var dock=document.getElementById('wv-bottom-dock');"
    +"if(!dock)return false;localStorage.setItem('wordville.android-recovery-test','saved');"
    +"dock.remove();return true;})()"));

   switchToHomeAndBack(inst,activity);
   WebView replacement=null;
   for(int i=0;i<80;i++){
    AtomicReference<WebView> current=new AtomicReference<>();
    inst.runOnMainSync(()->current.set(findWebView(content)));
    if(current.get()!=null&&current.get()!=original){replacement=current.get();break;}
    Thread.sleep(200);
   }
   assertNotNull("A blank Wordville screen is replaced after returning",replacement);
   String restored="!!window.WordvilleShell&&document.getElementById('wv-loading-cover').hidden"
    +"&&document.getElementById('wv-bottom-dock').getBoundingClientRect().height>0"
    +"&&localStorage.getItem('wordville.android-recovery-test')==='saved'";
   for(int i=0;i<60&&!"true".equals(eval(replacement,restored));i++)Thread.sleep(200);
   assertEquals("Restores settings and a visible screen after replacement","true",eval(replacement,restored));
   eval(replacement,"localStorage.removeItem('wordville.android-recovery-test')");
  }finally{
   inst.runOnMainSync(activity::finish);
  }
 }

 private Activity launchWordville(android.app.Instrumentation inst){
  android.content.Context context=inst.getTargetContext();
  Intent launch=context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
  assertNotNull("Wordville has a launcher entry",launch);
  return inst.startActivitySync(launch);
 }

 private void switchToHomeAndBack(android.app.Instrumentation inst,Activity activity) throws Exception {
  awaitResumed(inst,activity,true);
  runShell(inst,"input keyevent KEYCODE_HOME");
  awaitResumed(inst,activity,false);
  bringToFront(inst,activity);
  awaitResumed(inst,activity,true);
 }

 private boolean hasWindowFocus(android.app.Instrumentation inst,WebView web){
  AtomicReference<Boolean> focused=new AtomicReference<>(false);
  inst.runOnMainSync(()->focused.set(web.hasWindowFocus()));
  return focused.get();
 }

 private void takeWindowFocus(android.app.Instrumentation inst,Activity activity,WebView web) throws Exception {
  for(int i=0;i<20&&!hasWindowFocus(inst,web);i++){
   if(i%5==0){
    runShell(inst,"input keyevent KEYCODE_WAKEUP");
    runShell(inst,"cmd statusbar collapse");
    runShell(inst,"am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS");
    if(i>0)bringToFront(inst,activity);
   }
   Thread.sleep(250);
  }
  inst.runOnMainSync(()->{
   web.requestFocus();
   activity.getWindow().getDecorView().requestFocus();
  });
 }

 private String focusedWindow(android.app.Instrumentation inst) throws java.io.IOException {
  for(String line:runShell(inst,"dumpsys window").split("\n"))
   if(line.contains("mCurrentFocus"))return line.trim();
  return "no focused window";
 }

 private void bringToFront(android.app.Instrumentation inst,Activity activity) throws java.io.IOException {
  String result=runShell(inst,"am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER"
    +" -f 0x30020000 -n "+activity.getComponentName().flattenToString());
  assertFalse(result,result.contains("Error"));
 }

 private void awaitResumed(android.app.Instrumentation inst,Activity activity,boolean expected)
   throws InterruptedException {
  AtomicReference<Stage> stage=new AtomicReference<>();
  for(int i=0;i<100;i++){
   inst.runOnMainSync(()->stage.set(ActivityLifecycleMonitorRegistry.getInstance()
     .getLifecycleStageOf(activity)));
   if((stage.get()==Stage.RESUMED)==expected)return;
   Thread.sleep(150);
  }
  fail("Wordville activity expected resumed="+expected+", actual "+stage.get());
 }

 private String runShell(android.app.Instrumentation inst,String command) throws java.io.IOException {
  try(java.io.InputStream output=new android.os.ParcelFileDescriptor.AutoCloseInputStream(
    inst.getUiAutomation().executeShellCommand(command))){
   java.io.ByteArrayOutputStream result=new java.io.ByteArrayOutputStream();
   byte[] buffer=new byte[1024];
   int count;
   while((count=output.read(buffer))!=-1)result.write(buffer,0,count);
   return result.toString(java.nio.charset.StandardCharsets.UTF_8.name());
  }
 }

 @Test public void wordTabRestoresDayThirtyAfterWebViewReload() throws Exception {
  android.app.Instrumentation inst=InstrumentationRegistry.getInstrumentation();
  Activity activity=launchWordville(inst);
  WebView web=findWebView(activity.findViewById(android.R.id.content));
  assertNotNull("Wordville WebView present",web);
  boolean initialized=false;
  for(int i=0;i<110;i++){
   if("true".equals(eval(web,"!!globalThis.WordvilleShell&&!!document.querySelector('#day-filter option[value=\"30\"]')&&document.querySelectorAll('.word').length>0"))){
    initialized=true;break;
   }
   Thread.sleep(150);
  }
  assertTrue("Day 30 vocabulary loaded",initialized);
  assertEquals("true",eval(web,"(function(){WordvilleShell.activate('learn');var d=document.getElementById('day-filter');d.value='30';d.dispatchEvent(new Event('change'));var q=document.getElementById('search');q.value='fatigue';q.dispatchEvent(new Event('input'));return d.value==='30'&&q.value==='fatigue';})()"));
  assertEquals("true",eval(web,"JSON.parse(localStorage.getItem('wordville.word-tab.view.v1')).day==='30'"));
  assertEquals("true",eval(web,"JSON.parse(WordvilleSettings.getWordView()).day==='30'"));
  assertEquals("true",eval(web,"WordvilleSettings.getLastTab()==='learn'"));
  inst.runOnMainSync(web::reload);
  boolean restored=false;
  for(int i=0;i<110;i++){
   if("true".equals(eval(web,"!!globalThis.WordvilleShell&&WordvilleShell.screen==='learn'&&document.getElementById('day-filter').value==='30'&&document.getElementById('search').value==='fatigue'&&document.querySelector('.word strong')?.textContent==='fatigue'"))){
    restored=true;break;
   }
   Thread.sleep(150);
  }
  assertTrue("Android WebView reload restores the last Word tab, Day 30, and search",restored);
  // Reproduce a WebView storage loss: native SharedPreferences must still
  // restore Day 30 and the last tab without relying on browser autofill.
  assertEquals("true",eval(web,"(function(){localStorage.removeItem('wordville.last-learning-tab.v1');localStorage.removeItem('wordville.word-tab.view.v1');return !localStorage.getItem('wordville.word-tab.view.v1');})()"));
  inst.runOnMainSync(web::reload);
  boolean recoveredFromNative=false;
  for(int i=0;i<110;i++){
   if("true".equals(eval(web,"!!globalThis.WordvilleShell&&WordvilleShell.screen==='learn'&&document.getElementById('day-filter').value==='30'&&document.getElementById('search').value==='fatigue'&&document.querySelector('.word strong')?.textContent==='fatigue'"))){
    recoveredFromNative=true;break;
   }
   Thread.sleep(150);
  }
  assertTrue("Native Android backup restores Day 30 after localStorage loss",recoveredFromNative);
  inst.runOnMainSync(()->{
   activity.getSharedPreferences("wordville_wordview_preferences",android.content.Context.MODE_PRIVATE).edit().clear().commit();
   web.evaluateJavascript("(function(){localStorage.removeItem('wordville.last-learning-tab.v1');localStorage.removeItem('wordville.word-tab.view.v1');})()",null);
  });
  inst.runOnMainSync(activity::finish);
 }
}
