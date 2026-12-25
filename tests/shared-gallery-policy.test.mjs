import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('../server/shared-images.sql');
const html=read('../app/src/main/assets/index.html');
const service=read('../app/src/main/assets/shared-gallery.js');
const gallery=read('../app/src/main/assets/memory-gallery.js');
const config=read('../app/src/main/assets/cloud-config.js');
// Comments go first: the setup notes contain semicolons of their own.
const statements=sql.replace(/--.*$/gm,'').split(';').map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
const policies=statements.filter(s=>s.startsWith('create policy'));
const editorCheck='exists (select 1 from public.wordville_editors e where e.user_id = (select auth.uid()))';

test('everyone can read shared photos, signed in or not',()=>{
 const rows=policies.find(s=>s.includes('"wordville_shared_photos_read"'));
 const files=policies.find(s=>s.includes('"wordville_shared_objects_read"'));
 assert.match(rows,/for select to anon, authenticated using \(true\)$/);
 assert.match(files,/on storage\.objects for select to anon, authenticated using \(bucket_id = 'wordville-shared'\)$/);
 assert.ok(statements.includes('grant select on public.wordville_shared_photos to anon, authenticated'));
});

test('only listed editors can add or delete, and nobody who is signed out can write',()=>{
 const writes=policies.filter(s=>/ for (insert|update|delete|all) /.test(s));
 assert.equal(writes.length,4);
 for(const policy of writes){
  assert.match(policy,/ to authenticated /,policy);
  assert.ok(!/\banon\b/.test(policy),policy);
  assert.ok(policy.includes(editorCheck),policy);
 }
 assert.ok(statements.includes('revoke all on public.wordville_shared_photos from anon, authenticated'));
 assert.ok(statements.includes('grant insert, delete on public.wordville_shared_photos to authenticated'));
 // Rows are never edited in place, so there is no update grant or policy at all.
 assert.ok(!statements.some(s=>/grant [^;]*update/.test(s)));
});

test('the editor list cannot be changed or browsed through the app',()=>{
 assert.ok(statements.includes('revoke all on public.wordville_editors from anon, authenticated'));
 assert.ok(statements.includes('grant select on public.wordville_editors to authenticated'));
 const own=policies.filter(s=>s.includes('on public.wordville_editors'));
 assert.equal(own.length,1);
 assert.match(own[0],/for select to authenticated using \(\(select auth\.uid\(\)\) = user_id\)$/);
});

test('shared files are limited to images up to 5MB and stay out of the private bucket',()=>{
 const bucket=statements.find(s=>s.startsWith('insert into storage.buckets'));
 assert.ok(bucket.includes("'wordville-shared'"));
 assert.ok(bucket.includes('5242880'));
 assert.ok(bucket.includes("array['image/png','image/jpeg','image/webp','image/gif']"));
 assert.ok(!sql.includes("'wordville-images'"),'the private per-account bucket is not touched');
 assert.ok(!sql.includes("'wordville-backups'"),'the personal backup bucket is not touched');
 assert.ok(!statements.some(s=>s.includes('insert into public.wordville_editors')),
  'no administrator is registered until the owner fills in an address');
});

test('the app loads the shared library before the album and keeps images behind blob: URLs',()=>{
 const order=['cloud-config.js','vendor/cloud.js','app.js','shared-gallery-model.js','shared-gallery.js','memory-gallery.js']
  .map(name=>html.indexOf('<script defer src="'+name+'"></script>'));
 assert.ok(order.every(index=>index>0),'every script is referenced');
 assert.deepEqual([...order].sort((a,b)=>a-b),order);
 assert.ok(config.includes("sharedBucket: 'wordville-shared'"));
 const img=html.match(/img-src ([^;]+);/)[1];
 assert.ok(!img.includes('supabase'),'shared photos are shown from downloaded blobs, not remote URLs');
 assert.ok(!config.includes('service_role')&&!/sb_secret_/.test(config));
});

test('the client never writes unless the server said this account is an editor',()=>{
 assert.match(service,/async function add\(word,file,meta=\{\}\)\{\s*if\(!canEdit\(\)\)throw/);
 assert.match(service,/async function remove\(item\)\{\s*if\(!canEdit\(\)\)throw/);
 assert.ok(service.includes("const canEdit=()=>enabled&&editor&&!!userId&&!!client;"));
 // Viewers get a view-only album: the add path stops before any upload.
 assert.match(gallery,/if\(sharedOn\(\)&&!canEdit\(\)\)\{\s*\$\('detail-status'\)\.textContent='이미지 추가는 관리자 계정으로 로그인한 뒤 할 수 있습니다\.';/);
 for(const id of ['wv-shared-note','wv-memory-add','wv-shared-publish-one','wv-shared-publish-all','wv-shared-state','wv-shared-message','wv-shared-device-note','wv-gallery-shared-note'])
  assert.equal(html.split('id="'+id+'"').length,2,id+' exists exactly once');
});
