import test from 'node:test';
import assert from 'node:assert/strict';
await import('../app/src/main/assets/shared-gallery-model.js');
const M=globalThis.WordvilleSharedModel;

const ID='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const row=(extra={})=>({
 id:ID,word_id:'voca-resume',object_path:'photos/'+ID+'.png',mime_type:'image/png',byte_size:68,
 saved_at:'2026-12-20T09:00:00+00:00',source:'내 기기',source_url:'',license:'',author:'',
 is_primary:false,origin_id:null,...extra
});

test('a well-formed server row becomes a shared photo',()=>{
 const item=M.normalize(row({is_primary:true,origin_id:'photo:u:voca-resume:1',license:'CC0'}));
 assert.equal(item.id,'shared:'+ID);
 assert.equal(item.shared,true);
 assert.equal(item.wordId,'voca-resume');
 assert.equal(item.path,'photos/'+ID+'.png');
 assert.equal(item.savedAt,'2026-12-20T09:00:00.000Z');
 assert.equal(item.primary,true);
 assert.equal(item.originId,'photo:u:voca-resume:1');
 assert.equal(item.license,'CC0');
});

test('rows that could point somewhere unexpected are ignored',()=>{
 for(const bad of [
  null,'text',row({id:'not-a-uuid'}),row({mime_type:'image/svg+xml'}),row({mime_type:'toString'}),
  row({byte_size:0}),row({byte_size:5*1024*1024+1}),row({byte_size:'68'}),
  row({word_id:''}),row({word_id:'x'.repeat(201)}),
  // The file must be the one that belongs to this photo id and type.
  row({object_path:'photos/'+OTHER+'.png'}),row({object_path:'../'+ID+'.png'}),row({object_path:'photos/'+ID+'.gif'})
 ])assert.equal(M.normalize(bad),null);
});

test('unknown save dates stay unknown and long text is cut',()=>{
 const item=M.normalize(row({saved_at:null,source:'s'.repeat(500),author:5}));
 assert.equal(item.savedAt,null);
 assert.equal(item.source.length,200);
 assert.equal(item.author,'');
});

test('the list is newest first, undated last, without duplicates',()=>{
 const third='33333333-3333-4333-8333-333333333333';
 const items=M.index([
  row({saved_at:null}),
  row({id:OTHER,object_path:'photos/'+OTHER+'.png',saved_at:'2026-12-21T09:00:00+00:00'}),
  row({id:third,object_path:'photos/'+third+'.png',saved_at:'2026-12-19T09:00:00+00:00'}),
  row({saved_at:null}),row({id:'broken'})
 ]);
 assert.deepEqual(items.map(x=>x.sharedId),[OTHER,third,ID]);
 assert.equal(M.same(items,M.index([...items].reverse().map(x=>row({id:x.sharedId,object_path:x.path,saved_at:x.savedAt})))),true);
 assert.equal(M.same(items,items.slice(1)),false);
 assert.deepEqual(M.index('nope'),[]);
});

test('photos are found through every id of a merged word',()=>{
 const items=M.index([row(),row({id:OTHER,object_path:'photos/'+OTHER+'.png',word_id:'voca-cv'})]);
 assert.equal(M.forWord(items,['voca-resume']).length,1);
 assert.equal(M.forWord(items,['voca-resume','voca-cv']).length,2);
 assert.equal(M.forWord(items,['voca-other']).length,0);
});

test('a device photo already copied to the shared library is shown once',()=>{
 const items=M.index([row({origin_id:'legacy:local:voca-resume'})]);
 assert.equal(M.isPublished(items,{id:'legacy:local:voca-resume',blob:{size:68}}),true);
 // Same key on another device but a different file: still that device's own photo.
 assert.equal(M.isPublished(items,{id:'legacy:local:voca-resume',blob:{size:70}}),false);
 assert.equal(M.isPublished(items,{id:'photo:local:voca-resume:2',blob:{size:68}}),false);
 assert.equal(M.isPublished(items,{id:'',blob:{size:68}}),false);
 assert.equal(M.isPublished(M.index([row()]),{id:'legacy:local:voca-resume',blob:{size:68}}),false);
});

test('deleted photos are remembered, so a leftover device copy does not come back',()=>{
 const gone=M.index([row({origin_id:'photo:local:voca-resume:2',deleted_at:'2026-12-24T00:00:00+00:00'})]);
 assert.equal(gone[0].deleted,true);
 assert.equal(M.isPublished(gone,{id:'photo:local:voca-resume:2',blob:{size:68}}),true);
 assert.equal(M.same(gone,M.index([row({origin_id:'photo:local:voca-resume:2'})])),false,'deleting is a change of the list');
});

