-- ============================================================
-- 006 오픈·점심 체크리스트 (v63): 기본 분장·청소 순번은 직원 휴대폰이 읽기만
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 [Run] (여러 번 실행해도 안전, 003 다음에)
-- 표를 새로 만들지 않고 기존 기록도 바꾸지 않아요. 직원 휴대폰이 '못 쓰는 칸' 목록에 checklists 하나를 더해요.
-- 직원이 쓰는 것(완료·바꾸기·그날 분장 사본)은 months/{달}/check_* 라서 그대로 쓸 수 있어요.
--
-- 알아 두기: 직원 휴대폰은 모두 같은 공용 계정으로 들어와요. 그래서 '요청받은 본인만 [좋아요]를 누른다'는 것은
--            서버가 아니라 앱(개인 번호로 들어온 사람)에서만 확인해요. 누가 눌렀는지는 기록에 남고 사장님이 볼 수 있어요.
-- ============================================================
create or replace function public.tc_phone_readonly(c text) returns boolean
language sql immutable set search_path = public as $$
  select public.tc_phone_hidden(c) or c in ('staff', 'config', 'status', 'checklists')
$$;

-- 확인: 아래 결과가 true 면 됨
select public.tc_phone_readonly('checklists') as "체크리스트_설정_잠김";
