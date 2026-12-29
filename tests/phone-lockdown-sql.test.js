// v58 직원 휴대폰(공용 계정) 잠금 — 진짜 Postgres(PGlite)에 schema.sql·003_phone_lockdown.sql을 올려서 권한을 확인해요.
//   공용 계정(tc_role:'phone')은 주민번호·개인 번호·계좌(staff_secret), 관리 번호(config_secret), 세무사 내역(reports),
//   변경 이력, 얼굴 사진을 못 읽고, 직원·설정을 못 써야 해요. 사장님 계정은 그대로, 장부 계정은 아무것도 못 봐요.
//   세 가지로 설치해 봐요: (A) 예전 정책 위에 003 실행(지금 서버), (B) 새 schema.sql만, (C) 새 schema.sql + 003 두 번
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SUPA = path.join(__dirname, '..', 'supabase');
const schemaSql = fs.readFileSync(path.join(SUPA, 'schema.sql'), 'utf8');
const lockSql = fs.readFileSync(path.join(SUPA, '003_phone_lockdown.sql'), 'utf8');
const checkSql63 = fs.readFileSync(path.join(SUPA, '006_checklists.sql'), 'utf8');   // v63 체크리스트 설정은 읽기만

// Supabase에 원래 있는 것 흉내: 역할, auth.jwt(), 실시간 publication, storage 테이블, 기본 권한
const SUPABASE_STUB = `
create role authenticated; create role anon;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create publication supabase_realtime;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to authenticated, anon;
grant all on all tables in schema storage to authenticated;
alter default privileges in schema public grant all on tables to authenticated, anon;
alter default privileges in schema public grant all on sequences to authenticated, anon;
`;
// v57까지의 정책 (지금 서버에 있는 것)
const OLD_POLICIES = `
drop policy if exists tc_docs_select on public.tc_docs; drop policy if exists tc_docs_insert on public.tc_docs; drop policy if exists tc_docs_update on public.tc_docs;
create policy tc_docs_select on public.tc_docs for select to authenticated using (public.tc_allowed());
create policy tc_docs_insert on public.tc_docs for insert to authenticated with check (public.tc_allowed());
create policy tc_docs_update on public.tc_docs for update to authenticated using (public.tc_allowed()) with check (public.tc_allowed());
drop policy if exists tc_audit_log_select on public.tc_audit_log;
create policy tc_audit_log_select on public.tc_audit_log for select to authenticated using (public.tc_allowed());
drop policy if exists tc_photos_select on storage.objects; drop policy if exists tc_photos_delete on storage.objects;
create policy tc_photos_select on storage.objects for select to authenticated using (bucket_id = 'tc-photos' and public.tc_allowed());
create policy tc_photos_delete on storage.objects for delete to authenticated using (bucket_id = 'tc-photos' and public.tc_allowed());
drop function if exists public.tc_pin_check(text, text); drop table if exists public.tc_pin_tries;
`;
const SEED = `
insert into public.tc_docs (collection, id, data) values
  ('staff', 's1', '{"name":"민지","position":"홀","active":true,"pin":"moved","rrn":null,"bank":null}'),
  ('staff', 's2', '{"name":"예전직원","active":true,"pin":"2222","rrn":"900101-2234567"}'),
  ('staff', 's3', '{"name":"퇴사","active":false,"pin":"3333"}'),
  ('staff_secret', 's1', '{"pin":"1111","rrn":"010101-4234567","bank":{"code":"004","acct":"12345678901234","holder":""}}'),
  ('staff_secret', 's3', '{"pin":"3333"}'),
  ('config', 'main', '{"storeName":"반포식스"}'),
  ('config', 'sign', '{"data":"data:image/png;base64,AAAA"}'),
  ('config_secret', 'main', '{"ownerPin":"5678","masterPin":"9999"}'),
  ('reports', '2026-11', '{"snap":{"text":"010101-4234567"}}'),
  ('backups', '2026-12-10', '{"ok":true}'),
  ('phone_join', 'abc', '{"staffId":"s1"}'),
  ('msgs', 'm1', '{"sid":"s1","text":"안녕"}'),
  ('contracts', 's1_v1', '{"staffId":"s1"}'),
  ('months/2026-12/punches', 's1_2026-12-11', '{"staffId":"s1","in":1}');
insert into storage.objects (bucket_id, name) values ('tc-photos', 'face1.jpg'), ('tc-photos', 'work/w_1.jpg'), ('tc-photos', 'taskref/r_1.jpg');
`;
const PHONE = { sub:'00000000-0000-0000-0000-000000000001', app_metadata:{ apps:['timecard'], tc_role:'phone' } };
const OWNER = { sub:'00000000-0000-0000-0000-000000000002', app_metadata:{ apps:['timecard', 'jangbu'] } };
const JANGBU = { sub:'00000000-0000-0000-0000-000000000003', app_metadata:{ apps:['jangbu'] } };

