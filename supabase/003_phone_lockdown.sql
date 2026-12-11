-- v58 직원 휴대폰(공용 계정) 권한 줄이기 — 주민번호·개인 번호·급여 계좌를 직원 휴대폰이 못 읽게
-- Supabase 대시보드 → SQL Editor에 전체를 붙여넣고 Run. 여러 번 실행해도 안전 (or replace / drop if exists).
-- 장부(jangbu) 자원은 건드리지 않음: 이 파일이 만들고 바꾸는 것은 모두 tc_ 로 시작 (tc_docs·tc_audit_log 정책, tc-photos 사진 정책).
-- schema.sql에도 같은 내용이 들어 있어요 (schema.sql을 다시 실행해도 이 잠금이 풀리지 않게).
--
-- 무엇이 바뀌나
--   직원 휴대폰 계정 = app_metadata { apps:['timecard'], tc_role:'phone' } (supabase/functions/tc-phone-join)
--   지금까지는 timecard 권한만 보고 모든 문서를 읽고 쓸 수 있었어요. 이제부터 공용 계정은
--     1) 못 읽음: staff_secret(주민번호·개인 번호·급여 계좌), config_secret(관리 번호·마스터 번호),
--                reports(세무사 보낼 내용 — 주민번호·모든 급여), backups, phone_join(연결 코드), 변경 이력(tc_audit_log)
--     2) 못 씀:   위 + staff(직원 정보), config(가게 설정), status
--     3) 사진:    출퇴근 얼굴 사진은 못 봄 (업무 보고 사진 work/·참고 사진 taskref/만 봄), 사진 지우기 못 함. 찍어 올리기는 그대로
--     4) 개인 번호 확인은 서버 함수 tc_pin_check로만 (5번 틀리면 30분 잠김)
--   사장님 계정(tc_role 없음)은 지금과 똑같이 모두 읽고 씀.
--
-- 순서: 새 앱(v58)을 올린 뒤 사장님 화면을 한 번 열면, 앱이 직원 문서의 주민번호·개인 번호·계좌를 staff_secret으로 옮겨요.
--       (직원 문서에는 pin:'moved' 와 null만 남음 — 새로고침 안 한 예전 판 태블릿은 번호를 받지 않으니 가게 태블릿을 새로고침)
--       이 SQL은 그 전에 실행해도 되고 뒤에 실행해도 돼요 (둘 다 끝나야 잠김이 완성).

-- ============================================================
-- 1. 누가 로그인했는지
-- ============================================================
-- 직원 휴대폰 공용 계정인지
create or replace function public.tc_is_phone() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'tc_role', '') = 'phone'
$$;

-- 공용 계정이 읽지 못하는 컬렉션
create or replace function public.tc_phone_hidden(c text) returns boolean
language sql immutable set search_path = public as $$
  select c in ('staff_secret', 'config_secret', 'reports', 'backups', 'phone_join')
$$;

-- 공용 계정이 쓰지 못하는 컬렉션 (읽지 못하는 것 + 직원 정보·가게 설정·서버 상태)
create or replace function public.tc_phone_readonly(c text) returns boolean
language sql immutable set search_path = public as $$
  select public.tc_phone_hidden(c) or c in ('staff', 'config', 'status')
$$;

-- ============================================================
-- 2. 문서 저장소 보안 정책 (tc_docs) — 실제 삭제(DELETE)는 여전히 아무도 못 함
-- ============================================================
alter table public.tc_docs enable row level security;
drop policy if exists tc_docs_select on public.tc_docs;
drop policy if exists tc_docs_insert on public.tc_docs;
drop policy if exists tc_docs_update on public.tc_docs;
create policy tc_docs_select on public.tc_docs for select to authenticated
  using (public.tc_allowed() and not (public.tc_is_phone() and public.tc_phone_hidden(collection)));
create policy tc_docs_insert on public.tc_docs for insert to authenticated
  with check (public.tc_allowed() and not (public.tc_is_phone() and public.tc_phone_readonly(collection)));
create policy tc_docs_update on public.tc_docs for update to authenticated
  using (public.tc_allowed() and not (public.tc_is_phone() and public.tc_phone_readonly(collection)))
  with check (public.tc_allowed() and not (public.tc_is_phone() and public.tc_phone_readonly(collection)));

-- 변경 이력에는 예전 주민번호·번호·계좌가 남아 있어서 사장님 계정만
alter table public.tc_audit_log enable row level security;
drop policy if exists tc_audit_log_select on public.tc_audit_log;
create policy tc_audit_log_select on public.tc_audit_log for select to authenticated
  using (public.tc_allowed() and not public.tc_is_phone());

