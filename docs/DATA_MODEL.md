# 저장소 구조 (Supabase `tc_docs` 테이블)

문서(doc)는 `컬렉션/문서id` 형태의 경로로 저장돼요. 타임카드 권한이 있는 계정만 볼 수 있어요 (RLS + `tc_allowed()`: 계정 `app_metadata.apps`에 `"timecard"`).
장부와 같은 Supabase 프로젝트의 `public.tc_docs` 테이블 한 곳에 들어가요. 경로의 마지막 `/` 앞이 `collection`, 뒤가 `id`, 문서 내용은 `data`(jsonb)예요.

| 컬럼 | 뜻 |
|---|---|
| `collection` | 예: `staff`, `config`, `months/2026-11/punches` |
| `id` | 예: `s123`, `main`, `s123_2026-11-12` |
| `data` | 문서 내용 (아래 표의 필드) |
| `updated_at` | 마지막 수정 시각 (실시간 반영 순서 판단에도 씀) |
| `deleted_at` | 지운 문서 표시 (소프트 삭제, 실제로 지우지 않음) |

- 모든 추가·수정은 `tc_audit_log`에 변경 전/후 내용이 남아요 (`config/sign` 서명 이미지는 내용 생략).
- **직원 휴대폰 공용 계정**(`tc_role:'phone'`, v58)은 `staff_secret`·`config_secret`·`reports`·`backups`·`phone_join`과 `tc_audit_log`를 못 읽고, 거기에 `staff`·`config`·`status`·`checklists`(v63)까지 못 써요. 출퇴근 얼굴 사진도 못 보고(업무 사진 `work/`·참고 사진 `taskref/`만), 사진을 지우지 못해요. 개인 번호 확인은 서버 함수 `tc_pin_check(staff, pin)` → `ok`/`wrong`/`locked` (틀린 횟수는 `tc_pin_tries`, 아무도 직접 못 봄). `supabase/003_phone_lockdown.sql`, `006_checklists.sql`
- SQL로 보기 예: `select id, data->>'name' from docs where collection = 'staff' and deleted_at is null;`
- 실수 복구: `tc_audit_log`에서 `old_data`를 찾아 앱에서 다시 입력하거나 SQL로 되돌리기.