async function fresh(PGlite, steps){
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const s of steps) await db.exec(s);
  await db.exec(SEED);
  return db;
}
// 로그인한 사람으로 SQL 실행 (끝나면 관리자로 돌아옴)
async function as(db, who, sql, params){
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(who).replace(/'/g, "''")}', false);`);
  try { return await db.query(sql, params); }
  finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
}
const rows = async (db, who, sql, params) => (await as(db, who, sql, params)).rows;
const denied = async (db, who, sql, params, what) => {
  let err = null;
  try { await as(db, who, sql, params); } catch (e) { err = e; }
  assert.ok(err && /row-level security|permission denied|not allowed|not_found/i.test(err.message), what + ' — 막혀야 함 (' + (err ? err.message : '통과됨') + ')');
};
const count = async (db, who, col) => Number((await rows(db, who, `select count(*) n from public.tc_docs where collection = $1`, [col]))[0].n);
const pin = async (db, who, sid, p) => (await rows(db, who, `select public.tc_pin_check($1, $2) r`, [sid, p]))[0].r;

async function checkAll(db, label){
  // ----- 읽기 -----
  for (const c of ['staff_secret', 'config_secret', 'reports', 'backups', 'phone_join'])
    assert.strictEqual(await count(db, PHONE, c), 0, `${label}: 휴대폰은 ${c}를 못 읽음`);
  assert.strictEqual(await count(db, PHONE, 'staff'), 3, `${label}: 휴대폰은 직원 이름은 읽음`);
  for (const c of ['config', 'msgs', 'contracts', 'months/2026-12/punches'])
    assert.ok(await count(db, PHONE, c) > 0, `${label}: 휴대폰은 ${c} 읽음 (앱이 써야 함)`);
  for (const c of ['staff_secret', 'config_secret', 'reports', 'staff', 'backups'])
    assert.ok(await count(db, OWNER, c) > 0, `${label}: 사장님은 ${c} 읽음`);
  assert.strictEqual(Number((await rows(db, JANGBU, `select count(*) n from public.tc_docs`))[0].n), 0, `${label}: 장부 계정은 아무것도 못 봄`);
  // 변경 이력: 예전 주민번호가 남아 있어서 사장님만
  assert.ok(Number((await rows(db, OWNER, `select count(*) n from public.tc_audit_log`))[0].n) > 0, `${label}: 사장님은 변경 이력 봄`);
  assert.strictEqual(Number((await rows(db, PHONE, `select count(*) n from public.tc_audit_log`))[0].n), 0, `${label}: 휴대폰은 변경 이력 못 봄`);

  // ----- 쓰기 -----
  await as(db, PHONE, `insert into public.tc_docs (collection, id, data) values ('msgs', 'm2', '{"sid":"s1"}')`);
  await as(db, PHONE, `insert into public.tc_docs (collection, id, data) values ('months/2026-12/punches', 's1_2026-12-12', '{"in":1}')`);
  await as(db, PHONE, `select public.tc_doc_update('months/2026-12/punches', 's1_2026-12-12', '{"out":2}')`);
  await as(db, PHONE, `insert into public.tc_docs (collection, id, data) values ('task_reads', 't_s1', '{}') on conflict (collection, id) do update set data = excluded.data, deleted_at = null`);
  for (const [c, id] of [['staff', 's9'], ['staff_secret', 's1'], ['config', 'main'], ['config_secret', 'main'], ['reports', '2026-12'], ['status', 'x'], ['backups', 'x'], ['phone_join', 'x'], ['checklists', 'opening']])
    await denied(db, PHONE, `insert into public.tc_docs (collection, id, data) values ($1, $2, '{}') on conflict (collection, id) do update set data = excluded.data`, [c, id], `${label}: 휴대폰이 ${c}/${id} 쓰기`);
  await denied(db, PHONE, `select public.tc_doc_update('staff', 's1', '{"wage":99999}')`, [], `${label}: 휴대폰이 직원 시급 고치기`);
  const upd = await as(db, PHONE, `update public.tc_docs set data = data || '{"pin":"0000"}' where collection in ('staff', 'config') returning id`);
  assert.strictEqual(upd.rows.length, 0, `${label}: 휴대폰이 직원·설정을 직접 고치지 못함`);
  // 체크리스트 (v63): 완료·바꾸기는 휴대폰이 쓰고, 기본 분장·순번은 읽기만
  for (const k of ['check_days', 'check_items', 'check_swaps']) await as(db, PHONE, `insert into public.tc_docs (collection, id, data) values ($1, 'x', '{}')`, ['months/2026-12/' + k]);
  await as(db, OWNER, `insert into public.tc_docs (collection, id, data) values ('checklists', 'opening', '{"items":[]}')`);
  assert.strictEqual(await count(db, PHONE, 'checklists'), 1, `${label}: 휴대폰은 체크리스트를 읽음`);
  // 사장님은 그대로
  await as(db, OWNER, `select public.tc_doc_update('staff_secret', 's1', '{"pin":"1111"}')`);
  await as(db, OWNER, `insert into public.tc_docs (collection, id, data) values ('staff', 's4', '{"name":"새직원"}') on conflict (collection, id) do update set data = excluded.data`);
  await denied(db, JANGBU, `insert into public.tc_docs (collection, id, data) values ('msgs', 'mj', '{}')`, [], `${label}: 장부 계정 쓰기`);

  // ----- 개인 번호 확인 (서버에서만) -----
  assert.strictEqual(await pin(db, PHONE, 's1', '1111'), 'ok', `${label}: 맞는 번호 (staff_secret)`);
  assert.strictEqual(await pin(db, PHONE, 's2', '2222'), 'ok', `${label}: 아직 안 옮긴 직원은 직원 문서의 번호`);
  assert.strictEqual(await pin(db, PHONE, 's3', '3333'), 'wrong', `${label}: 퇴사한 직원은 안 됨`);
  assert.strictEqual(await pin(db, PHONE, 'nobody', '1111'), 'wrong', `${label}: 없는 직원`);
  for (let i = 0; i < 5; i++) assert.strictEqual(await pin(db, PHONE, 's1', '0000'), 'wrong', `${label}: 틀린 번호 ${i + 1}`);
  assert.strictEqual(await pin(db, PHONE, 's1', '1111'), 'locked', `${label}: 5번 틀리면 맞는 번호도 잠김`);
  assert.strictEqual(await pin(db, PHONE, 's2', '2222'), 'ok', `${label}: 다른 직원은 잠기지 않음`);
  await db.exec(`update public.tc_pin_tries set since = now() - interval '31 minutes' where staff_id = 's1'`);
  assert.strictEqual(await pin(db, PHONE, 's1', '1111'), 'ok', `${label}: 30분 지나면 풀림`);
  await denied(db, PHONE, `select * from public.tc_pin_tries`, [], `${label}: 틀린 횟수 표를 직접 보기`);
  await denied(db, JANGBU, `select public.tc_pin_check('s1', '1111')`, [], `${label}: 장부 계정 번호 확인`);

  // ----- 사진 -----
  const ph = (await rows(db, PHONE, `select name from storage.objects order by name`)).map(r => r.name);
  assert.deepStrictEqual(ph, ['taskref/r_1.jpg', 'work/w_1.jpg'], `${label}: 휴대폰은 업무·참고 사진만 (얼굴 사진 못 봄)`);
  assert.strictEqual((await rows(db, OWNER, `select name from storage.objects`)).length, 3, `${label}: 사장님은 사진 모두`);
  assert.strictEqual((await as(db, PHONE, `delete from storage.objects where name like 'work/%' returning name`)).rows.length, 0, `${label}: 휴대폰은 사진 못 지움`);
  await as(db, PHONE, `insert into storage.objects (bucket_id, name) values ('tc-photos', 'face2.jpg')`);   // 출퇴근 사진 올리기는 그대로
  assert.strictEqual((await rows(db, OWNER, `select name from storage.objects`)).length, 4, `${label}: 휴대폰이 올린 출퇴근 사진`);
}

const policyText = async db => (await db.query(`select tablename, policyname, cmd, qual, with_check from pg_policies where policyname like 'tc_%' order by 1, 2`)).rows;

(async () => {
  let PGlite;
  try { ({ PGlite } = await import('@electric-sql/pglite')); }
  catch { console.log('건너뜀: npm install 뒤에 다시 (PGlite 없음)'); process.exit(0); }

  const A = await fresh(PGlite, [schemaSql, OLD_POLICIES, lockSql, checkSql63]);
  // 시험 전에: 예전 정책이 정말 새고 있었는지 (다른 db에서)
  const old = await fresh(PGlite, [schemaSql, OLD_POLICIES]);
  assert.ok(await count(old, PHONE, 'staff_secret') > 0, '예전 정책: 휴대폰이 staff_secret을 읽을 수 있었음 (시험이 제대로 도는지)');
  await checkAll(A, '(A) 예전 서버 + 003 + 006');
  const B = await fresh(PGlite, [schemaSql]);
  await checkAll(B, '(B) 새 schema.sql');
  const C = await fresh(PGlite, [schemaSql, lockSql, lockSql, checkSql63, checkSql63]);
  await checkAll(C, '(C) schema.sql + 003·006 두 번');
  assert.deepStrictEqual(await policyText(B), await policyText(A), 'schema.sql과 003의 정책이 똑같음');
  // 장부 자원은 건드리지 않음: 이 파일이 만드는 것은 모두 tc 접두어
  const created = [...lockSql.matchAll(/create (?:or replace )?(?:function|table(?: if not exists)?|policy) ([\w.]+)/gi)].map(m => m[1].replace(/^public\./, ''));
  assert.ok(created.length >= 8 && created.every(n => /^tc_/.test(n)), '003이 만드는 것은 모두 tc_ 로 시작: ' + created.join(', '));
  // 대표님 안내서의 확인 SQL: 옮긴 직원(s1)은 안 세고, 아직 안 옮긴 직원(s2·s3)만 셈
  const guide = fs.readFileSync(path.join(__dirname, '..', 'docs', 'v58_직원휴대폰_잠금_안내.md'), 'utf8');
  const checkSql = /```sql\r?\n([\s\S]*?)```/.exec(guide)[1];
  assert.strictEqual(Number((await B.query(checkSql)).rows[0].count), 2, '확인 SQL: 안 옮긴 직원 2명');
  await B.exec(`update public.tc_docs set data = data || '{"pin":"moved","rrn":null,"bank":null}' where collection = 'staff'`);
  assert.strictEqual(Number((await B.query(checkSql)).rows[0].count), 0, '확인 SQL: 다 옮기면 0');
  console.log('직원 휴대폰 잠금 SQL 통과 (3가지 설치 방법)');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