-- ============================================================
-- 3. 출퇴근 사진 (tc-photos): 공용 계정은 업무 사진만 보고, 지우지 못함
-- ============================================================
drop policy if exists tc_photos_select on storage.objects;
drop policy if exists tc_photos_insert on storage.objects;
drop policy if exists tc_photos_delete on storage.objects;
create policy tc_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'tc-photos' and public.tc_allowed()
         and (not public.tc_is_phone() or name like 'work/%' or name like 'taskref/%'));
create policy tc_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tc-photos' and public.tc_allowed());
create policy tc_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tc-photos' and public.tc_allowed() and not public.tc_is_phone());

-- ============================================================
-- 4. 개인 번호 확인 (직원 휴대폰 처음 연결: 이름 고르고 번호 4자리)
--    번호를 휴대폰에 보내지 않고 서버가 맞는지만 알려 줌. 직원마다 30분 안에 5번 틀리면 30분 잠김.
--    결과: 'ok' / 'wrong' / 'locked'
-- ============================================================
create table if not exists public.tc_pin_tries (
  staff_id text primary key,
  fails    int not null default 0,
  since    timestamptz not null default now()   -- 이번에 틀리기 시작한 시각
);
alter table public.tc_pin_tries enable row level security;   -- 정책 없음 = 아래 함수만 씀
revoke all on public.tc_pin_tries from public, anon, authenticated;

create or replace function public.tc_pin_check(p_staff text, p_pin text) returns text
language plpgsql security definer set search_path = public as $$
declare
  t    public.tc_pin_tries;
  want text;
  win  interval := interval '30 minutes';
begin
  if not public.tc_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into t from public.tc_pin_tries where staff_id = p_staff for update;
  if found and t.fails >= 5 and t.since > now() - win then
    return 'locked';
  end if;
  -- staff_secret에 있으면 그것, 아직 안 옮겼으면 직원 문서의 번호
  select coalesce(nullif(s.data ->> 'pin', ''), nullif(d.data ->> 'pin', ''))
    into want
    from public.tc_docs d
    left join public.tc_docs s on s.collection = 'staff_secret' and s.id = d.id and s.deleted_at is null
   where d.collection = 'staff' and d.id = p_staff and d.deleted_at is null
     and coalesce(d.data ->> 'active', 'true') <> 'false';
  if want is not null and p_pin ~ '^\d{4}$' and want = p_pin then
    delete from public.tc_pin_tries where staff_id = p_staff;
    return 'ok';
  end if;
  insert into public.tc_pin_tries as x (staff_id, fails, since) values (p_staff, 1, now())
  on conflict (staff_id) do update
    set fails = case when x.since > now() - win then x.fails + 1 else 1 end,
        since = case when x.since > now() - win then x.since else now() end;
  return 'wrong';
end $$;

revoke all on function public.tc_pin_check(text, text) from public, anon;
grant execute on function public.tc_pin_check(text, text) to authenticated;

-- ============================================================
-- 확인 (따로 실행해 보기)
-- ============================================================
-- 1) 정책이 바뀌었는지: 아래 결과의 qual에 tc_is_phone 이 보이면 됨
--    select policyname, cmd, qual from pg_policies where tablename in ('tc_docs', 'tc_audit_log');
-- 2) 직원 문서에 주민번호·번호·계좌가 남아 있는지 (앱이 옮긴 뒤에는 0이어야 함)
--    select count(*) from public.tc_docs
--     where collection = 'staff' and deleted_at is null
--       and (coalesce(data ->> 'pin', 'moved') <> 'moved' or data ->> 'rrn' is not null or data ->> 'bank' is not null);
-- 3) 옮겨진 개수: select count(*) from public.tc_docs where collection = 'staff_secret' and deleted_at is null;
--
-- [되돌리기] 문제가 생겼을 때만. 예전처럼 timecard 권한만 보게 (옮긴 데이터는 그대로, 앱은 둘 다 읽음)
-- drop policy if exists tc_docs_select on public.tc_docs;
-- drop policy if exists tc_docs_insert on public.tc_docs;
-- drop policy if exists tc_docs_update on public.tc_docs;
-- create policy tc_docs_select on public.tc_docs for select to authenticated using (public.tc_allowed());
-- create policy tc_docs_insert on public.tc_docs for insert to authenticated with check (public.tc_allowed());
-- create policy tc_docs_update on public.tc_docs for update to authenticated using (public.tc_allowed()) with check (public.tc_allowed());