| 경로 | 내용 |
|---|---|
| `config/main` | 가게 설정 (아래 표) |
| `config/sign` | 사장님 서명 `{ data: PNG 데이터URL, at }` |
| `staff/{staffId}` | 직원 정보 |
| `staff_secret/{staffId}` | 직원 민감 정보 (v58) `{ pin(개인 번호), rrn(주민번호), bank:{ code, acct, holder } }` — **직원 휴대폰 공용 계정은 못 읽음**. 앱은 `staff`와 합쳐서 보여 줌, 예전에 `staff` 안에 있던 값은 사장님 계정 기기가 옮기고 `staff`의 칸은 `null`로 비움 |
| `config_secret/main` | 관리 번호·마스터 번호 (v58) `{ ownerPin, masterPin }` — 공용 계정은 못 읽음, 앱은 `config/main`과 합쳐서 씀 |
| `months/{YYYY-MM}/punches/{staffId}_{YYYY-MM-DD}` | 하루 출퇴근 기록 (직원·날짜당 1개) |
| `months/{YYYY-MM}/mails/{staffId}_{YYYY-MM-DD}` | 미출근 메일 중복 방지 표시 |
| `contracts/{staffId}_v{n}` | 근로계약서 (버전별) |
| `strikes/{staffId}` | 무단 지각 요약 (v46) `{ count, limit, lates, lastLate, resetOn, ack:{ key, at, level, where } }` — 앱이 출근·지각 지우기 때 적고, 서버가 휴대폰 알림에 씀. ack = 경고 팝업 [확인했어요] |
| `push_subs/{staffId}_{기기}` | 휴대폰 알림 구독 (v46, v48부터 사장님은 staffId 'owner') `{ staffId, name, sub:{ endpoint, keys }, at, ua }` — 알림을 끈 휴대폰은 서버가 지움 |
| `shift_reqs/{id}` | 근무 바꾸기·휴무 신청 (v47) `{ type:swap|leave, from, to, date, back, fromSc, backSc, reason, mode:ask|post, status:peer|owner|post|ok|no|cancel, createdAt, peerAt, ownerAt, decidedAt, undoneAt, ownerNote, via, why, whyNote, tried:asked|hard|none(쉬는 부탁: 동료에게 먼저 물었는지, v73), urgent(leaveDays일보다 촉박), offer(대신 근무할 날 — 승인하면 휴무 대신 shifts 두 개로 근무를 옮김), noWhy:staff|busy|also|late, noNote, all, toAll:[직원], noBy:[직원] }` (all = 그날 쉬는 사람 모두에게 물음: 먼저 수락한 사람이 to, 어렵다고 한 사람은 noBy · why = 이유 단추, v72) — post = ⚡ 먼저 바꿔서 이미 반영됨, 사장님 확인 전 |
| `shifts/{staffId}_{날짜}` | 사장님이 승인한 근무 바꾸기로 바뀐 그날 근무 (v47) `{ staffId, date, sc|null, kind:'swap', reqId, with }` — 앱·서버 schedFor가 요일별 근무표보다 먼저 봄 |
| `msgs/{id}` | 사장님 ↔ 직원 1:1 메시지 (v48) `{ sid, from:owner|staff, text, tr(번역), lang:ko|vi, kind:msg|task, at, readAt, ackAt, via }` — task = 📌 업무 지시(직원 확인 ackAt), 90일 지나면 정리 |
| `reports/{YYYY-MM}` | 세무사 전달 내역 (고친 금액·보낸 기록) |
| `status/mail` | 마지막 메일 발송 결과 |
| `status/backup` | 마지막 백업 시각 |
| `status/alert` | 마지막 슬랙 알림 결과 `{ at, ok, kind(test/notyet), text, err }` (서버가 씀) |
| `months/{YYYY-MM}/alerts/{staffId}_{YYYY-MM-DD}` | 슬랙 미출근 알림 중복 방지 표시 (서버가 씀, 직원·날짜당 1개) |
| `tasks/{taskId}` | 업무 지시·공지 (아래 표, v19) |
| `task_reads/{taskId}_{staffId}` | 공지 읽음 `{ taskId, staffId, at, where('tablet'/'phone') }`. 근무 규정은 직원마다 `rules_{staffId}` 하나 `{ …, seen }` — `seen`보다 뒤에 바뀐 규정(`rules.items[].at`, 예전 것은 `pushAt` · `rules.news.at`)이 출퇴근 도장 전 팝업으로 뜸 (v67) |
| `months/{YYYY-MM}/task_reports/{taskId}_{staffId}_{YYYY-MM-DD}` | 업무 사진 보고 (아래 표, 직원·업무·날짜당 1개) |
| `checklists/{opening\|lunch\|evening}` | 오픈·점심 체크리스트 기본 분장 (v63) `{ name, nameVi, sort, active, days:[요일], plan, roles:[{ key, label, labelVi, fixed?, sid? }], items:[{ id, role, order, min, title, titleVi, photo, off, season?, rule? }] }`. `days` 빈 배열 = 매일. `rand` 사진 랜덤 뽑기 켬(없으면 꺼짐, v66), `per` 켰을 때 한 사람당 사진 수(없으면 2, 99 전부). 할 일마다 `area·areaVi` 구분, `no` 표 줄 순서, `sid` 계속 맡는 사람, `must` 매일 사진, `photo:false` 안 받음, `once` 그날만. `plan` 분장 판(2 = 직원들이 정한 분장, 없으면 화면에 [반영하기]), `fixed`·`sid`는 순번과 상관없이 맡는 사람(저녁). 목록을 더 만들 수 있는 모양 (마감 체크리스트 등) |
| `checklists/rotation` | 청소 순번 `{ plans:[{ from:월요일, start:1주차 월요일, order:[직원 id 3], on }], off? }`. `off` = 직원을 고르기 전에 순번을 끈 상태 (v68). 아래 설명 |
| `months/{YYYY-MM}/check_days/{목록}_{날짜}` | 그날 분장 사본 (그날 처음 누를 때 `create` = 이미 있으면 안 덮음. 그 뒤에는 사장님 화면만 고침). `items[].photo` = 오늘 사진 받을 일(랜덤으로 뽑힘), `ask` = 사장님이 콕 집어 부탁, 담당 `@직원` = 따로 맡은 일 + `checkedAt`(사장님 '모두 확인') |
| `months/{YYYY-MM}/check_items/{목록}_{날짜}_{할 일}` | 완료 `{ checkId, date, itemId, doneBy, doneAt, via, photo?, oldPhoto?, round, okRound?, redoRound?, ownerNote?, ownerNoteVi?, checkedAt?, ask?, bulk? }` (`ask` 끝낸 뒤 사진을 부탁함, `bulk` 모두 했어요로 한꺼번에). 되돌리기 = 삭제 표시 |
| `months/{YYYY-MM}/check_swaps/{id}` | 바꾸기 `{ checkId, date, kind:swap\|all\|give\|claim\|owner, from, to, give:[], take:[], createdAt, okAt?, noAt?, cancelAt?, why?, via }` |
| `awards/{YYYY-MM}` | 이달의 우수직원 확정 `{ staffId, name, rate(달성률 0~1), points(총점), att(업무태도 가중치, v30), final(최종 점수, v30), amount(포상금), note, decidedAt, noticeId(축하 공고 tasks id), paidAt }` (v24) |
| `praise/{id}` | 사장님 칭찬 점수 `{ staffId, ym, pts, note, noteVi(자동 번역, v26), at }` (보너스, 달성률에는 안 들어감) |
| `phone_join/{코드의 SHA-256}` | 태블릿 1회용 연결 코드 (v39, 서버 함수만 씀) `{ staffId, exp(10분), used, at, usedAt }` — 코드 자체는 저장 안 함 |
| `config/phone_account` | 직원용 공용 계정 `{ userId, createdAt }` (v39, 서버 함수만 씀). 계정: `app_metadata { apps:['timecard'], tc_role:'phone' }`, 장부 권한 없음 |
| `phone_links/{staffId}` | 직원 휴대폰 연결 기록 (v38) `{ staffId, first(처음 연결), last(마지막 접속, 하루 한 번) }` — 휴대폰에서 이름+개인 번호로 연결할 때 생김, 사장님이 지우면 다시 연결 안내 |
| `badges/{staffId}` | 동기부여 (v32): `{ got:{ 배지id: 받은 시각 }, best:{ streak(연속 정시 최고), points(한 달 최고 점수) }, months:{ 'YYYY-MM':{ ontime, late, absent, work, reports, missions, total, end, early(지난달 일찍 온 분 합계, v33), earlyTop(그달 합계 1등, v33) } } }` — 직원 화면을 열 때 앱이 바뀐 것만 저장. 배지는 한 번 받으면 지우지 않음 |
| `thanks/{YYYY-MM-DD}_{보낸 staffId}` | 동료 고마워요 (v32, 하루 한 번) `{ date, from, to, text(40자), textKo 또는 textVi(번역), at }` — 점수에는 안 들어감 |
| `ot/{staffId}_{YYYY-MM-DD}` | 추가근무 요청·승인 (직원·날짜당 1개, v27) `{ staffId, date, kind('pre' 먼저 요청 / 'post' 먼저 하고 보고), status('pending' / 'approved' / 'rejected'), reqMin(요청·보고한 분), okMin(승인된 분 — 먼저 받은 승인 포함), until(요청한 퇴근 시각), reason('busy' 손님 많음 / 'close' 마감 청소 / 'prep' 재료 손질 / 'cover' 동료 대신 / 'etc'), note, noteKo(번역), ownerNote, ownerNoteVi(번역), at, decidedAt, via('tablet'/'phone'/'owner'), pre(먼저 요청이 보고로 바뀌면 처음 요청) }`. 급여 계산: 승인제를 켠 날부터 정해진 시간을 넘긴 근무는 `okMin`까지만 추가근무, 나머지는 확인 대기(보고 결정 전) 또는 불인정(사장님이 '먼저 하고 보고'를 결정한 뒤) — 출퇴근 기록 자체는 바꾸지 않음 |
| `award_reacts/{YYYY-MM}_{staffId}` | 우수직원 축하 공고 반응 `{ ym, staffId, react('yes' 인정 / 'no' 인정 못 함 / 'thanks' 뽑힌 본인 소감), text(80자까지), textKo 또는 textVi(자동 번역), at }` — 한 사람당 한 달 한 개 (v26) |
| `backups/{YYYY-MM-DD}` | 자동 백업 목록 `{ at, ok, date, size, counts, removed, manual, keepDays }` (서버가 씀, v20) |
| `status/autobackup` | 마지막 자동 백업 결과 `{ at, ok, date, size, counts, err }` (서버가 씀) |