test('the same picture is recognised per word, whatever its id',()=>{
 const sum='a'.repeat(64),items=M.index([row({checksum:sum})]);
 assert.equal(M.twin(items,'voca-resume',sum),items[0]);
 assert.equal(M.twin(items,'voca-other',sum),null);
 assert.equal(M.twin(items,'voca-resume','b'.repeat(64)),null);
 assert.equal(M.twin(M.index([row({checksum:'not-a-checksum'})]),'voca-resume',''),null);
 assert.equal(M.insertRow(ID,'voca-resume',{type:'image/png',size:1},{checksum:sum}).checksum,sum);
 assert.equal(M.insertRow(ID,'voca-resume',{type:'image/png',size:1},{checksum:'x'}).checksum,null);
});

test('a word card opens with the shared primary photo before device photos',()=>{
 const a={id:'shared:a',primary:false},b={id:'shared:b',primary:true};
 const local=[{id:'photo:1'},{id:'legacy:local:w'}];
 assert.equal(M.preferred([a,b],local,'legacy:local:w'),b);
 assert.equal(M.preferred([a],local,'legacy:local:w'),a);
 assert.equal(M.preferred([],local,'legacy:local:w'),local[1]);
 assert.equal(M.preferred([],[local[0]],'legacy:local:w'),local[0]);
 assert.equal(M.preferred([],[],'legacy:local:w'),null);
});

test('a new row always points at its own file and keeps the original save date',()=>{
 const file={type:'image/jpeg',size:1234};
 const fresh=M.insertRow(ID,'voca-resume',file,{source:'내 기기'});
 assert.equal(fresh.object_path,'photos/'+ID+'.jpg');
 assert.equal(fresh.mime_type,'image/jpeg');
 assert.equal(fresh.byte_size,1234);
 assert.equal(fresh.origin_id,null);
 assert.equal(fresh.is_primary,false);
 assert.ok(Number.isFinite(Date.parse(fresh.saved_at)));
 assert.equal(M.normalize(fresh).id,'shared:'+ID);
 const copied=M.insertRow(ID,'voca-resume',file,{savedAt:null,originId:'legacy:u:voca-resume',primary:true});
 assert.equal(copied.saved_at,null);
 assert.equal(copied.origin_id,'legacy:u:voca-resume');
 assert.equal(copied.is_primary,true);
 assert.equal(M.insertRow(ID,'voca-resume',file,{savedAt:'2026-01-02T03:04:05.000Z'}).saved_at,'2026-01-02T03:04:05.000Z');
});

test('"my device" is not shown as the source on other devices, attribution is kept',()=>{
 const file={type:'image/png',size:10};
 for(const local of ['내 기기','기기 이미지','기존 저장 이미지']){
  assert.equal(M.insertRow(ID,'voca-resume',file,{source:local}).source,'');
  assert.equal(M.normalize(row({source:local})).source,'공용 이미지');
 }
 assert.equal(M.normalize(row({source:''})).source,'공용 이미지');
 const credited=M.insertRow(ID,'voca-resume',file,{source:'Wikimedia Commons',sourceUrl:'https://commons.wikimedia.org/wiki/File:X.png',license:'CC BY-SA 4.0',author:'Someone'});
 assert.deepEqual([credited.source,credited.source_url,credited.license,credited.author],
  ['Wikimedia Commons','https://commons.wikimedia.org/wiki/File:X.png','CC BY-SA 4.0','Someone']);
 assert.equal(M.normalize(credited).source,'Wikimedia Commons');
});

test('only supported images up to 5MB can be added',()=>{
 assert.equal(M.validFile({type:'image/png',size:1}),true);
 assert.equal(M.validFile({type:'image/gif',size:5*1024*1024}),true);
 for(const bad of [null,{type:'image/svg+xml',size:10},{type:'image/png',size:0},{type:'image/png',size:5*1024*1024+1},{type:'constructor',size:10}])
  assert.equal(M.validFile(bad),false);
 assert.throws(()=>M.insertRow(ID,'voca-resume',{type:'image/svg+xml',size:10}));
 assert.throws(()=>M.insertRow(ID,'',{type:'image/png',size:10}));
 assert.throws(()=>M.insertRow('not-a-uuid','voca-resume',{type:'image/png',size:10}));
});
