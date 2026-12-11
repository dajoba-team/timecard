-- ============================================================
-- 004 식자재 거래명세서 (사진 스캔 → AI로 품목 읽기 → 매달 단가 변동)
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 [Run] (여러 번 실행해도 안전)
-- schema.sql(타임카드)을 실행한 프로젝트에서. 이름은 모두 tc 접두어 (장부 자원은 건드리지 않음)
-- ------------------------------------------------------------
-- · 쓸 수 있는 계정: 타임카드 권한(app_metadata.apps 에 "timecard")이 있고,
--   직원 휴대폰 공용 계정(app_metadata.tc_role = 'phone')이 아닌 계정 = 사장님 계정만
-- · tc_docs 와 따로 둔 표라서 직원 휴대폰 잠금(003)을 실행하기 전이어도 휴대폰 계정은 못 봐요.
-- · 실제 삭제는 막고, 지우기는 deleted_at 기록(소프트 삭제)만 해요. 사진 파일도 지우지 않아요.
-- ============================================================

-- 누가 쓸 수 있나 (휴대폰 판별은 003의 tc_is_phone()과 같은 식. 003 없이도 돌게 그대로 씀)
create or replace function public.tc_invoice_ok() returns boolean
language sql stable set search_path = public as $$
  select public.tc_allowed()
     and coalesce(auth.jwt() -> 'app_metadata' ->> 'tc_role', '') <> 'phone'
$$;

-- 거래명세서 한 장 = 한 행. 품목은 items(jsonb 배열)에
create table if not exists public.tc_invoices (
  id            text primary key,
  supplier      text not null default '',          -- 공급자(식자재 업체) 이름
  supplier_biz  text,                              -- 공급자 사업자번호 (있으면)
  invoice_date  date,                              -- 거래일자
  doc_no        text,                              -- 명세서 번호 (있으면)
  image_path    text not null,                     -- Storage 'tc-invoices' 버킷 안 스캔 이미지 경로
  status        text not null default 'scanned'
                check (status in ('scanned', 'extracted', 'confirmed')),
                -- scanned = 사진만 저장 · extracted = AI가 읽음(확인 전) · confirmed = 사장님 확인 완료
  items         jsonb not null default '[]',       -- [{ name, spec, unit, qty, unit_price, amount, tax, note }]
  supply_total  numeric,                           -- 공급가액 합계
  tax_total     numeric,                           -- 세액 합계
  grand_total   numeric,                           -- 합계 금액
  ai            jsonb,                             -- AI 원본 결과·경고·사용량 (나중에 비교용)
  memo          text,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index if not exists tc_invoices_date on public.tc_invoices (invoice_date) where deleted_at is null;

drop trigger if exists tc_invoices_touch on public.tc_invoices;
create trigger tc_invoices_touch before update on public.tc_invoices
  for each row execute function public.tc_touch_updated_at();

alter table public.tc_invoices enable row level security;
drop policy if exists tc_invoices_select on public.tc_invoices;
drop policy if exists tc_invoices_insert on public.tc_invoices;
drop policy if exists tc_invoices_update on public.tc_invoices;
create policy tc_invoices_select on public.tc_invoices for select to authenticated using (public.tc_invoice_ok());
create policy tc_invoices_insert on public.tc_invoices for insert to authenticated with check (public.tc_invoice_ok());
create policy tc_invoices_update on public.tc_invoices for update to authenticated using (public.tc_invoice_ok()) with check (public.tc_invoice_ok());
-- DELETE 정책 없음 = 실제 삭제 불가

-- 스캔 이미지 보관함 (비공개, JPEG 6MB까지). 올리기·보기만, 덮어쓰기·지우기 없음
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tc-invoices', 'tc-invoices', false, 6291456, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists tc_invoices_files_select on storage.objects;
drop policy if exists tc_invoices_files_insert on storage.objects;
create policy tc_invoices_files_select on storage.objects for select to authenticated using (bucket_id = 'tc-invoices' and public.tc_invoice_ok());
create policy tc_invoices_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'tc-invoices' and public.tc_invoice_ok());

-- 확인: 아래 결과에 tc_invoices 정책 3개 + tc_invoices_files 정책 2개가 보이면 됨
-- select tablename, policyname, cmd from pg_policies where policyname like 'tc_invoices%' order by 1, 2;