전체 백업·자동 백업의 `extra`에는 업무 지시·보고(`tasks`, `task_reads`, `task_reports`)와 v27부터 `ot`, `awards`, `praise`, `award_reacts`, v32부터 `badges`, `thanks`, v63부터 `checklists`, `check_days`, `check_items`, `check_swaps`(달별)가 들어가요 (`scripts/lib.mjs`가 되살림).

자동 백업 파일은 `tc_docs`가 아니라 Storage **`tc-backups` 버킷(비공개, 서버만 열 수 있음)**에 `{YYYY-MM-DD}.json`으로 있어요. 90일 지나면 서버가 지워요. 모양은 '전체 백업'과 같아요 (`supabase/functions/tc-notyet-check/backup.mjs`).

사진은 `tc_docs`가 아니라 Storage **`tc-photos` 버킷(비공개)**에 있고, 기록에는 사진 번호(id)만 남아요. 화면에서는 7일짜리 임시 URL로 불러와요.
사진 번호 앞머리로 폴더가 나뉘어요 (`public/storage.js`의 `FOLDERS`):

| 앞머리 | 폴더 | 내용 | 지우기 |
|---|---|---|---|
| (없음) | 맨 위 `{id}.jpg` | 출퇴근 얼굴 사진 | 사장님이 '3개월 지난 사진 지우기' |
| `w_` | `work/` | 업무 보고 사진 | **60일 지나면 자동** (앱이 하루 한 번, 사장님 화면·태블릿·직원 휴대폰 중 먼저 연 기기가) |
| `c_` | `work/` | 체크리스트 사진 (v63, 긴 쪽 960px) | **30일 지나면 자동** (같은 방식. 직원 휴대폰이 읽을 수 있는 폴더라 같이 씀) |
| `r_` | `taskref/` | 지시·공지 참고 사진 (리뷰 캡처 등) | 지시를 지울 때 |
아티팩트 시절 사진은 옮기지 않았어요. 그때 기록의 사진 번호는 남아 있지만 사진은 '사진 없음(깨진 그림)'으로 보여요.

