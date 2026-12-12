// v59 식자재 거래명세서 권한 — 진짜 Postgres(PGlite)에 schema.sql → 004_invoices.sql(두 번)을 올려서 확인
//   타임카드 권한 있는 사장님 계정만 읽기·쓰기, 직원 휴대폰 공용 계정(tc_role:'phone')·장부 전용 계정은 못 봄, 아무도 실제 삭제 못 함
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const SUPA = path.join(__dirname, '..', 'supabase');
const sql = n => fs.readFileSync(path.join(SUPA, n), 'utf8');

const STUB = `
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
const OWNER = { sub:'00000000-0000-0000-0000-000000000002', app_metadata:{ apps:['timecard', 'jangbu'] } };
const TC = { sub:'00000000-0000-0000-0000-000000000003', app_metadata:{ apps:['timecard'] } };
const PHONE = { sub:'00000000-0000-0000-0000-000000000001', app_metadata:{ apps:['timecard'], tc_role:'phone' } };
const JANGBU = { sub:'00000000-0000-0000-0000-000000000004', app_metadata:{ apps:['jangbu'] } };
const NONE = { sub:'00000000-0000-0000-0000-000000000005', app_metadata:{} };

(async () => {
  let PGlite;
  try { ({ PGlite } = await import('@electric-sql/pglite')); }
  catch { console.log('건너뜀: npm install 뒤에 다시 (PGlite 없음)'); process.exit(0); }
  const db = new PGlite();
  await db.exec(STUB); await db.exec(sql('schema.sql'));
  await db.exec(sql('004_invoices.sql')); await db.exec(sql('004_invoices.sql'));   // 두 번 실행해도 안전
  await db.exec(sql('005_invoice_balance.sql')); await db.exec(sql('005_invoice_balance.sql'));
  await db.exec(`insert into public.tc_invoices (id, supplier, image_path, invoice_date) values ('iv1', '행복상회', '2026/12/iv1.jpg', '2026-12-02');
                 insert into storage.objects (bucket_id, name) values ('tc-invoices', '2026/12/iv1.jpg'), ('tc-photos', 'face.jpg');`);
  const as = async (who, q) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(who).replace(/'/g, "''")}', false);`);
    try { return await db.query(q); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const n = async (who, q) => Number((await as(who, q)).rows[0].n);
  const denied = async (who, q, what) => {
    let err = null; try { await as(who, q); } catch (e) { err = e; }
    assert.ok(err && /row-level security|permission denied/i.test(err.message), what + ' — 막혀야 함 (' + (err ? err.message : '통과됨') + ')');
  };
  const INV = `select count(*) n from public.tc_invoices`, FILES = `select count(*) n from storage.objects where bucket_id = 'tc-invoices'`;

  for (const [who, name, k] of [[OWNER, '사장님(타임카드+장부)', 'o'], [TC, '타임카드 계정', 't']]) {
    assert.ok(await n(who, INV) >= 1, `${name}: 명세서 읽기`);
    assert.ok(await n(who, FILES) >= 1, `${name}: 사진 보기`);
    await as(who, `insert into public.tc_invoices (id, image_path) values ('new_${k}', 'x/new_${k}.jpg')`);
    await as(who, `insert into storage.objects (bucket_id, name) values ('tc-invoices', '2026/12/new_${k}.jpg')`);
    assert.strictEqual((await as(who, `update public.tc_invoices set status = 'confirmed', month_balance = 552186, balance_label = '총 미수금' where id = 'iv1' returning id`)).rows.length, 1, `${name}: 고치기`);
    assert.strictEqual((await as(who, `delete from public.tc_invoices where id = 'iv1' returning id`)).rows.length, 0, `${name}: 실제 삭제 안 됨`);
    assert.strictEqual((await as(who, `delete from storage.objects where bucket_id = 'tc-invoices' returning name`)).rows.length, 0, `${name}: 사진 삭제 안 됨`);
  }
  for (const [who, name] of [[PHONE, '직원 휴대폰'], [JANGBU, '장부 전용 계정'], [NONE, '권한 없는 계정']]) {
    assert.strictEqual(await n(who, INV), 0, `${name}: 명세서 못 읽음`);
    assert.strictEqual(await n(who, FILES), 0, `${name}: 사진 못 봄`);
    await denied(who, `insert into public.tc_invoices (id, image_path) values ('bad', 'x/bad.jpg')`, `${name}: 명세서 쓰기`);
    await denied(who, `insert into storage.objects (bucket_id, name) values ('tc-invoices', 'bad.jpg')`, `${name}: 사진 올리기`);
    assert.strictEqual((await as(who, `update public.tc_invoices set supplier = 'x' returning id`)).rows.length, 0, `${name}: 고치기 못 함`);
  }
  // 기존 출퇴근 사진(tc-photos) 정책은 그대로 (명세서 정책이 다른 버킷을 열지 않음)
  assert.strictEqual(await n(JANGBU, `select count(*) n from storage.objects where bucket_id = 'tc-photos'`), 0, '장부 계정은 출퇴근 사진도 못 봄');
  await db.exec(`set role anon`);
  assert.strictEqual(Number((await db.query(INV)).rows[0].n), 0, '로그인 안 하면 못 읽음');
  await db.exec(`reset role`);
  // 이 파일이 만드는 것은 모두 tc 접두어 (장부 자원 안 건드림)
  const created = [...sql('004_invoices.sql').matchAll(/create (?:or replace )?(?:function|table(?: if not exists)?|policy|trigger|index if not exists) ([\w.]+)/gi)].map(m => m[1].replace(/^public\./, ''));
  assert.ok(created.length >= 8 && created.every(x => /^tc_/.test(x)), '004가 만드는 것은 모두 tc_: ' + created.join(', '));
  console.log('거래명세서 권한 SQL 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
