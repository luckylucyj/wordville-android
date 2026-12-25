import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('../server/shared-images.sql');
const html=read('../app/src/main/assets/index.html');
const service=read('../app/src/main/assets/shared-gallery.js');
const gallery=read('../app/src/main/assets/memory-gallery.js');
const config=read('../app/src/main/assets/cloud-config.js');
const sync=read('../app/src/main/assets/record-sync.js');
// Comments go first (the notes contain semicolons), and function bodies are kept whole.
const code=sql.replace(/--.*$/gm,'');
const statements=code.replace(/\$\$[\s\S]*?\$\$/g,'$body$').split(';').map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
const policies=statements.filter(s=>s.startsWith('create policy'));

test('everyone can read shared photos, signed in or not',()=>{
 const rows=policies.find(s=>s.includes('"wordville_shared_photos_read"'));
 const files=policies.find(s=>s.includes('"wordville_shared_objects_read"'));
 assert.match(rows,/for select to anon, authenticated using \(true\)$/);
 assert.match(files,/on storage\.objects for select to anon, authenticated using \(bucket_id = 'wordville-shared'\)$/);
});

test('every device can add photos, but nothing can be erased or rewritten through the app',()=>{
 assert.ok(statements.includes('revoke all on public.wordville_shared_photos from anon, authenticated'));
 const grants=statements.filter(s=>s.startsWith('grant ')&&s.includes('public.wordville_shared_photos'));
 assert.deepEqual(grants,['grant select, insert on public.wordville_shared_photos to anon, authenticated',
  'grant update (deleted_at) on public.wordville_shared_photos to anon, authenticated']);
 assert.ok(!policies.some(s=>/ for (delete|all) /.test(s)),'there is no delete rule at all');
 const files=policies.filter(s=>s.includes('on storage.objects'));
 assert.ok(files.every(s=>s.includes("bucket_id = 'wordville-shared'")),'other buckets are not opened');
 assert.ok(!files.some(s=>/ for update /.test(s)),'files are never replaced');
});

test('the records can be reached only through the two functions, and earlier versions are kept',()=>{
 for(const table of ['wordville_records','wordville_records_history']){
  assert.ok(statements.includes('alter table public.'+table+' enable row level security'));
  assert.ok(statements.includes('revoke all on public.'+table+' from anon, authenticated'));
  assert.ok(!statements.some(s=>s.startsWith('grant ')&&s.includes('on public.'+table+' ')));
  assert.ok(!policies.some(s=>s.includes('on public.'+table+' ')));
 }
 for(const signature of ['wordville_records_load(bigint)','wordville_records_save(bigint, jsonb)']){
  assert.ok(statements.includes('revoke all on function public.'+signature+' from public'));
  assert.ok(statements.includes('grant execute on function public.'+signature+' to anon, authenticated'));
 }
 const functions=code.match(/create or replace function[\s\S]*?as \$\$/g);
 assert.equal(functions.length,3);
 assert.ok(functions.every(s=>/security definer set search_path = ''/.test(s)));
 assert.match(code,/insert into public\.wordville_records_history/);
 assert.match(code,/latest\.version, 0\) is distinct from expected_version/,'an outdated device cannot overwrite');
});

test('shared files are limited to images up to 5MB and stay out of the private bucket',()=>{
 const bucket=statements.find(s=>s.startsWith('insert into storage.buckets'));
 assert.ok(bucket.includes("'wordville-shared'"));
 assert.ok(bucket.includes('5242880'));
 assert.ok(bucket.includes("array['image/png','image/jpeg','image/webp','image/gif']"));
 assert.ok(!sql.includes("'wordville-images'"),'the private per-account bucket is not touched');
 assert.ok(!sql.includes("'wordville-backups'"),'the personal backup bucket is not touched');
});

test('the app loads the shared library before the album and keeps images behind blob: URLs',()=>{
 const order=['cloud-config.js','vendor/cloud.js','app.js','shared-gallery-model.js','shared-gallery.js','memory-gallery.js','record-merge-model.js','record-backup.js','record-sync.js']
  .map(name=>html.indexOf('<script defer src="'+name+'"></script>'));
 assert.ok(order.every(index=>index>0),'every script is referenced');
 assert.deepEqual([...order].sort((a,b)=>a-b),order);
 assert.ok(config.includes("sharedBucket: 'wordville-shared'"));
 const img=html.match(/img-src ([^;]+);/)[1];
 assert.ok(!img.includes('supabase'),'shared photos are shown from downloaded blobs, not remote URLs');
 assert.ok(!config.includes('service_role')&&!/sb_secret_/.test(config));
});

test('adding and deleting do not ask for an administrator any more',()=>{
 for(const source of [service,gallery,html])assert.ok(!/관리자|wordville_editors/.test(source));
 assert.ok(service.includes("const canEdit=()=>enabled&&!!client;"));
 assert.ok(!/\.delete\(\)|storage\.from\(BUCKET\)\.remove/.test(service),'deleting only hides a photo');
 for(const id of ['wv-shared-note','wv-memory-add','wv-shared-publish-one','wv-shared-state','wv-shared-message','wv-shared-device-note','wv-gallery-shared-note','wv-sync-panel','wv-sync-state','wv-sync-now'])
  assert.equal(html.split('id="'+id+'"').length,2,id+' exists exactly once');
});

test('tests and previews on this computer can never write into the real shared records',()=>{
 for(const source of [service,sync])
  assert.ok(source.includes("const client=globalThis.WordvilleSharingAllowed?.(globalThis.WordvilleCloudConfig?.url)?globalThis.WordvilleCloud:null;"));
 const allowed=address=>new Function('location','globalThis','Object',config+';return globalThis.WordvilleSharingAllowed(globalThis.WordvilleCloudConfig.url);')(new URL(address),{},Object);
 for(const local of ['http://127.0.0.1:4173/','http://localhost:8080/','http://[::1]:4173/'])assert.equal(allowed(local),false,local);
 for(const real of ['https://luckylucyj.github.io/wordville-android/','https://appassets.androidplatform.net/assets/index.html','file:///android_asset/index.html'])assert.equal(allowed(real),true,real);
});

test('the screen says that anyone with the address can see the records',()=>{
 assert.match(html,/id="wv-sync-panel"[\s\S]*?앱 주소를 아는 사람은 누구나 이 기록을 볼 수 있으니/);
 assert.ok(!/service_role|sb_secret_/.test(sync));
 // API keys typed into the image search are never part of the records.
 const fields=read('../app/src/main/assets/record-backup.js').match(/VISIBLE_FIELDS=\[([^\]]+)\]/)[1];
 assert.ok(!/key|token|auth|unsplash|pexels|pixabay/i.test(fields));
});