## 오픈·점심 체크리스트 (v63) — 계산 방법

계산은 `public/check-core.js` 한 곳에 있고, 슬랙 서버(`supabase/functions/tc-notyet-check/check-core.js`)는 **똑같은 사본**을 써요 (고치면 같이 복사, `tests/check-core.test.js`가 확인).

- **지금 담당은 저장하지 않아요.** 그날 분장 사본 + 수락된 바꾸기를 `okAt` 순서로 적용해서 늘 계산해요. 적용할 수 없는 바꾸기(이미 끝남, 담당이 달라짐)는 통째로 건너뛰어서 일이 사라지거나 겹치지 않아요. 거의 동시에 수락해도, 끊긴 기기의 기록이 늦게 도착해도 모든 기기의 답이 같아요.
- **요청 상태**는 `status` 하나가 아니라 `okAt`·`noAt`·`cancelAt` 중 가장 이른 것이에요. 늦게 도착한 수락이 먼저 한 취소를 덮지 않게요. `okAt`이 그 날짜(한국시간)를 넘으면 무효예요.
- **다시 요청·확인**은 몇 번째 보낸 것(`round`)인지로 남겨요. 다시 보낸 뒤에 늦게 도착한 '다시 요청'은 효과가 없어요.
- **순번**에는 처음 요청의 `order` 하나 대신 `plans` 목록을 써요. 순서·켜기/끄기를 바꿔도 지난 주 표가 바뀌지 않게 하려고요.
- **담당 없음** = 아직 안 했고, 담당이 휴무 처리됐거나 근무표(근무 바꾸기 반영)에도 없고 출근도 안 한 일.
- 직원 휴대폰은 모두 같은 공용 계정이라 '요청받은 본인만 수락'은 앱에서만 확인해요. `checklists`는 서버가 쓰기를 막아요.

