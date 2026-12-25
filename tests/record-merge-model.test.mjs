import test from 'node:test';
import assert from 'node:assert/strict';
await import('../app/src/main/assets/record-merge-model.js');
const M=globalThis.WordvilleRecordMerge;
const DAY=86400000,NOW=Date.UTC(2026,11,25,3);
const LEARN='wordville.rebuilt.v1',SENT='wordville.sentences.v1',SOLO='wordville.solo-learning.v1';
const learn=(xp,coins=0,reviews={},concepts=[])=>JSON.stringify({version:1,xp,coins,reviews,concepts});
const doc=(learning={},extra={})=>({learning,entries:[],events:[],...extra});
const merged=(base,local,remote)=>M.merge(base,local,remote,NOW);
const value=(result,key)=>JSON.parse(result.learning[key]);
const answered=(at,correct,streak,attempts)=>({attempts,streak,correct,due:at+(correct?[1,3,7,14,30][streak-1]*DAY:600000)});
const note=(key,extra)=>({key,wordId:'w',day:1,status:'N',hasStatus:false,legacyStatus:'',statusChangedAt:'',checks:[false],notes:'',summary:'',dictionaryNotes:'',updatedAt:'',...extra});

test('XP earned on two devices is added up exactly once',()=>{
 const base=doc({[LEARN]:learn(100,20)});
 const result=merged(base,doc({[LEARN]:learn(130,29)}),doc({[LEARN]:learn(150,15)}));
 assert.equal(value(result,LEARN).xp,180);
 assert.equal(value(result,LEARN).coins,24,'coins spent on one device stay spent');
 // Merging the outcome again changes nothing.
 assert.equal(value(merged(result,result,result),LEARN).xp,180);
 assert.equal(M.difference(result,merged(result,result,result)),'none');
});

test('a device joining for the first time does not double the totals',()=>{
 const result=merged(null,doc({[LEARN]:learn(120,10)}),doc({[LEARN]:learn(200,4)}));
 assert.equal(value(result,LEARN).xp,200);
 assert.equal(value(result,LEARN).coins,10);
});

test('devices that were unused at the last sync add up, unless the totals are counted elsewhere',()=>{
 const base=doc({}),a=doc({[LEARN]:learn(20,2)}),b=doc({[LEARN]:learn(30,3)});
 assert.equal(value(merged(base,a,b),LEARN).xp,50);
 assert.equal(value(merged({...base,counters:false},a,b),LEARN).xp,30);
 const first=at=>answered(at,true,1,1);
 const both=merged(doc({[LEARN]:learn(5)}),doc({[LEARN]:learn(9,0,{w:first(NOW-DAY)})}),doc({[LEARN]:learn(9,0,{w:first(NOW)})}));
 assert.equal(value(both,LEARN).reviews.w.attempts,2);
});

test('equal totals from different gains are still added up',()=>{
 const base=doc({[LEARN]:learn(0)});
 assert.equal(value(merged(base,doc({[LEARN]:learn(30)}),doc({[LEARN]:learn(30)})),LEARN).xp,60);
 assert.equal(value(merged(null,doc({[LEARN]:learn(30)}),doc({[LEARN]:learn(30)})),LEARN).xp,30);
});

test('XP never goes down, while coins can be spent',()=>{
 const base=doc({[LEARN]:learn(65,20)});
 const result=merged(base,doc({[LEARN]:learn(65,20)}),doc({[LEARN]:learn(60,12)}));
 assert.deepEqual([value(result,LEARN).xp,value(result,LEARN).coins],[65,12]);
});

test('pushing without applying keeps later progress correct',()=>{
 // Device A (15 XP, base 10) meets a server at 30: the server becomes 35, A still shows 15.
 const first=merged(doc({[LEARN]:learn(10)}),doc({[LEARN]:learn(15)}),doc({[LEARN]:learn(30)}));
 assert.equal(value(first,LEARN).xp,35);
 // A keeps playing to 17. Its base is now its own 15.
 const second=merged(doc({[LEARN]:learn(15)}),doc({[LEARN]:learn(17)}),first);
 assert.equal(value(second,LEARN).xp,37);
});

test('reviews of different words are kept, and the same word keeps the latest answer',()=>{
 const older=answered(NOW-5*DAY,true,2,4),newer=answered(NOW-DAY,false,0,3);
 const result=merged(null,doc({[LEARN]:learn(1,0,{a:older,only:older})}),doc({[LEARN]:learn(1,0,{a:newer,other:newer})}));
 const {reviews}=value(result,LEARN);
 assert.deepEqual(Object.keys(reviews).sort(),['a','only','other']);
 assert.equal(reviews.a.correct,false,'the later answer wins even though it is due sooner');
 assert.equal(M.reviewedAt(older),NOW-5*DAY);
});

test('concepts from both devices are kept',()=>{
 const c=key=>({key,a:key[0],b:key[2],name:key});
 const result=merged(null,doc({[LEARN]:learn(1,0,{},[c('a|b')])}),doc({[LEARN]:learn(1,0,{},[c('a|b'),c('c|d')])}));
 assert.deepEqual(value(result,LEARN).concepts.map(x=>x.key),['a|b','c|d']);
});

