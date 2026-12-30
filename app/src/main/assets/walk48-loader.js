/* Wordville 48x48 character walk playback.
 * Asset layout: 8 rows (directions) x 8 frames (contact/down/passing/up per support foot).
 * Approved hand-drawn front/side/back cycles live in walk48-v2/. Diagonal
 * rows currently reuse the matching side-view cycle until separately painted.
 * The original generated walk48/ sheets remain available for comparison.
 */
(function(root){'use strict';
const W=root.WordvilleWalk;if(!W)return;
const residentIds=['alex','elliott','harvey','sam','sebastian','shane','haley','leah','maru','penny','abigail','emily'];
const labels=['알렉스','엘리엇','하비','샘','세바스찬','셰인','헤일리','레아','마루','페니','애비게일','에밀리'];
const guestIds=(root.VillageModel?.people||[]).filter(p=>!residentIds.includes(p.id)).map(p=>p.id);
const guestOrder=new Map(guestIds.map((id,index)=>[id,index]));
const guestSheets={};
const chiikawaIds=['chiikawa','hachiware','usagi','rakko','kurimanju'];
const chiikawaActions=['walk','idle','talk','sit','write'];
const chiikawaSheetsById={};
for(const id of chiikawaIds){
 chiikawaSheetsById[id]={};
 for(const action of chiikawaActions){
  const image=new Image();image.decoding='async';image.src='guest-residents/'+id+'/'+action+'.png';
  chiikawaSheetsById[id][action]=image;
 }
}
const chiikawaSheets=chiikawaSheetsById.chiikawa;
if(guestIds.length){
 for(const kind of ['walk','idle']){
  const image=new Image();
  image.decoding='async';
  image.src='guest-residents/'+kind+'.png';
  guestSheets[kind]=image;
 }
}
const previewPeople=[...residentIds.map((id,i)=>({id,name:labels[i]})),
 ...guestIds.map(id=>root.VillageModel.people.find(p=>p.id===id))];
const directions=['down','down-right','right','up-right','up','up-left','left','down-left'];
const cell=48,anchorY=43,frames=8,stepDistance=2.25,fps=8;
const phases=['contact-left','down-left','passing-left','up-left','contact-right','down-right','passing-right','up-right'];
const sheets={}, idleSheets={};
const idlePhases=['neutral','neutral','neutral','neutral'];
const idleFrameCount=4,idleFrameDurationMs=400;
for(const id of residentIds){
 const im=new Image();im.decoding='async';im.src='walk48-v2/'+id+'.png';sheets[id]=im;
 const idle=new Image();idle.decoding='async';idle.src='idle48/'+id+'.png';idleSheets[id]=idle;
}
const existingPaint=W.paint;
function ready(im){return Boolean(im?.complete&&im.naturalWidth===384&&im.naturalHeight===384);}
function idleReady(im){return Boolean(im?.complete&&im.naturalWidth===192&&im.naturalHeight===384);}
function idleFrameFor(ms,id='alex'){
 // Idle is one fixed neutral pose: no breathing/sway/side-to-side wobble.
 return 0;
}
function getFrame(p,moving,ms){
 if(!moving)return 0;
 // Sync gait to actual distance; blocked actors do not slide in place.
 const traveled=p?.walkDistance;
 if(Number.isFinite(traveled))return Math.floor((Math.max(0,traveled)+1e-6)/stepDistance)%frames;
 const time=Number.isFinite(ms)?ms:(typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now());
 return Math.floor((Math.max(0,time)+1e-6)/125)%frames;
}
function sourceCell(id,direction,frame,idle=false){
 const guest=guestOrder.get(id), row=directions.indexOf(direction);
 const sheet=idle?idleSheets[id]:sheets[id];
 const frameLimit=idle?idleFrameCount:frames;
 if((guest===undefined&&!sheet)||row<0||!Number.isInteger(frame)||frame<0||frame>=frameLimit)return null;
 return {
  x:guest!==undefined&&idle?0:frame*cell,
  y:((guest??0)*directions.length+row)*cell,
  width:cell,height:cell,anchorX:24,anchorY
 };
}
const getCell=(id,direction,frame)=>sourceCell(id,direction,frame);
const getIdleCell=(id,direction,frame)=>sourceCell(id,direction,frame,true);
function loadedSheet(id,walking){
 if(guestOrder.has(id)){
  const image=guestSheets[walking?'walk':'idle'];
  return image.complete&&image.naturalWidth===(walking?frames*cell:cell)
   &&image.naturalHeight===guestIds.length*directions.length*cell?image:null;
 }
 const image=walking?sheets[id]:idleSheets[id];
 return (walking?ready(image):idleReady(image))?image:null;
}
function chiikawaReady(id,action){
 const targetId=action===undefined?'chiikawa':id;
 const targetAction=action===undefined?id:action;
 const image=chiikawaSheetsById[targetId]?.[targetAction];
 return Boolean(image?.complete&&image.naturalWidth===frames*cell&&image.naturalHeight===3*cell);
}
function paintChiikawa(c,p,x,y,o,walking){
 const id=p?.id||p;
 const action=walking?'walk':(chiikawaActions.includes(o.action)&&o.action!=='walk'?o.action:'idle');
 if(!chiikawaReady(id,action))return false;
 const direction=directionForSprite(p,walking);
 const row=['down','down-right','down-left'].includes(direction)?0:
  ['up','up-right','up-left'].includes(direction)?2:1;
 const mirrored=['left'].includes(direction);
 const time=Number.isFinite(o.timestampMs)?o.timestampMs:(typeof performance!=='undefined'?performance.now():Date.now());
 const duration=action==='idle'?200:(action==='write'?140:(action==='talk'?130:160));
 const phase=walking
  ?(Number.isInteger(o.phase)?((o.phase%frames)+frames)%frames:getFrame(p,true,time))
  :(Number.isInteger(o.idlePhase)?((o.idlePhase%frames)+frames)%frames:Math.floor(Math.max(0,time)/duration)%frames);
 const width=Math.round(o.width||48),height=Math.round(o.height||48);
 c.save();c.imageSmoothingEnabled=false;
 c.fillStyle='#26343838';c.beginPath();c.ellipse(Math.round(x),Math.round(y+1),Math.round(width*.21),2,0,0,Math.PI*2);c.fill();
 if(mirrored){c.translate(Math.round(x)*2,0);c.scale(-1,1);}
 c.drawImage(chiikawaSheetsById[id][action],phase*cell,row*cell,cell,cell,
  Math.round(x-width/2),Math.round(y-anchorY*height/cell),width,height);
 c.restore();return true;
}
function directionForSprite(p,walking=false){
 const move=p?.movementDirection;
 if(walking&&directions.includes(move))return move;
 const facing=p?.direction||p?.facing;
 return directions.includes(facing)?facing:(p?.heading<0?'left':'right');
}
function paint(c,p,x,y,o={}){
 const id=p?.id||p,walking=o.walking===true;
 if(chiikawaIds.includes(id)&&paintChiikawa(c,p,x,y,o,walking))return true;
 const img=loadedSheet(id,walking);
 // Neutral reference-frame fallback: never show a walking contact pose at rest.
 if(!img)return guestOrder.has(id)?(walking&&paint(c,p,x,y,{...o,walking:false})):existingPaint(c,p,x,y,o);
 // A walking actor has exactly ONE direction for face, torso and feet.
 // The model records movementDirection from the same physical movement vector.
 const direction=directionForSprite(p,walking);
 const k=walking
  ?(Number.isInteger(o.phase)?((o.phase%frames)+frames)%frames:getFrame(p,true,o.timestampMs))
  :(Number.isInteger(o.idlePhase)?((o.idlePhase%idleFrameCount)+idleFrameCount)%idleFrameCount:idleFrameFor(o.timestampMs,id));
 const source=walking?getCell(id,direction,k):getIdleCell(id,direction,k);
 const width=Math.round(o.width||48),height=Math.round(o.height||48);
 c.save();c.imageSmoothingEnabled=false;
 c.fillStyle='#26343838';c.beginPath();c.ellipse(Math.round(x),Math.round(y+1),Math.round(width*.21),2,0,0,Math.PI*2);c.fill();
 c.drawImage(img,source.x,source.y,cell,cell,Math.round(x-width/2),Math.round(y-anchorY*height/cell),width,height);
 c.restore();return true;
}
function directionFromDelta(dx,dy){
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||(!dx&&!dy))return 'down';
 // Canvas screen coordinates: positive y means downward travel.
 const degrees=(Math.atan2(dx,dy)*180/Math.PI+360)%360;
 return directions[Math.round(degrees/45)%8];
}
Object.assign(W,{paint,frameFor:getFrame,frameSize:{width:48,height:48},anchorY,groundY:anchorY,frameCount:frames,stepDistance,fps,walk48Sheets:sheets,walk48Directions:directions,walk48Cell:getCell,walk48Phases:phases,idle48Sheets:idleSheets,idle48Cell:getIdleCell,idle48Frame:idleFrameFor,idle48Phases:idlePhases,idle48FrameCount:idleFrameCount,directionForSprite,directionFromDelta});
root.WordvilleWalk48={ids:residentIds,labels,directions,sheets,idleSheets,getFrame,getCell,getIdleCell,idleFrameFor,directionForSprite,directionFromDelta,paint,frameSize:{width:48,height:48},guestIds,guestSheets,anchorY,fps};
root.WordvilleChiikawa={ids:chiikawaIds,has:id=>chiikawaIds.includes(id),actions:chiikawaActions,sheets:chiikawaSheets,sheetsById:chiikawaSheetsById,ready:chiikawaReady};
function installPreview(){
 const zones=document.querySelector('.village-controls')||document.querySelector('.wv-map-zones');if(!zones)return;
 const old=document.getElementById('wv-walk-preview');if(old)old.remove();
 const panel=document.createElement('details');panel.id='wv-walk-preview';panel.hidden=true;
 panel.style.cssText='margin:12px 0;padding:12px;border:2px solid #957c5b;border-radius:12px;background:#f7eed9;color:#45382e';
 const title=document.createElement('summary');title.textContent='주민 보행 검사 · 얼굴·발 동일 방향 · 8자 걸음 제거';title.style.cssText='font-weight:700;cursor:pointer';
 const inputs=document.createElement('div');inputs.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:10px 0';
 const person=document.createElement('select');person.setAttribute('aria-label','주민 선택');
 previewPeople.forEach(({id,name})=>{const opt=document.createElement('option');opt.value=id;opt.textContent=name;person.add(opt);});
 const facing=document.createElement('select');facing.setAttribute('aria-label','8방향 선택');
 directions.forEach((id)=>{const opt=document.createElement('option');opt.value=id;opt.textContent=id;facing.add(opt);});facing.value='right';
 const motion=document.createElement('select');motion.setAttribute('aria-label','움직임 상태');
 [['walk','걷기 · 8방향×8프레임'],['idle','서 있기 · 알렉스 8프레임'],['talk','알렉스 대화 · 8프레임'],['sit','알렉스 앉기 · 8프레임']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;motion.add(option);});
 inputs.append(person,facing,motion);
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=168;canvas.style.cssText='width:256px;max-width:100%;height:auto;image-rendering:pixelated;background:#dce9db;border-radius:8px';
 const caption=document.createElement('p');caption.style.cssText='font-size:12px;margin:6px 0 0';
 const galleryButton=document.createElement('button');galleryButton.type='button';galleryButton.textContent='모든 주민 한꺼번에 보기';
 galleryButton.style.cssText='margin:10px 0;padding:6px 10px;border:1px solid #85694a;border-radius:8px;background:#f0dbb6;color:#46372a';
 const gallery=document.createElement('canvas');gallery.width=320;gallery.height=Math.ceil(previewPeople.length/4)*96;gallery.hidden=true;
 gallery.setAttribute('aria-label','모든 주민 걷기 프레임 비교');gallery.style.cssText='max-width:100%;height:auto;image-rendering:pixelated;border-radius:8px;background:#e1ead7';
 galleryButton.addEventListener('click',()=>{gallery.hidden=!gallery.hidden;galleryButton.textContent=gallery.hidden?'모든 주민 한꺼번에 보기':'주민 비교 닫기';});
 panel.append(title,inputs,canvas,caption,galleryButton,gallery);zones.after(panel);
 const c=canvas.getContext('2d');if(!c)return;
 function animate(ms){
  if(!panel.isConnected)return;
  if(panel.open&&!document.hidden){
   c.imageSmoothingEnabled=false;c.fillStyle='#dce9db';c.fillRect(0,0,256,168);
   c.fillStyle='#98aF92';c.fillRect(0,143,256,25);
   const moving=motion.value==='walk',id=person.value;
   const action=(motion.value==='talk'||motion.value==='sit')?motion.value:(moving?'walk':'idle');
   const isChiikawaSet=chiikawaIds.includes(id);
   const beat=moving?Math.floor(ms/125)%frames:
    isChiikawaSet?Math.floor(ms/(action==='idle'?200:(action==='talk'?130:160)))%frames:0;
   if(loadedSheet(id,moving)||root.WordvilleChiikawa?.has?.(id)||root.WordvilleResidents128?.has?.(id)){
    W.paint(c,{id,direction:facing.value,walkDistance:beat*stepDistance},128,142,{width:96,height:96,walking:moving,action,phase:beat,idlePhase:beat});
    caption.textContent='PNG 시트에서 재생 · '+(moving?phases[beat]:(isChiikawaSet?action:idlePhases[beat]))+' · '+(beat+1)+'/'+(moving||isChiikawaSet?frames:idleFrameCount)+' · '+(moving?'8 FPS':'2.5 FPS');
   }else caption.textContent='스프라이트시트 불러오는 중. 자산 누락 시 APK 빌드 결과를 확인하세요.';
   if(!gallery.hidden){
    const g=gallery.getContext('2d');
    if(g){g.imageSmoothingEnabled=false;g.fillStyle='#e1ead7';g.fillRect(0,0,gallery.width,gallery.height);
      for(let i=0;i<previewPeople.length;i++){
       const gx=i%4*80+40,gy=Math.floor(i/4)*96+64;
       W.paint(g,{id:previewPeople[i].id,direction:facing.value,walkDistance:beat*stepDistance},gx,gy,{width:48,height:48,walking:moving,action,phase:beat,idlePhase:beat});
       g.textAlign='center';g.font='12px UwU,Moneygraphy,sans-serif';g.fillStyle='#47392f';
       g.fillText(root.WordvilleI18n?.translate(previewPeople[i].name)||previewPeople[i].name,gx,Math.floor(i/4)*96+85,76);
      }
    }
   }
  }
  root.requestAnimationFrame(animate);
 }
 root.requestAnimationFrame(animate);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installPreview,{once:true});
 else installPreview();
}
})(globalThis);
