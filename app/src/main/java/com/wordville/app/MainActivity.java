package com.wordville.app;
import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.view.WindowInsets;
import android.view.ViewGroup;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;
import android.webkit.JavascriptInterface;
import android.content.SharedPreferences;
import android.util.Base64;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.android.gms.tasks.Task;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Arrays;
import java.util.function.BiConsumer;


public class MainActivity extends Activity {
 private static final String CLOUD_HOST="tvqzgyxsyuxiesplfyyg.supabase.co";
 private static final String HOST="appassets.androidplatform.net";
 private static final String HOME="https://"+HOST+"/assets/index.html";
 private WebView web;
 private WordvillePronunciation pronunciation;
 private WordvillePdfAuditor pdfAuditor;
 private static final int REQUEST_PICK_PDF=101;
 private static final String SKELL_HOST="skell.sketchengine.eu";
 private static final String DICTIONARY_HOST="dictionary.cambridge.org";
 private static final String OXFORD_HOST="www.oxfordlearnersdictionaries.com";
 // Trusted bundled Canvas game reports an earned word to native Android.
 // Persistent XP, coins and spaced-review data remain in the JS study engine.
 private final class WordvilleGameBridge {
  @JavascriptInterface public boolean onWordLearned(String wordId,String gameType){
   if(wordId==null||gameType==null||!wordId.matches("[A-Za-z0-9_-]{1,80}"))return false;
   if(!("fishing".equals(gameType)||"weeding".equals(gameType)||"foraging".equals(gameType)))return false;
   getApplicationContext().getSharedPreferences("wordville_canvas_event_v1",MODE_PRIVATE)
    .edit().putString("last_word",wordId).putString("last_game",gameType)
    .putLong("timestamp",System.currentTimeMillis()).apply();
   return true;
  }
 }
 private final class WordvilleDictionaryClipboardBridge {
  private final WebView owner;
  WordvilleDictionaryClipboardBridge(WebView owner){this.owner=owner;}
  @JavascriptInterface public void paste(int id){
   if(id<1)return;
   runOnUiThread(()->{
    if(owner!=web||!pageReady||!foreground)return;
    String result="null";
    try{
     // A focused word card can outlive a transient WebView focus change.
     // Android ClipboardManager itself enforces foreground privacy rules;
     // do not silently discard explicit user paste requests based on
     // hasWindowFocus(), which is unreliable after image/dialog transitions.
     ClipboardManager clipboard=getSystemService(ClipboardManager.class);
     ClipData clip=clipboard==null?null:clipboard.getPrimaryClip();
     CharSequence text=clip==null||clip.getItemCount()==0?null:clip.getItemAt(0).getText();
     result=JSONObject.quote(text==null?"":text.subSequence(0,Math.min(text.length(),6001)).toString());
    }catch(SecurityException ignored){}
    owner.evaluateJavascript("window.WordvilleDictionary?.onPaste("+id+","+result+");",null);
   });
  }
 }
 // Pixabay API credentials are encrypted at rest with a non-exportable
 // Android Keystore key. Never put credentials in WebView localStorage,
 // JavaScript bundles, GitHub code, logs, or an Android backup.
 private final class WordvillePixabaySecureBridge {
  private static final String STORE="wordville_pixabay_private_v1";
  private static final String KEY_ALIAS="wordville_pixabay_aes_gcm_v1";
  private static final String ENTRY_IV="iv";
  private static final String ENTRY_CIPHER="cipher";
  private SharedPreferences storage(){
   return getApplicationContext().getSharedPreferences(STORE,MODE_PRIVATE);
  }
  private SecretKey key() throws Exception {
   KeyStore store=KeyStore.getInstance("AndroidKeyStore");
   store.load(null);
   if(store.containsAlias(KEY_ALIAS)){
    KeyStore.Entry entry=store.getEntry(KEY_ALIAS,null);
    if(!(entry instanceof KeyStore.SecretKeyEntry))throw new IllegalStateException("Invalid keystore entry");
    return ((KeyStore.SecretKeyEntry)entry).getSecretKey();
   }
   KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
   generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
    KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
    .setRandomizedEncryptionRequired(true)
    .setKeySize(256)
    .build());
   return generator.generateKey();
  }
  @JavascriptInterface public synchronized boolean saveKey(String value){
   if(value==null||value.length()<1||value.length()>256||!value.matches("[A-Za-z0-9_-]+"))return false;
   try{
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE,key());
    byte[] ciphertext=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
    String iv=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP);
    String encrypted=Base64.encodeToString(ciphertext,Base64.NO_WRAP);
    return storage().edit().putString(ENTRY_IV,iv).putString(ENTRY_CIPHER,encrypted).commit();
   }catch(Exception error){return false;}
  }
  @JavascriptInterface public synchronized String getSavedKey(){
   try{
    String iv=storage().getString(ENTRY_IV,"");
    String encrypted=storage().getString(ENTRY_CIPHER,"");
    if(iv.isEmpty()||encrypted.isEmpty())return "";
    byte[] nonce=Base64.decode(iv,Base64.NO_WRAP);
    if(nonce.length!=12)return "";
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,nonce));
    byte[] clear=cipher.doFinal(Base64.decode(encrypted,Base64.NO_WRAP));
    String value=new String(clear,StandardCharsets.UTF_8);
    return value.length()<=256&&value.matches("[A-Za-z0-9_-]+")?value:"";
   }catch(Exception error){return "";}
  }
  @JavascriptInterface public synchronized boolean clearSavedKey(){
   return storage().edit().remove(ENTRY_IV).remove(ENTRY_CIPHER).commit();
  }
  private boolean validProvider(String provider){
   return "unsplash".equals(provider)||"pexels".equals(provider);
  }
  @JavascriptInterface public synchronized boolean saveProviderKey(String provider,String value){
   if(!validProvider(provider)||value==null||value.isEmpty()||value.length()>256||
      !value.matches("[A-Za-z0-9_-]+"))return false;
   try{
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE,key());
    String iv=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP);
    String encrypted=Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    return storage().edit().putString(provider+"_iv",iv).putString(provider+"_cipher",encrypted).commit();
   }catch(Exception error){return false;}
  }
  @JavascriptInterface public synchronized String getProviderKey(String provider){
   if(!validProvider(provider))return "";
   try{
    String iv=storage().getString(provider+"_iv","");
    String encrypted=storage().getString(provider+"_cipher","");
    if(iv.isEmpty()||encrypted.isEmpty())return "";
    byte[] nonce=Base64.decode(iv,Base64.NO_WRAP);
    if(nonce.length!=12)return "";
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,nonce));
    String value=new String(cipher.doFinal(Base64.decode(encrypted,Base64.NO_WRAP)),StandardCharsets.UTF_8);
    return value.length()<=256&&value.matches("[A-Za-z0-9_-]+")?value:"";
   }catch(Exception error){return "";}
  }
  @JavascriptInterface public synchronized boolean clearProviderKey(String provider){
   return validProvider(provider)&&storage().edit().remove(provider+"_iv").remove(provider+"_cipher").commit();
  }
 }
 private final class WordvilleSpeechBridge {
  @JavascriptInterface public void speak(String word,String accent,int id,String wordId){
   if(word==null||word.trim().isEmpty()||word.length()>180||id<1)return;
   if(!("en-US".equals(accent)||"en-GB".equals(accent)))return;
   runOnUiThread(()->{
    if(foreground&&pageReady&&pronunciation!=null)pronunciation.speak(word,accent,id,wordId);
   });
  }
  @JavascriptInterface public void stop(){
   runOnUiThread(()->{if(pronunciation!=null)pronunciation.stop();});
  }
 }
 private void onPronunciationResult(int id,String state){
  WebView current=web;
  if(current!=null&&pageReady&&foreground){
   current.evaluateJavascript("window.WordvillePronunciation?.onNativeResult("+id+","+JSONObject.quote(state)+");",null);
  }
 }
 private FrameLayout root;
 private ValueCallback<Uri[]> chooser;
 private static final long STARTUP_TIMEOUT_MS=20000;
 private static final long RESUME_TIMEOUT_MS=5000;
 private final Handler mainHandler=new Handler(Looper.getMainLooper());
 private boolean foreground;
 private boolean pageReady;
 private boolean recoveryAttempted;
 private long screenCheckId;
 private Runnable screenTimeout;
 private LinearLayout recoveryPanel=null;
 // Native backup is independent of WebView's localStorage and survives WebView
 // renderer recreation, app process restarts, and compatible APK upgrades.
 private static final String SETTINGS_FILE="wordville_wordview_preferences";
 private static final String NATIVE_VIEW_KEY="last_word_view";
 private static final String NATIVE_TAB_KEY="last_active_tab";
 private final class WordvilleSettingsBridge {
  private SharedPreferences prefs(){
   return getApplicationContext().getSharedPreferences(SETTINGS_FILE,MODE_PRIVATE);
  }
  @JavascriptInterface public String getWordView(){
   return prefs().getString(NATIVE_VIEW_KEY,"");
  }
  @JavascriptInterface public boolean saveWordView(String json){
   if(json==null||json.length()>1500)return false;
   try{
    JSONObject o=new JSONObject(json);
    if(o.optInt("version",-1)!=1)return false;
    String day=o.optString("day","");
    if(day.length()>2)return false;
    if(!day.isEmpty()){
     int d=Integer.parseInt(day);
     if(d<0||d>90)return false;
    }
    String status=o.optString("status","all");
    if(!("all".equals(status)||"N".equals(status)||"R".equals(status)||
      "F".equals(status)||"X".equals(status)||"U".equals(status)||
      "C".equals(status)||"✓".equals(status)))return false;
    if(o.optString("search","").length()>200)return false;
    int page=o.optInt("page",-1);
    if(page<0||page>10000)return false;
    if(!o.isNull("pdf")){
     int pdf=o.optInt("pdf",-1);
     if(pdf<1||pdf>10000)return false;
    }
    return prefs().edit().putString(NATIVE_VIEW_KEY,json).commit();
   }catch(Exception ex){return false;}
  }
  @JavascriptInterface public String getLastTab(){
   return prefs().getString(NATIVE_TAB_KEY,"");
  }
  @JavascriptInterface public boolean saveLastTab(String screen){
   // Remember the exact screen before Android pauses the WebView. The old
   // learn/town-only whitelist discarded every other screen on process death.
   if(screen==null||!Arrays.asList("town","places","residents","learn",
     "review","lab","book","notes","gallery","account","sentences",
     "interpretation","schedule","solo","pdf-audit").contains(screen))return false;
   return prefs().edit().putString(NATIVE_TAB_KEY,screen).commit();
  }
 }



 // ML Kit translates vocabulary glosses and explicitly submitted source text
 // on device. Translation models can be downloaded on first use.
 private final HashMap<String,Translator> wordTranslators=new HashMap<>();
 private static final List<String> INTERPRETATION_SOURCES=Arrays.asList("en","ja","zh","es","fr","de");

 private Translator translationClient(String source,String target){
  String key=source+">"+target;
  Translator client=wordTranslators.get(key);
  if(client==null){
   TranslatorOptions options=new TranslatorOptions.Builder()
    .setSourceLanguage(source).setTargetLanguage(target).build();
   client=Translation.getClient(options);
   wordTranslators.put(key,client);
  }
  return client;
 }

 private void translateOnDevice(List<String> originals,String source,String target,BiConsumer<JSONArray,String> finish){
  Translator client=translationClient(source,target);
  DownloadConditions conditions=new DownloadConditions.Builder().build();
  client.downloadModelIfNeeded(conditions).addOnSuccessListener(unused->{
   String[] results=new String[originals.size()];
   int[] finished={0};
   for(int i=0;i<originals.size();i++){
    final int index=i;
    client.translate(originals.get(i)).addOnCompleteListener(task->{
     results[index]=task.isSuccessful()?task.getResult():"";
     if(++finished[0]==originals.size()){
      JSONArray output=new JSONArray();
      for(String value:results)output.put(value==null?"":value);
      finish.accept(output,"");
     }
    });
   }
  }).addOnFailureListener(error->finish.accept(new JSONArray(),"model-download-failed"));
 }

 private final class WordvilleInterpretationBridge {
  private final WebView owner;
  WordvilleInterpretationBridge(WebView owner){this.owner=owner;}
  @JavascriptInterface public void translate(String json,String language,int id){
   if(language==null||!INTERPRETATION_SOURCES.contains(language)||id<1||json==null||json.length()>10000)return;
   final List<String> originals=new ArrayList<>();
   try {
    JSONArray items=new JSONArray(json);
    if(items.length()<1||items.length()>8)return;
    int total=0;
    for(int i=0;i<items.length();i++){
     Object item=items.get(i);
     if(!(item instanceof String))return;
     String text=((String)item).trim();
     total+=text.length();
     if(text.isEmpty()||total>1600)return;
     originals.add(text);
    }
   }catch(Exception ignored){return;}
   runOnUiThread(()->{
    if(owner!=web||!pageReady)return;
    try{
     translateOnDevice(originals,language,TranslateLanguage.KOREAN,
      (values,error)->sendInterpretation(owner,id,values,error));
    }catch(Exception e){sendInterpretation(owner,id,new JSONArray(),"translation-error");}
   });
  }
 }
 private void sendInterpretation(WebView owner,int id,JSONArray values,String error){
  if(owner!=web||!pageReady)return;
  JSONObject payload=new JSONObject();
  try{
   payload.put("id",id);payload.put("values",values);payload.put("error",error);
  }catch(Exception ignored){return;}
  String js="window.WordvilleInterpretation?.onNativeResult("+JSONObject.quote(payload.toString())+");";
  owner.evaluateJavascript(js,null);
 }
 private final class WordvilleTranslationBridge {
  @JavascriptInterface public void translateBatch(String json,String locale,int requestId){
   if(requestId<1||requestId>2147483000||json==null||json.length()>7000)return;
   if(!("en".equals(locale)||"ja".equals(locale)||"zh-CN".equals(locale)))return;
   runOnUiThread(()->{
    try {
     JSONArray items=new JSONArray(json);
     if(items.length()<1||items.length()>16)return;
     List<String> originals=new ArrayList<>();
     for(int i=0;i<items.length();i++){
      String v=items.optString(i,"");
      if(v.length()<1||v.length()>220)return;
      originals.add(v);
     }
     String target="en".equals(locale)?TranslateLanguage.ENGLISH:
        "ja".equals(locale)?TranslateLanguage.JAPANESE:TranslateLanguage.CHINESE;
     translateOnDevice(originals,TranslateLanguage.KOREAN,target,
      (values,error)->sendTranslations(requestId,locale,values,error));
    }catch(Exception e){sendTranslations(requestId,locale,new JSONArray(),"translation-error");}
   });
  }
 }
 private void sendTranslations(int requestId,String locale,JSONArray values,String error){
  WebView current=web;
  if(current==null||!pageReady)return;
  JSONObject payload=new JSONObject();
  try{
   payload.put("id",requestId);payload.put("locale",locale);
   payload.put("values",values);payload.put("error",error);
  }catch(Exception ignored){return;}
  String js="window.WordvilleVocabularyLocale&&window.WordvilleVocabularyLocale.onNativeResult("+JSONObject.quote(payload.toString())+");";
  current.post(()->{if(current==web&&pageReady)current.evaluateJavascript(js,null);});
 }

 private final class WordvillePdfAuditBridge {
  private final WebView owner;
  WordvillePdfAuditBridge(WebView owner){this.owner=owner;}
  @JavascriptInterface public void pickPdf(){
   runOnUiThread(()->{
    if(owner!=web||!pageReady)return;
    Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);
    intent.addCategory(Intent.CATEGORY_OPENABLE);
    intent.setType("application/pdf");
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    try{startActivityForResult(intent,REQUEST_PICK_PDF);}
    catch(ActivityNotFoundException e){sendPdfAuditEvent("onPdfSelected","{\"error\":\"PDF 선택 앱을 열 수 없습니다.\"}");}
   });
  }
  @JavascriptInterface public void scanPages(String pagesJson,int sessionId){
   if(sessionId<1||pagesJson==null||pagesJson.length()>16000)return;
   try{
    JSONArray arr=new JSONArray(pagesJson);
    if(arr.length()<1||arr.length()>2000)return;
    int[] pages=new int[arr.length()];
    for(int i=0;i<arr.length();i++){
     int p=arr.optInt(i,-1);
     if(p<1||p>2000)return;
     pages[i]=p;
    }
    if(pdfAuditor!=null)pdfAuditor.scanPages(pages,sessionId);
   }catch(Exception ignored){}
  }
  @JavascriptInterface public void cancelScan(){
   if(pdfAuditor!=null)pdfAuditor.cancel();
  }
  @JavascriptInterface public void renderPagePreview(int pageNumber,int requestId){
   if(pageNumber<1||pageNumber>2000||requestId<1)return;
   if(pdfAuditor!=null)pdfAuditor.renderPagePreview(pageNumber,requestId);
  }
 }
 private void sendPdfAuditEvent(String method,String payloadJson){
  if(method==null||!method.matches("[A-Za-z0-9_]{1,40}"))return;
  String js="window.WordvillePdfAudit&&window.WordvillePdfAudit."+method+"("+JSONObject.quote(payloadJson==null?"{}":payloadJson)+");";
  runOnUiThread(()->{
   WebView current=web;
   if(current!=null&&pageReady)current.evaluateJavascript(js,null);
  });
 }

 @Override public void onCreate(Bundle saved) {
  super.onCreate(saved);
  pronunciation=new WordvillePronunciation(this,this::onPronunciationResult);
  pdfAuditor=new WordvillePdfAuditor(this,this::sendPdfAuditEvent);
  // Keep the status and navigation bar insets outside of the WebView.
  getWindow().setStatusBarColor(Color.rgb(83,55,34));
  getWindow().setNavigationBarColor(Color.rgb(83,55,34));
  getWindow().getDecorView().setSystemUiVisibility(
    View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
  root=new FrameLayout(this);
  root.setBackgroundColor(Color.rgb(248,236,214));
  root.setOnApplyWindowInsetsListener((view,insets)->{
   int left,top,right,bottom;
   if(Build.VERSION.SDK_INT>=30){
    android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars());
    left=bars.left;top=bars.top;right=bars.right;bottom=bars.bottom;
   } else {
    left=insets.getSystemWindowInsetLeft();top=insets.getSystemWindowInsetTop();
    right=insets.getSystemWindowInsetRight();bottom=insets.getSystemWindowInsetBottom();
   }
   view.setPadding(left,top,right,bottom);
   return insets;
  });
  setContentView(root);
  root.requestApplyInsets();
  createWebView();
 }

 private void createWebView(){
  pageReady=false;
  web=new WebView(this);
  final WebView view=web;
  view.setBackgroundColor(Color.rgb(248,236,214));
  root.addView(view,0,new FrameLayout.LayoutParams(
    ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
  WebSettings settings=view.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setAllowFileAccess(false);
  // The system photo picker returns content:// Uris. Permit only content provider
  // access so WebView can read photos explicitly selected by the user; keep
  // arbitrary file:// access disabled and continue loading app assets via HTTPS.
  settings.setAllowContentAccess(true);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  settings.setCacheMode(WebSettings.LOAD_DEFAULT);
  // Trusted local app assets only: block untrusted frames and remote scripts via CSP.
  // Credential bridge stores encrypted secrets; external pages open in the browser.
  view.addJavascriptInterface(new WordvilleSettingsBridge(),"WordvilleSettings");
  view.addJavascriptInterface(new WordvilleGameBridge(),"AndroidBridge");
  view.addJavascriptInterface(new WordvillePixabaySecureBridge(),"WordvillePixabaySecure");
  view.addJavascriptInterface(new WordvilleSpeechBridge(),"WordvilleSpeech");
  view.addJavascriptInterface(new WordvilleInterpretationBridge(view),"WordvilleInterpretationNative");
  view.addJavascriptInterface(new WordvilleTranslationBridge(),"WordvilleTranslate");
  view.addJavascriptInterface(new WordvilleDictionaryClipboardBridge(view),"WordvilleDictionaryClipboard");
  view.addJavascriptInterface(new WordvillePdfAuditBridge(view),"WordvillePdfAuditNative");
  WebViewAssetLoader loader=new WebViewAssetLoader.Builder()
    .addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  view.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request){
    Uri url=request.getUrl();
    if("https".equals(url.getScheme())&&HOST.equals(url.getHost())){
     WebResourceResponse response=loader.shouldInterceptRequest(url);
     if(response!=null)return response;
    }
    if("https".equals(url.getScheme())&&(CLOUD_HOST.equals(url.getHost())||"commons.wikimedia.org".equals(url.getHost())||"upload.wikimedia.org".equals(url.getHost())||"thumb.wikimedia.org".equals(url.getHost())||"api.openverse.org".equals(url.getHost())||"pixabay.com".equals(url.getHost())||"cdn.pixabay.com".equals(url.getHost())||"api.unsplash.com".equals(url.getHost())||"images.unsplash.com".equals(url.getHost())||"api.pexels.com".equals(url.getHost())||"images.pexels.com".equals(url.getHost())||"raw.githubusercontent.com".equals(url.getHost())))return null;
    return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
   }
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request){
    Uri destination=request.getUrl();
    if("https".equals(destination.getScheme())&&HOST.equals(destination.getHost()))return false;
    if(request.isForMainFrame()&&"https".equals(destination.getScheme())){
     String host=destination.getHost();
     // Main-frame links must open outside the trusted app WebView. Only an
     // explicit user gesture may open a non-allowlisted image-source site.
     boolean known="commons.wikimedia.org".equals(host)||SKELL_HOST.equals(host)||
      DICTIONARY_HOST.equals(host)||OXFORD_HOST.equals(host)||
      "translate.google.com".equals(host)||"www.google.com".equals(host)||
      "google.com".equals(host)||"pixabay.com".equals(host)||
      "www.pixabay.com".equals(host)||"unsplash.com".equals(host)||
      "www.unsplash.com".equals(host)||"pexels.com".equals(host)||"www.pexels.com".equals(host)||
      "openverse.org".equals(host)||
      "www.openverse.org".equals(host);
     if(!known&&!request.hasGesture())return true;
     try{startActivity(new Intent(Intent.ACTION_VIEW,destination));}catch(ActivityNotFoundException ignored){}
    }
    return true;
   }
   @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap favicon){
    if(w==web)pageReady=false;
   }
   @Override public void onPageFinished(WebView w,String url){
    if(w!=web||!HOME.equals(url))return;
    pageReady=true;
    if(foreground&&screenTimeout==null)watchScreen(STARTUP_TIMEOUT_MS);
   }
   @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail detail){
    if(w==web)recoverScreen("화면 처리기가 반복 종료되었습니다.");
    return true;
   }
  });
  view.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(chooser!=null)chooser.onReceiveValue(null);
    chooser=callback;
    Intent intent=new Intent(Intent.ACTION_GET_CONTENT);
    intent.addCategory(Intent.CATEGORY_OPENABLE);
    intent.setType("image/*");
    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    try{startActivityForResult(intent,100);}
    catch(ActivityNotFoundException e){chooser.onReceiveValue(null);chooser=null;}
    return true;
   }
  });
  view.loadUrl(HOME);
  if(foreground)watchScreen(STARTUP_TIMEOUT_MS);
 }

 private void watchScreen(long timeoutMs){
  cancelScreenCheck();
  WebView expected=web;
  long checkId=screenCheckId;
  // The native deadline also runs when JavaScript or the compositor never calls back.
  screenTimeout=()->{
   if(isCurrentCheck(expected,checkId))recoverScreen("마을 화면이 정상적으로 열리지 않았습니다.");
  };
  mainHandler.postDelayed(screenTimeout,timeoutMs);
  checkScreen(expected,checkId,true);
 }

 private boolean isCurrentCheck(WebView expected,long checkId){
  return foreground&&expected==web&&checkId==screenCheckId&&!isFinishing()&&!isDestroyed();
 }

 private void cancelScreenCheck(){
  screenCheckId++;
  if(screenTimeout!=null)mainHandler.removeCallbacks(screenTimeout);
  screenTimeout=null;
 }

 private void checkScreen(WebView expected,long checkId,boolean signalResume){
  if(!isCurrentCheck(expected,checkId))return;
  if(!pageReady){
   mainHandler.postDelayed(()->checkScreen(expected,checkId,signalResume),250);
   return;
  }
  // A resume signal resets the village animation loop. Send it ONCE per
  // foreground cycle, not on each 250ms poll: repeated cancellation of
  // requestAnimationFrame can prevent the first new frame from being drawn.
  String probe="(function(){"
    +(signalResume?"window.__wordvilleResumeProbeAt=performance.now();document.dispatchEvent(new Event('wordville-app-resume'));":"")
    +"var cover=document.getElementById('wv-loading-cover'),dock=document.getElementById('wv-bottom-dock');"
    +"var village=window.WordvilleVillage,screen=window.WordvilleShell&&window.WordvilleShell.screen;"
    +"var words=window.WordvilleWords,main=document.querySelector('main');"
    +"var visible=!!main&&main.getBoundingClientRect().width>0;"
    // A hidden village canvas is throttled by Android/Chromium on the Learn,
    // Residents and other screens. Only require a fresh frame on Town.
    +"var townReady=screen!=='town'||(!!village&&village.lastFrameAgeMs<3500"
    +" && village.lastFrameAt>window.__wordvilleResumeProbeAt);"
    +"return !!screen&&!!cover&&cover.hidden&&!!dock"
    +" && dock.getBoundingClientRect().height>0&&visible"
    +" && Array.isArray(words)&&words.length>0&&townReady;})()";
  try{
   expected.evaluateJavascript(probe,result->{
    if(!isCurrentCheck(expected,checkId))return;
    if(!"true".equals(result)){
     mainHandler.postDelayed(()->checkScreen(expected,checkId,false),250);
     return;
    }
    expected.postVisualStateCallback(checkId,new WebView.VisualStateCallback(){
     @Override public void onComplete(long requestId){
      if(!isCurrentCheck(expected,requestId))return;
      expected.postInvalidateOnAnimation();
      recoveryAttempted=false;
      cancelScreenCheck();
     }
    });
   });
  }catch(RuntimeException failed){
   if(isCurrentCheck(expected,checkId))recoverScreen("앱 복귀 후 화면 연결이 끊어졌습니다.");
  }
 }

 private void closeWebView(){
  if(pronunciation!=null)pronunciation.stop();
  cancelScreenCheck();
  if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
  if(web!=null){
   WebView previous=web;
   web=null;
   root.removeView(previous);
   previous.destroy();
  }
  pageReady=false;
 }

 private void recoverScreen(String message){
  closeWebView();
  if(isFinishing()||isDestroyed())return;
  if(recoveryAttempted){
   showRecovery(message);
  }else if(foreground){
   recoveryAttempted=true;
   // Recreate the view without clearing the origin's storage or native preferences.
   createWebView();
  }
 }

 private void showRecovery(String message){
  if(root==null||isFinishing()||recoveryPanel!=null)return;
  // Explicit recovery UI rather than leaving the user on a blank brown surface.
  LinearLayout panel=new LinearLayout(this);
  panel.setOrientation(LinearLayout.VERTICAL);
  panel.setPadding(36,40,36,40);
  panel.setBackgroundColor(Color.rgb(249,236,209));
  TextView label=new TextView(this);
  label.setText("WORDVILLE\n"+message+"\n학습 기록을 삭제하지 않고 다시 시작할 수 있습니다.");
  label.setTextColor(Color.rgb(83,55,34));label.setTextSize(17f);
  Button retry=new Button(this);retry.setText("마을 다시 열기");
  retry.setOnClickListener(v->{
   root.removeView(panel);
   recoveryPanel=null;
   closeWebView();
   recoveryAttempted=false;
   createWebView();
  });
  panel.addView(label);
  panel.addView(retry);
  recoveryPanel=panel;
  root.addView(panel,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
    ViewGroup.LayoutParams.WRAP_CONTENT));
 }

 @Override protected void onResume(){
  super.onResume();
  foreground=true;
  if(recoveryPanel!=null)return;
  if(web==null){
   recoveryAttempted=true;
   createWebView();
  }else{
   web.onResume();
   // Wake the WebView renderer and request a fresh compositor frame without
   // clearing the user's local storage or current word-study position.
   web.resumeTimers();
   web.setVisibility(View.VISIBLE);
   web.requestLayout();
   web.postInvalidateOnAnimation();
   watchScreen(pageReady?RESUME_TIMEOUT_MS:STARTUP_TIMEOUT_MS);
  }
 }
 @Override protected void onPause(){
  foreground=false;
  if(pronunciation!=null)pronunciation.stop();
  cancelScreenCheck();
  if(web!=null)web.onPause();
  super.onPause();
 }
 // Some Android/Samsung photo pickers provide a multi-selection only as
 // ClipData; read that explicitly before falling back to WebView's parser.
 private Uri[] selectedImageUris(int result,Intent data){
  if(result!=Activity.RESULT_OK||data==null)return null;
  ArrayList<Uri> images=new ArrayList<>();
  ClipData clips=data.getClipData();
  if(clips!=null){
   for(int i=0;i<clips.getItemCount();i++){
    Uri uri=clips.getItemAt(i).getUri();
    if(uri!=null&&"content".equals(uri.getScheme())&&!images.contains(uri))images.add(uri);
   }
  }
  Uri single=data.getData();
  if(single!=null&&"content".equals(single.getScheme())&&!images.contains(single))images.add(single);
  if(images.isEmpty()){
   Uri[] parsed=WebChromeClient.FileChooserParams.parseResult(result,data);
   if(parsed!=null)for(Uri uri:parsed){
    if(uri!=null&&"content".equals(uri.getScheme())&&!images.contains(uri))images.add(uri);
   }
  }
  return images.isEmpty()?null:images.toArray(new Uri[0]);
 }
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==REQUEST_PICK_PDF){
   if(result==Activity.RESULT_OK&&data!=null&&data.getData()!=null&&"content".equals(data.getData().getScheme())){
    if(pdfAuditor!=null)pdfAuditor.openPdf(data.getData());
   }else{
    sendPdfAuditEvent("onPdfSelected","{\"error\":\"PDF 선택이 취소되었습니다.\"}");
   }
   return;
  }
  if(request==100&&chooser!=null){
   ValueCallback<Uri[]> pending=chooser;
   chooser=null;
   pending.onReceiveValue(selectedImageUris(result,data));
   if(result==Activity.RESULT_OK&&data!=null&&web!=null){
    // A completed pick without a usable Uri should not silently appear as a
    // cancelled upload in the Wordville word-card dialog.
    Uri[] selected=selectedImageUris(result,data);
    if(selected==null){
     web.evaluateJavascript("(function(){var e=document.getElementById('detail-status');if(e)e.textContent='선택한 사진을 앱으로 전달받지 못했습니다. 사진을 다시 선택해 주세요.';})()",null);
    }
   }
  }
 }
 @Override protected void onDestroy(){
  if(pronunciation!=null)pronunciation.close();
  if(pdfAuditor!=null)pdfAuditor.close();
  for(Translator translator:wordTranslators.values())translator.close();
  wordTranslators.clear();
  closeWebView();
  recoveryPanel=null;
  super.onDestroy();
 }
}