test('damaged or missing records never replace good ones',()=>{
 assert.equal(value(merged(null,doc({[LEARN]:'{broken'}),doc({[LEARN]:learn(50)})),LEARN).xp,50);
 assert.equal(value(merged(null,doc({[LEARN]:learn(50)}),doc({[LEARN]:'{"version":9}'})),LEARN).xp,50);
 const base=doc({[LEARN]:learn(50)});
 assert.equal(value(merged(base,doc({[LEARN]:learn(50)}),doc({})),LEARN).xp,50);
 assert.equal(value(merged(base,doc({[LEARN]:''}),doc({[LEARN]:learn(50)})),LEARN).xp,50);
});

test('a deleted sentence stays deleted, unless it was edited afterwards',()=>{
 const s=(id,updatedAt)=>({id,text:id,createdAt:'2026-12-01T00:00:00.000Z',updatedAt,correction:null});
 const old='2026-12-01T00:00:00.000Z';
 const all=JSON.stringify([s('a',old),s('b',old)]),onlyB=JSON.stringify([s('b',old)]);
 const removed=merged(doc({[SENT]:all}),doc({[SENT]:onlyB}),doc({[SENT]:all}));
 assert.deepEqual(value(removed,SENT).map(x=>x.id),['b']);
 // A third device that still has the sentence learns about the deletion.
 assert.deepEqual(value(merged(doc({[SENT]:all}),doc({[SENT]:all}),removed),SENT).map(x=>x.id),['b']);
 // A device that never synchronised before does not bring it back either.
 assert.deepEqual(value(merged(null,doc({[SENT]:all}),removed),SENT).map(x=>x.id),['b']);
 const edited=JSON.stringify([s('a',new Date(NOW+DAY).toISOString()),s('b',old)]);
 assert.deepEqual(value(merged(doc({[SENT]:all}),doc({[SENT]:edited}),removed),SENT).map(x=>x.id).sort(),['a','b']);
});