## tasks/{taskId} (업무 지시·공지, v19)

| 필드 | 뜻 |
|---|---|
| `kind` | `task`(사진 보고 업무) / `notice`(공지만) |
| `title`, `body` | 제목, 내용 |
| `refPhotos` | 참고 사진 번호들 (`r_…`, 4장까지) |
| `target` | 담당 `{mode:'all'(전체) / 'pos'(담당별) / 'staff'(직원 고르기), pos, ids[]}` |
| `repeat`, `days` | `once`(만든 날 하루) / `daily`(매일) / `days`(요일, `days`에 0=일요일…) — 사진 보고 업무만 |
| `due`, `minPhotos` | 마감 시각 `HH:MM`, 필요한 사진 수 |
| `active`, `start`, `createdAt` | 켜짐 여부(멈추기), 시작 날짜, 만든 시각 |
| `pinned` | 공지만: `true`면 가게 태블릿·직원 휴대폰 첫 화면에 고정 (공고, v21) |
| `updatedAt`, `repostAt` | 고친 시각 / '고쳐서 다시 올리기' 시각 (v36). `repostAt`보다 먼저 읽은 기록은 안 읽음으로 셈, 목록·첫 화면 순서도 이 시각 |
| `pushAt` | 직원 휴대폰으로 알리기로 한 시각 (v65). 서버가 최근 1시간 것만 직원마다 한 번 보냄 (`months/{ym}/alerts/pn_{id}_{pushAt}_{직원}`). 없으면 안 보냄. 근무 규정 `rules.items[].pushAt`, 지각 규칙 변경 `rules.news { at, ko, vi }`, 체크리스트 오늘만 지시 `items[].pushAt·pushTo`도 같은 방식 |
| `titleVi`, `bodyVi` | 베트남어 제목·내용 (v22). 직원 화면을 Tiếng Việt로 보면 베트남어가 먼저, 한국어가 아래 작게. v26부터 비워 두고 저장하면 자동 번역(`tc-translate`)으로 채움 |
| `award` | 우수직원 축하 공고만: 그달 `YYYY-MM` (이 공고 아래에 인정/인정 못 함 반응이 붙음, v24) |

## months/{ym}/task_reports/{taskId}_{staffId}_{date} (업무 사진 보고)

| 필드 | 뜻 |
|---|---|
| `taskId`, `staffId`, `date` | 업무, 직원, 날짜 |
| `photos`, `note` | 보낸 사진 번호들(`w_…`), 직원 한마디 |
| `noteKo` | 직원 한마디를 한국어로 자동 번역한 것 (한마디에 한글이 없을 때만, v26) |
| `sentAt`, `round`, `via` | 보낸 시각, 회차(다시 보내면 +1), `phone` |
| `oldPhoto` | 찍은 지 10분 넘은 사진(앨범 사진)이 섞였으면 `true` |
| `status` | `sent`(확인 대기) / `ok`(확인 완료) / `redo`(다시 요청) — '아직'·'마감 지남'은 저장하지 않고 화면에서 계산 |
| `ownerNote`, `checkedAt` | 사장님 '다시 해 주세요' 메모, 확인한 시각 |
| `ownerNoteVi` | 사장님 메모의 베트남어 자동 번역 (v26) |

## config/main

