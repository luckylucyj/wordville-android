/* A real local HTTP server for browser tests: it serves the app's own files and
 * answers the cloud client's calls from memory. Unlike page.route (which turns
 * the browser cache off), responses go through the browser's normal HTTP cache,
 * so caching bugs show up here. It never contacts the live project.
 */
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const ASSETS=path.join(__dirname,'..','..','app','src','main','assets');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.mp3':'audio/mpeg','.woff2':'font/woff2'};
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');

function session(id,email){
 const year=365*24*3600,now=Math.floor(Date.now()/1000);
 const access_token=[encode({alg:'HS256',typ:'JWT'}),encode({sub:id,role:'authenticated',aud:'authenticated',email,iat:now,exp:now+year}),'test-signature'].join('.');
 return JSON.stringify({access_token,token_type:'bearer',expires_in:year,expires_at:now+year,refresh_token:'test-refresh-token',
  user:{id,aud:'authenticated',role:'authenticated',email,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}});
}
function caller(request){
 try{return JSON.parse(Buffer.from((request.headers.authorization||'').split('.')[1]||'','base64url').toString()).sub||null;}catch{return null;}
}
// supabase-js uploads files as multipart form data together with cacheControl.
function multipart(body,contentType){
 const boundary=/boundary=(.+)$/.exec(contentType||'');
 if(!boundary)return {file:body,type:contentType||'application/octet-stream',cacheControl:'3600'};
 const mark=Buffer.from('--'+boundary[1]),result={file:Buffer.alloc(0),type:'application/octet-stream',cacheControl:'3600'};
 for(let at=body.indexOf(mark);at>=0;){
  const next=body.indexOf(mark,at+mark.length);
  if(next<0)break;
  const part=body.subarray(at+mark.length+2,next-2),split=part.indexOf('\r\n\r\n');
  if(split>=0){
   const head=part.subarray(0,split).toString('latin1'),value=part.subarray(split+4);
   const type=/content-type:\s*([^\r\n]+)/i.exec(head);
   if(/name="cacheControl"/i.test(head))result.cacheControl=value.toString();
   else if(type){result.file=value;result.type=type[1].trim();}
  }
  at=next;
 }
 return result;
}

/* The shared photo list and records with the rules of server/shared-images.sql. */
function sharedData(){
 const data={photos:[],version:0,doc:null,saves:0,conflicts:0,ready:true,log:[]};
 data.rest=({request,url,body,user,table,json})=>{
  if(!data.ready)return undefined;
  const input=body.length?JSON.parse(body.toString()):null,savedAt=new Date().toISOString();
  if(table==='rpc/wordville_records_load')return json(200,{version:data.version,saved_at:savedAt,doc:data.version===input.known_version?null:data.doc});
  if(table==='rpc/wordville_records_save'){
   if(input.expected_version!==data.version){data.conflicts++;return json(200,{saved:false,version:data.version,saved_at:savedAt,doc:data.doc});}
   // Which parts each save changed, for readable failures.
   data.log.push(Object.keys(input.new_doc).flatMap(part=>part==='learning'?Object.keys(input.new_doc.learning).filter(k=>input.new_doc.learning[k]!==data.doc?.learning?.[k]):JSON.stringify(input.new_doc[part])===JSON.stringify(data.doc?.[part])?[]:[part]));
   data.doc=input.new_doc;data.version++;data.saves++;
   return json(200,{saved:true,version:data.version,saved_at:savedAt});
  }
  if(table!=='wordville_shared_photos')return undefined;
  if(request.method==='GET')return json(200,data.photos);
  if(request.method==='POST'){
   const row=[].concat(input)[0];
   if(row.checksum&&data.photos.some(x=>x.word_id===row.word_id&&x.checksum===row.checksum))return json(409,{code:'23505',message:'duplicate key value violates unique constraint'});
   data.photos.push({...row,created_by:user,deleted_at:null});return json(201,[row]);
  }
  if(request.method==='PATCH'){
   if(Object.keys(input).join()!=='deleted_at')return json(403,{code:'42501',message:'permission denied'});
   const row=data.photos.find(x=>'eq.'+x.id===url.searchParams.get('id'));
   return json(200,row?[Object.assign(row,input)]:[]);
  }
  return json(403,{code:'42501',message:'permission denied'});
 };
 return data;
}

/* state.interrupt({method,key}) returning true drops the connection, like a lost signal.
 * options.rest(context) may answer /rest/v1 calls; return undefined for 404. */