test('a device whose storage was cleared does not delete everything elsewhere',()=>{
 const s=id=>({id,text:id,createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z'});
 const all=JSON.stringify([s('a'),s('b'),s('c')]);
 const result=merged(doc({[SENT]:all},{photoIds:['p1','p2']}),doc({[SENT]:'[]'},{photoIds:[]}),doc({[SENT]:all}));
 assert.equal(value(result,SENT).length,3);
 assert.deepEqual(result.deleted.photos,{});
});

test('photo deletions are passed on by id',()=>{
 const result=merged(doc({},{photoIds:['p1','p2']}),doc({},{photoIds:['p2']}),doc({},{deleted:{photos:{p9:'2026-12-01T00:00:00.000Z'}}}));
 assert.deepEqual(Object.keys(result.deleted.photos).sort(),['p1','p9']);
});

test('notes: different notes are kept, and edits to different fields of one note both survive',()=>{
 const base=note('k',{notes:'처음',summary:'처음 요약',updatedAt:'2026-12-01T00:00:00.000Z'});
 const local={...base,notes:'기기1에서 고침',updatedAt:'2026-12-02T00:00:00.000Z'};
 const remote={...base,summary:'기기2에서 고침',updatedAt:'2026-12-03T00:00:00.000Z'};
 const result=merged(doc({},{entries:[base]}),doc({},{entries:[local,note('only-local',{notes:'가'})]}),doc({},{entries:[remote,note('only-remote',{notes:'나'})]}));
 const item=result.entries.find(x=>x.key==='k');
 assert.equal(item.notes,'기기1에서 고침');
 assert.equal(item.summary,'기기2에서 고침');
 assert.deepEqual(result.entries.map(x=>x.key),['k','only-local','only-remote']);
});

test('notes: the latest status wins and written text beats an empty field',()=>{
 const local=note('k',{notes:'써 둔 내용',status:'R',hasStatus:true,statusChangedAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z'});
 const remote=note('k',{status:'✓',hasStatus:true,statusChangedAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'});
 const [item]=merged(null,doc({},{entries:[local]}),doc({},{entries:[remote]})).entries;
 assert.equal(item.notes,'써 둔 내용');
 assert.equal(item.status,'✓');
});

test('status history is combined without duplicates even though ids differ per device',()=>{
 const e=(id,to,at)=>({id,key:'k',wordId:'w',day:1,from:null,to,kind:'change',reason:'',occurredAt:at,recordedAt:at});
 const shared=e(1,'R','2026-12-01T00:00:00.000Z');
 const local=doc({},{events:[shared,e(2,'F','2026-12-02T00:00:00.000Z')]});
 const remote=doc({},{events:[{...shared,id:7},e(2,'✓','2026-12-03T00:00:00.000Z')]});
 const result=merged(null,local,remote);
 assert.deepEqual(result.events.map(x=>x.to),['R','F','✓']);
 assert.ok(result.events.every(x=>!('id' in x)));
 assert.deepEqual(M.missingEvents(local.events,result.events).map(x=>x.to),['✓']);
});

test('solo games: furniture from both devices, totals added once, newest day kept',()=>{
 const solo=extra=>JSON.stringify({version:1,stats:{fish:{plays:10,correct:5,best:3}},mistakes:{},learned:['a'],frames:[],owned:['rug'],placed:['rug'],slots:{},wallpapers:['cream'],theme:'cream',date:'2026-12-24',dailyCorrect:2,dailyBonus:false,earned:10,...extra});
 const result=value(merged(doc({[SOLO]:solo()}),
  doc({[SOLO]:solo({stats:{fish:{plays:13,correct:7,best:4}},owned:['rug','lamp'],placed:[],earned:16})}),
  doc({[SOLO]:solo({stats:{fish:{plays:11,correct:6,best:9}},owned:['rug','bed'],placed:['rug','bed'],date:'2026-12-25',dailyCorrect:1,learned:['a','b'],earned:12})})),SOLO);
 assert.deepEqual(result.stats.fish,{plays:14,correct:8,best:9});
 assert.deepEqual(result.owned,['rug','lamp','bed']);
 assert.deepEqual(result.placed,['bed'],'furniture put away on one device stays put away');
 assert.equal(result.date,'2026-12-25');
 assert.equal(result.earned,18);
});

test('plain settings follow whichever device changed them',()=>{
 const key='wordville.ui-language.v1';
 assert.equal(merged(doc({[key]:'ko'}),doc({[key]:'ko'}),doc({[key]:'ja'})).learning[key],'ja');
 assert.equal(merged(doc({[key]:'ko'}),doc({[key]:'en'}),doc({[key]:'ko'})).learning[key],'en');
 assert.equal(merged(null,doc({[key]:''}),doc({[key]:'ja'})).learning[key],'ja');
});

test('a changed page position alone is reported as a view difference',()=>{
 const view='wordville.word-tab.view.v1',at=n=>JSON.stringify({version:1,page:n,savedAt:n});
 const a=doc({[LEARN]:learn(5),[view]:at(1)}),b=doc({[LEARN]:learn(5),[view]:at(2)});
 assert.equal(M.difference(a,b),'view');
 assert.equal(M.difference(a,doc({[LEARN]:learn(6),[view]:at(1)})),'records');
 assert.equal(merged(null,a,b).learning[view],at(2),'the most recent view wins');
});

test('residents meeting each other is kept, but is not an action of this person',()=>{
 const key='wordville.resident-social.v1',talk=(type,date)=>({id:'sam',other:type==='player'?'player':'sebastian',type,date,stamp:'10:00',english:'Hi',korean:'안녕'});
 const social=(extra={})=>JSON.stringify({birthdays:{},affinity:{},talks:[],rewards:{},pairs:{},...extra});
 const met=social({talks:[talk('residents','2026-12-25')],pairs:{'sam|sebastian':{hour:'2026-12-25T10',scores:{sam:78,sebastian:77}}}});
 const greeted=social({affinity:{sam:32},talks:[talk('player','2026-12-25')],rewards:{sam:{date:'2026-12-25',count:1}}});
 assert.deepEqual([undefined,'','broken',social(),met,greeted].map(M.usedSocial),[false,false,false,false,false,true]);
 assert.equal(M.difference(doc({[key]:social()}),doc({[key]:met})),'view');
 assert.equal(M.difference(doc(),doc({[key]:met})),'view');
 assert.equal(M.difference(doc({[key]:met}),doc({[key]:greeted})),'records');
 const both=value(merged(doc({[key]:social()}),doc({[key]:met}),doc({[key]:greeted})),key);
 assert.equal(both.talks.length,2);assert.equal(both.affinity.sam,32);assert.equal(both.pairs['sam|sebastian'].scores.sam,78);
});

test('a view that was only saved by opening the app does not replace a chosen Day',()=>{
 const key='wordville.word-tab.view.v1',view=(day,savedAt)=>JSON.stringify({version:1,day,search:'',status:'all',page:0,pdf:null,savedAt});
 assert.equal(merged(null,doc({[key]:view('',900)}),doc({[key]:view('7',100)})).learning[key],view('7',100));
 assert.equal(merged(null,doc({[key]:view('7',100)}),doc({[key]:view('',900)})).learning[key],view('7',100));
 // Going back to all Days on purpose counts once the devices know each other.
 assert.equal(merged(doc({[key]:view('7',100)}),doc({[key]:view('7',100)}),doc({[key]:view('',900)})).learning[key],view('',900));
});

test('the result does not depend on which device merges first',()=>{
 const base=doc({[LEARN]:learn(10,0,{a:answered(NOW-9*DAY,true,1,1)})});
 const one=doc({[LEARN]:learn(20,3,{a:answered(NOW-2*DAY,true,2,2)})},{entries:[note('x',{notes:'1',updatedAt:'2026-12-02T00:00:00.000Z'})]});
 const two=doc({[LEARN]:learn(40,6,{a:answered(NOW-DAY,false,0,2),b:answered(NOW,true,1,1)})},{entries:[note('x',{notes:'2',updatedAt:'2026-12-03T00:00:00.000Z'})]});
 assert.equal(M.difference(merged(base,one,two),merged(base,two,one)),'none');
});