| 필드 | 뜻 | 기본값 |
|---|---|---|
| `storeName` | 가게 이름 | 우리 가게 |
| `ownerPin` | 사장님 화면 관리 번호 | 0000 |
| `masterPin` | 출퇴근 마스터 번호 (비면 안 씀) | '' |
| `graceMin` | 지각 봐주는 분 | 5 |
| `season` | 시즌 장식 (v40): `'auto'`(크리스마스 11/20~12/25, 새해 12/26~1/5) / `'on'` / `'off'` — 태블릿 첫 화면 | auto |
| `phoneReq` | 직원 휴대폰 연결 필수 `{on, deadline}` — 켜면 연결 안 한 직원에게 태블릿에서 안내, 기한 뒤엔 연결해야 출퇴근 (v38) | 꺼짐 |
| `evalStart` | 출퇴근 평가 시작일 `YYYY-MM-DD` — 이 날 전은 지각·조퇴·결근·점수·배지에서 뺌, 일한 시간은 그대로 (v34, 비우면 처음부터) | 2026-11-17 |
| `lateRule` | 새 지각 규칙 `{ since, limit }` — since부터 정해진 출근 시각을 1분이라도 넘으면 지각(봐주는 시간 없음), 무단 지각 limit회 = 퇴사 기준, 마지막 지각 뒤 한 달 동안 지각 없으면 0회로 (v43, since 비우면 예전 방식) | `{ since:'2026-12-01', limit:3 }` |
| `rules` | 첫 화면 근무 규정 요약 카드 `{ on, absentLimit }` — 지각 규칙·무단 지각 기준은 `lateRule`에서 가져와 자동으로 만듦, absentLimit = 무단결근 퇴사 기준 (v45) | `{ on:true, absentLimit:2 }` |
| `push` | 직원 휴대폰 알림 `{ on, pre, before }` — 지각 경고 알림, 지각 1회 이상인 직원에게 출근 before분 전 알림 (v46) | `{ on:true, pre:true, before:60 }` |
| `shift` | 근무 바꾸기·휴무 신청 `{ on, leaveDays, post, postDays, remindHours }` (v47) — post: 급할 때(오늘부터 postDays일 안) 둘이 합의하면 먼저 바꾸고 보고, remindHours: 처리 안 한 요청 슬랙 다시 알림 간격 | `{ on:true, leaveDays:3, post:true, postDays:3, remindHours:3 }` |
| `opush` | 사장님 휴대폰 알림 `{ on, ev:{ notyet, in, out, report, due, ot, shift, msg } }` (v48) — 슬랙(`slack`)과 따로 | `{ on:false, ev:{ … in:false, out:false } }` |
| `otUnit` | 추가근무 인정 단위(분) | 10 |
| `earlyClamp` | 일찍 와도 정해진 시각부터 계산 | true |
| `otPremium` | 추가근무 1.5배 (5인 이상) | false |
| `weeklyHoliday` | 주휴수당 계산 | true |
| `rates` | 4대보험 근로자 부담 요율 `{np, hi, ltc, ei}` (%) | 4.75 / 3.595 / 13.14 / 0.9 |
| `mail` | 메일 알림 `{on, to, ev:{in, late, notyet, out}}` | 꺼짐 |
| `photo` | 사진 인증 `{on}` | 꺼짐 |
| `biz` | 사업주 정보 `{name, ceo, addr, phone}` | 빈 값 |
| `contract` | 계약서 `{on, autoOwnerSign, payDay, payMethod, special}` | 꺼짐 |
| `tax` | 세무사 전달 `{email, auto}` | 빈 값 / 꺼짐 |
| `award` | 이달의 우수직원 `{amount, months}` — 기본 포상금(확정할 때 그달 금액을 바꿀 수 있음, v24), `months`: 선발을 진행하는 달 `{ 'YYYY-MM': true }` (v29, 없으면 그달은 안 함. 확정한 달은 늘 진행), `att`: 업무태도 가중치 `{ 'YYYY-MM': { 직원id: { mode('stars' 별점 자동 / 'manual' 직접), h(위생·청결), k(친절), t(팀워크), r(책임감) 별 1~5, w(직접 가중치 0.8 / 0.9 / 1 / 1.1 / 1.2 / 1.3) } } }` (v35, v37 깎기). 별점이면 ★1 ×0.7 ~ ★3 ×1.0 ~ ★5 ×1.3 (별 하나에 ±0.15), 직접이면 w. v30 숫자는 직접으로, v32 별점만 있던 것은 별점으로 읽음. 최종 점수 = 달성률 × 100 × 가중치 |
| `team` | 팀 목표 `{on, kind('ontime' 정시 출근률 자동 / 'custom' 직접), target(정시 출근률 %), title, titleVi, goal(목표 수), unit, current(지금까지), period('month' / 'week' / 'range'), from, to, reward, rewardVi, setAt}` — 태블릿 첫 화면·직원 휴대폰에 (v32, v37 종류·기간) | 꺼짐 / 90 | 50,000 / 없음 |
| `ot` | 추가근무 승인제 `{on, since}` — 켜면 `since`(켠 날)부터 승인한 추가근무만 급여에 (v27) | 꺼짐 |
| `slack` | 슬랙 알림 `{on, ev:{notyet, in, out, report, due, ot}}` (슬랙 주소는 서버 secret에만 있음, ev가 없으면 모두 켜짐) | 꺼짐 |
| `geo` | 위치 확인 `{on, lat, lng, acc, radius, setAt}` — 가게 좌표와 '가게 밖' 기준 거리(m) (v12) | 꺼짐 / 200m |