async function start(options={}){
 const files=new Map(),log=[];
 const state={files,log,down:false,refuseUploads:''};
 const server=http.createServer(async(request,response)=>{
  const url=new URL(request.url,'http://127.0.0.1');
  const chunks=[];for await(const chunk of request)chunks.push(chunk);
  const body=Buffer.concat(chunks);
  const send=(status,headers,content)=>{response.writeHead(status,headers);response.end(content);};
  const json=(status,value,headers={})=>send(status,{'content-type':'application/json','cache-control':'no-store',...headers},JSON.stringify(value));
  if(/^\/(storage|rest|auth|realtime)\/v1\//.test(url.pathname)){
   log.push({method:request.method,path:url.pathname});
   if(state.down)return response.destroy();
   const user=caller(request);
   if(url.pathname.startsWith('/rest/v1/')){
    const answer=await options.rest?.({state,request,url,body,user,table:url.pathname.slice(9),json});
    return answer===undefined&&!response.writableEnded?json(404,{code:'PGRST205',message:'missing table'}):undefined;
   }
   const listing=/^\/storage\/v1\/object\/list\/([^/]+)$/.exec(url.pathname);
   if(listing){
    const {prefix='',limit=100,offset=0}=JSON.parse(body.toString()||'{}'),folder=listing[1]+'/'+prefix+'/';
    if(!user||!prefix.startsWith(user))return json(200,[]);
    const names=[...files.keys()].filter(key=>key.startsWith(folder)&&!key.slice(folder.length).includes('/')).sort().slice(offset,offset+limit);
    return json(200,names.map(key=>({name:key.slice(folder.length),id:key,created_at:files.get(key).at,updated_at:files.get(key).at,metadata:{size:files.get(key).body.length}})));
   }
   const object=/^\/storage\/v1\/object\/([^/]+)(?:\/(.+))?$/.exec(url.pathname);
   if(object){
    const bucket=object[1],name=decodeURIComponent(object[2]||''),key=bucket+'/'+name;
    const shared=bucket==='wordville-shared';
    if(state.interrupt?.({method:request.method,key}))return response.destroy();
    const allowed=shared||(!!user&&name.startsWith(user+'/'));
    if(request.method==='GET'){
     const file=files.get(key);
     if(!file||!allowed)return json(400,{statusCode:'404',error:'not_found',message:'Object not found'});
     return send(200,{'content-type':file.type,'cache-control':'max-age='+file.cacheControl,etag:file.etag},file.body);
    }
    if(request.method==='POST'||request.method==='PUT'){
     if(!allowed||user&&state.refuseUploads===user)return json(400,{statusCode:'403',error:'Unauthorized',message:'new row violates row-level security policy'});
     if(files.has(key)&&(shared||request.headers['x-upsert']!=='true'))return json(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'});
     const upload=multipart(body,request.headers['content-type']);
     files.set(key,{body:upload.file,type:upload.type,cacheControl:upload.cacheControl,etag:'"'+Math.random().toString(36).slice(2)+'"',at:new Date().toISOString()});
     return json(200,{Key:key,Id:key});
    }
    if(request.method==='DELETE'){
     const names=JSON.parse(body.toString()||'{}').prefixes||[];
     const removed=names.filter(item=>!shared&&!!user&&item.startsWith(user+'/'));
     for(const item of removed)files.delete(bucket+'/'+item);
     return json(200,removed.map(item=>({name:item})));
    }
   }
   return json(404,{message:'not found'});
  }
  const file=path.join(ASSETS,decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(ASSETS)||!fs.existsSync(file)||!fs.statSync(file).isFile())return send(404,{},'');
  let content=fs.readFileSync(file);
  if(url.pathname==='/cloud-config.js')content=content.toString().replace(/https:\/\/[a-z0-9]+\.supabase\.co/,origin);
  send(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'},content);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 return {...state,state,origin,authKey:'sb-127-auth-token',close:()=>new Promise(resolve=>{server.closeAllConnections?.();server.close(resolve);})};
}

/* A browser context that behaves like one device. */
async function device(browser,cloud,{user='',viewport={width:390,height:844},errors=[],stored=null}={}){
 const context=await browser.newContext({viewport});
 if(user)await context.addInitScript(([key,value])=>{if(!localStorage.getItem(key)&&!localStorage.getItem('test.signed-out'))localStorage.setItem(key,value);},[cloud.authKey,session(user,'someone@wordville.test')]);
 // What the app had stored on this device before it was opened.
 if(stored)await context.addInitScript(values=>{if(localStorage.getItem('test.prepared'))return;localStorage.setItem('test.prepared','1');for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);},stored);
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>dialog.accept());
 await page.goto(cloud.origin);
 await loaded(page);
 return page;
}
// The app creates its stores while starting. A test that opens one before that
// would leave an empty database behind.
const STORES=['wordville-memory','wordville-memory-album-v1','wordville-thought-notes-v1','wordville-record-sync-v1'];
const loaded=async page=>{
 await page.waitForFunction(()=>globalThis.WordvilleRecordSync&&globalThis.WordvilleStudy&&words.length>0&&db&&!globalThis.WordvilleRestoring,null,{timeout:45000});
 await until(page,async names=>{const made=(await indexedDB.databases()).map(item=>item.name);return names.every(name=>made.includes(name));},STORES,'the stores of the app');
};
/* Leave the app and come back, as when switching apps on a phone. */
async function away(page){
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
}
async function back(page){
 // As if some minutes had passed: the limit of three reloads in two minutes starts anew.
 await page.evaluate(()=>{sessionStorage.removeItem('wordville.sync.reloads');delete document.hidden;delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
}
/* Survives the reload that follows when another device's records are taken over. */
async function until(page,check,argument,label=''){
 const end=Date.now()+30000;let last;
 while(Date.now()<end){
  try{last=await page.evaluate(check,argument);if(last)return last;}catch(error){last=error.message;}
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 throw new Error('timed out: '+(label||check)+' · last: '+last);
}
module.exports={start,session,sharedData,device,loaded,away,back,until};
