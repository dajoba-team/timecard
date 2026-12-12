-- ============================================================
-- 005 거래명세서 '월말 합계' 칸 (v60)
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 [Run] (여러 번 실행해도 안전, 004 다음에)
-- 월 마지막 날 명세서 아래쪽의 총 합계 / 총 잔액 / 총 미수금 / 채권 잔액 = 이번 달 결제할 금액
-- 기존 기록·권한은 그대로 (칸만 2개 더함)
-- ============================================================
alter table public.tc_invoices add column if not exists month_balance numeric;   -- 월말 합계 (결제할 금액)
alter table public.tc_invoices add column if not exists balance_label text;      -- 종이에 적힌 이름 (예: 총 미수금)

-- 확인: 아래 결과에 month_balance, balance_label 두 줄이 보이면 됨
-- select column_name from information_schema.columns where table_name = 'tc_invoices' and column_name in ('month_balance', 'balance_label');