## staff/{staffId}

| 필드 | 뜻 |
|---|---|
| `name`, `position` | 이름, 담당 |
| `pin` | 개인 번호 4자리 (관리 번호·마스터 번호와 겹치면 저장 안 됨) |
| `payType` | `hour`(시급제) / `month`(월급제) |
| `wage` | 시급 |
| `monthly` | 월급(세전) — 월급제일 때, 근무한 날짜 비율로 계산 |
| `hireDate`, `endDate` | 입사일, 퇴사일 |
| `birth`, `rrn` | 생년월일, 주민등록번호(선택, 화면에선 가림) |
| `deduct` | `none` / `biz`(3.3%) / `ins`(4대보험) — `ins`면 세무사 내역에서 4대보험 가입자 |
| `sched[7]` | 요일별 근무표 `{on, start, end, brk}` (0 = 일요일). `on:false` = 정기 휴무 |
| `active`, `sample`, `order` | 근무 중 여부, 예시 데이터 여부, 정렬 순서 |
| `geoExempt` | 외근 직원 — 가게 밖에서 찍어도 '가게 밖'으로 보지 않음 (v13) |
| `phonePunch` | 휴대폰 출퇴근 허용 — 직원 휴대폰 화면에 출근·퇴근 단추 (v19) |

## months/{ym}/punches/{staffId}_{date}

| 필드 | 뜻 |
|---|---|
| `staffId`, `name`, `date` | 직원, 이름(당시), 날짜 |
| `kind` | `work` / `leave`(휴무 처리) |
| `in`, `out` | 출근·퇴근 시각 (밀리초). 퇴근 전이면 `out: null` |
| `sched` | 그날의 정해진 근무 (기록 당시 근무표를 복사해 둠, 없으면 null) |
| `lateMin` | 지각 분 |
| `lateOk` | 사장님이 지운 지각 `{ at, reason }` — 지각·무단 지각 횟수·점수에서 빠짐, 시각은 그대로 (v43, 되살리면 null) |
| `edited`, `note` | 사장님 수정 여부, 메모 |
| `inPhoto`, `outPhoto` | 사진 번호 (찍지 못했으면 null) |
| `inPhotoNote`, `outPhotoNote` | 사진 없음·확인 필요 사유 |
| `inGeo`, `outGeo` | 위치 `{lat, lng, acc, dist, out}` 또는 `{err}` (위치 확인을 켰을 때만). 외근 직원은 `out:false, ex:true, far` (v12·v13) |
| `inBy`, `outBy` | `master`면 사장님 마스터 번호로 대리 입력 |
| `inVia`, `outVia` | `phone`이면 직원 휴대폰 화면에서 기록 (v19). 없으면 가게 태블릿 |

## contracts/{staffId}_v{n}

| 필드 | 뜻 |
|---|---|
| `ver`, `prev` | 버전 번호, 이전 계약서 id (변경 계약이면) |
| `tpl` | 계약서 양식 번호 (1 = 처음 표준 양식, 2 = 가게 종이 양식). 없고 서명돼 있으면 1, 서명 전 초안은 2로 보이고 서명할 때 고정 (v14) |
| `terms` | 계약 조건 `{startDate, endDate, place, job, sched, holiday, payType, wage, monthly, bonus, extraPay, payDay, payMethod, ins, special}` |
| `emp` | 근로자가 적은 `{addr, phone, email}` |
| `empSign`, `empSignedAt` | 근로자 서명(PNG 데이터URL), 시각 |
| `ownerSign`, `ownerSignedAt`, `biz` | 사업주 서명, 시각, 서명 당시 사업주 정보 |
| `hash` | 서명 완료 시 내용의 SHA-256 앞 32자리 (문서 지문) |

서명이 끝난 계약서는 고치지 않고, 내용을 바꾸면 새 버전(`v{n+1}`)을 만들어요.

## reports/{ym}

`{ amounts:{staffId: 금액}, rrn:{staffId: true/false}, note, sentAt, sentTo, auto, err, triedOn }`
— `amounts`에는 계산값과 다르게 고친 금액만 들어가요.

## 기기에만 남는 값 (브라우저 localStorage, 앞에 `tc.`)

`mode`(출퇴근/직원 휴대폰/사장님 화면), `lang`(`ko` / `vi` 직원 화면 언어), `device`(`kiosk` 가게 태블릿 / `phone` 직원 휴대폰), `phoneStaff`(이 휴대폰에 연결된 직원), `tab`, `sound`, `ownerDevice`(이 기기 기억하기), `notified`, `mailed`(오늘 띄운 알림), `workClean`(업무 사진 정리한 날)

storage.js가 쓰는 값: `tc_pending_v1`(서버에 아직 못 보낸 쓰기 목록), `sb-…-auth-token`(Supabase 로그인 정보)

## 식자재 거래명세서 (v59) — tc_docs 밖 따로 둔 표

사장님 화면 '식자재 명세서' 메뉴. 직원 휴대폰 공용 계정은 서버 정책으로 못 봄 (`supabase/004_invoices.sql`, `tc_invoice_ok()` = 타임카드 권한 있고 `tc_role ≠ phone`).

- 표 `tc_invoices` (명세서 한 장 = 한 행): `id`, `supplier`(공급자), `supplier_biz`, `invoice_date`, `doc_no`, `image_path`, `status`(`scanned` 사진만 → `extracted` AI가 읽음·확인 필요 → `confirmed` 확인 완료), `items`(jsonb `[{ name, spec, unit, qty, unit_price, amount, tax, note }]`), `supply_total`, `tax_total`, `grand_total`, `ai`(AI 원본·경고·사용량), `deleted_at`(지우기 = 이것만 채움, 실제 삭제 정책 없음)
- 비공개 보관함 `tc-invoices`: 스캔 이미지 `{연}/{월}/{id}.jpg` (JPEG, 긴 변 2000px). 올리기·보기만
- 서버 함수 `tc-invoice-read`: 이미지를 Claude(`claude-opus-5-5`)로 읽어 JSON만 돌려줌 (DB에 쓰지 않음). 자동 번역과 같은 `ANTHROPIC_API_KEY`
- 계산(종이 모서리 찾기·펴기·하얗게, 월별 단가 비교)은 `public/invoice-core.js`

## 메뉴 순서 (v59)

`config/main.tabOrder` = 사장님 화면 메뉴 이름 순서 (`['now', 'msg', …]`). 없으면 기본 순서. 저장된 순서에 없는 새 메뉴는 기본 순서에서 바로 앞 메뉴 뒤에 끼워요. 직원·설정 → 메뉴 순서 ▲▼, [처음 순서로] = `tabOrder` 지움.
